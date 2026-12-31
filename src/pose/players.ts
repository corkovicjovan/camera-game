import { LM, type TrackedPerson } from './PoseDetector'

/*
 * Player numbers for the people the camera sees. A game has a place for each player (0 is
 * Blue, 1 is Pink, ...). Before the round the places go to the people nearest the camera,
 * numbered left to right. From the start of the round (`lock`) each place follows its person
 * by tracker id (TrackedPerson.id), so kids who cross or swap places keep their own number,
 * score and calibration, and a person who walks in does not take anybody's place.
 *
 * When the tracker loses a player (out of view, or hidden behind someone for longer than the
 * tracker holds them), the place waits. A new person who shows up about when the player went
 * missing is the player coming back and gets the place at once; with two places empty, each
 * goes to the person nearest to where that player was heading. A person who was already in
 * view before (a bystander) gets the place only after it has been empty for TAKEOVER_MS, so a
 * real change of player still works.
 */

/** A person first seen this long before a player went missing counts as that player coming back. */
const RETURN_MS = 500
/** An empty place goes to a bystander after this long. */
const TAKEOVER_MS = 3000
/** Longest gap over which a player's walking speed is carried over to guess where they are. */
const PREDICT_MS = 700
/**
 * While the game has room for more players (friends can join), a new person this close
 * (camera widths) to where a missing player stood takes that place; anyone else joins anew.
 */
const REJOIN_DISTANCE = 0.25
/**
 * Where friends can join, a figure with a torso under this share of the biggest one does not take a
 * free place: somebody in the background. At the same distance the torso of a 3-year-old is about
 * 0.53 of the torso of a tall adult.
 */
const BACKGROUND = 0.45
/** The size of a player who is away counts for that comparison this long. */
const AWAY_MS = 10_000

interface Place {
  /** Tracker id of the person in this place, -1 for none. */
  id: number
  /** Somebody had this place since the lock. */
  used: boolean
  /** Body middle in camera widths, its speed per ms, and when it was last in the frame. */
  x: number
  velocity: number
  at: number
  /** Torso when last in the frame; kept while the player is away. */
  size: number
  /** A figure in the background has this place, while a kid of the round is away; a nearer kid gets it. */
  guest: boolean
}

/** Middle of the shoulders and hips, in camera widths. */
export function bodyCenter(person: TrackedPerson): number {
  const lm = person.landmarks
  return (lm[LM.leftShoulder].x + lm[LM.rightShoulder].x + lm[LM.leftHip].x + lm[LM.rightHip].x) / 4
}

/** Shoulders to hips, in camera heights: bigger is nearer to the camera. */
function torsoSize(person: TrackedPerson): number {
  const lm = person.landmarks
  return (lm[LM.leftHip].y + lm[LM.rightHip].y - lm[LM.leftShoulder].y - lm[LM.rightShoulder].y) / 2
}

export class PlayerSlots {
  /** The person in each place, null while that player is out of view. Rewritten by every update. */
  readonly players: (TrackedPerson | null)[] = []
  private places: Place[] = []
  /** Players that the round needs; the other places are for friends. */
  private needed = 0
  private locked = false
  /** When each tracker id was first seen. */
  private readonly firstSeen = new Map<number, number>()
  private readonly candidates: TrackedPerson[] = []

  /** Forgets everybody: `count` places, numbered again from where people stand; the round needs `needed` of them. */
  reset(count: number, needed = count): void {
    this.locked = false
    this.needed = needed
    this.players.length = count
    this.players.fill(null)
    this.places = Array.from({ length: count }, () => ({ id: -1, used: false, x: NaN, velocity: 0, at: -Infinity, size: 0, guest: false }))
    this.firstSeen.clear()
  }

  /** The round starts: from now on each place follows its person. */
  lock(): void {
    if (this.locked) return
    this.locked = true
    for (const place of this.places) place.used = place.id >= 0
  }

  /** Places with a person in view. */
  get filled(): number {
    let n = 0
    for (const p of this.players) if (p) n++
    return n
  }

  /** People of one frame (any order) to players by place. */
  update(people: readonly TrackedPerson[], now: number): readonly (TrackedPerson | null)[] {
    for (const id of this.firstSeen.keys()) {
      if (!people.some((p) => p.id === id)) this.firstSeen.delete(id)
    }
    for (const person of people) {
      if (person.id !== undefined && !this.firstSeen.has(person.id)) this.firstSeen.set(person.id, now)
    }
    const near = this.withoutBackground(people, now)
    if (this.locked) this.follow(near, now)
    else this.number(near, now)
    return this.players
  }

  /** Friends can join: the game has more places than the round needs. */
  private get open(): boolean {
    return this.needed < this.places.length
  }

  /** The biggest torso of the players of this round, also of those who are away at most `ms`. */
  private front(now: number, ms = Infinity): number {
    let size = 0
    for (const p of this.places) if (p.used && !p.guest && now - p.at < ms) size = Math.max(size, p.size)
    return size
  }

  /**
   * The people without small figures in the background: small beside the biggest person, or beside a
   * player of this round who is away for a short time. Always with who has a place in the round;
   * before the round, and in a game without places for friends, never fewer than the round needs.
   */
  private withoutBackground(people: readonly TrackedPerson[], now: number): readonly TrackedPerson[] {
    const sizes = people.map(torsoSize).sort((a, b) => b - a)
    const joining = this.locked && this.open
    const biggest = Math.max(sizes[0] ?? 0, joining ? this.front(now, AWAY_MS) : 0)
    const smallest = Math.min(biggest * BACKGROUND, joining ? Infinity : sizes[this.needed - 1] ?? 0)
    return people.filter((person) => torsoSize(person) >= smallest || (this.locked && this.places.some((p) => p.id === person.id)))
  }

  /** Before the round: the people nearest the camera, left to right. */
  private number(people: readonly TrackedPerson[], now: number): void {
    const nearest = people.length > this.places.length
      ? [...people].sort((a, b) => torsoSize(b) - torsoSize(a)).slice(0, this.places.length)
      : [...people]
    nearest.sort((a, b) => bodyCenter(a) - bodyCenter(b))
    for (let i = 0; i < this.places.length; i++) {
      const person = nearest[i] ?? null
      this.players[i] = person
      const place = this.places[i]
      if (!person) {
        place.id = -1
        continue
      }
      if (place.id !== (person.id ?? -1)) {
        place.x = NaN
        place.id = person.id ?? -1
      }
      this.see(place, person, now)
    }
  }

  /** During the round: each place keeps its person; empty places take returning players. */
  private follow(people: readonly TrackedPerson[], now: number): void {
    const candidates = this.candidates
    candidates.length = 0
    this.players.fill(null)
    for (const person of people) {
      const i = this.places.findIndex((p) => p.id === person.id)
      if (i >= 0) {
        this.players[i] = person
        this.see(this.places[i], person, now)
      } else {
        candidates.push(person)
      }
    }
    // A nearer kid gets the place of a figure in the background
    for (let i = 0; i < this.places.length; i++) {
      if (!this.places[i].guest) continue
      const k = candidates.findIndex((c) => torsoSize(c) * BACKGROUND > this.places[i].size)
      if (k >= 0) this.take(i, candidates.splice(k, 1)[0], now)
    }
    if (candidates.length === 0) return

    const room = this.places.some((p) => !p.used)
    // Places that had a player: the best match of eligible new people, by where each player was heading
    const empty: number[] = []
    for (let i = 0; i < this.places.length; i++) if (!this.players[i] && this.places[i].used) empty.push(i)
    const pick = this.match(empty, candidates, room, now)
    for (let k = 0; k < empty.length; k++) {
      const person = pick[k]
      if (person) this.take(empty[k], person, now)
    }
    // Places nobody had yet: anyone left joins, left to right
    if (!room) return
    const rest = candidates.filter((c) => !pick.includes(c)).sort((a, b) => bodyCenter(a) - bodyCenter(b))
    for (let i = 0; i < this.places.length && rest.length > 0; i++) {
      if (!this.places[i].used) this.take(i, rest.shift()!, now)
    }
  }

  /**
   * For each empty place, the candidate it gets (or undefined): as many places as possible,
   * then the smallest total distance to where each missing player was heading.
   */
  private match(empty: readonly number[], candidates: readonly TrackedPerson[], room: boolean, now: number): (TrackedPerson | undefined)[] {
    const cost = empty.map((i) => {
      const place = this.places[i]
      const heading = place.x + place.velocity * Math.min(now - place.at, PREDICT_MS)
      const waited = now - place.at >= TAKEOVER_MS
      return candidates.map((c) => {
        const returning = (this.firstSeen.get(c.id ?? -1) ?? now) >= place.at - RETURN_MS
        const distance = Math.abs(bodyCenter(c) - heading)
        if (!returning && !waited) return Infinity
        if (room && distance > REJOIN_DISTANCE) return Infinity
        return distance
      })
    })
    let best: (TrackedPerson | undefined)[] = []
    let bestCount = 0
    let bestCost = Infinity
    const pick: (TrackedPerson | undefined)[] = []
    const used = new Set<number>()
    const search = (k: number, count: number, total: number): void => {
      if (k === empty.length) {
        if (count > bestCount || (count === bestCount && total < bestCost)) {
          best = [...pick]
          bestCount = count
          bestCost = total
        }
        return
      }
      pick[k] = undefined
      search(k + 1, count, total)
      for (let j = 0; j < candidates.length; j++) {
        if (used.has(j) || cost[k][j] === Infinity) continue
        used.add(j)
        pick[k] = candidates[j]
        search(k + 1, count + 1, total + cost[k][j])
        used.delete(j)
      }
      pick[k] = undefined
    }
    search(0, 0, 0)
    return best
  }

  private take(i: number, person: TrackedPerson, now: number): void {
    const place = this.places[i]
    place.guest = this.open && torsoSize(person) < this.front(now) * BACKGROUND
    place.id = person.id ?? -1
    place.used = true
    // A new body: its speed starts from rest
    place.x = NaN
    this.players[i] = person
    this.see(place, person, now)
  }

  private see(place: Place, person: TrackedPerson, now: number): void {
    const center = bodyCenter(person)
    const dt = now - place.at
    place.velocity = Number.isNaN(place.x) || dt <= 0 || dt > PREDICT_MS ? 0 : place.velocity * 0.5 + ((center - place.x) / dt) * 0.5
    place.x = center
    place.at = now
    place.size = torsoSize(person)
    if (place.guest && place.size >= this.front(now) * BACKGROUND) place.guest = false
  }
}

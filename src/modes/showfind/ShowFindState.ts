import { atLevel, type Level } from '../../game/level'
import { GestureHold } from '../../pose/gestures'
import { heldObject, OBJECT_LABELS, type ObjectLabel, type SeenObject, type ViewPoint } from '../../pose/objects'
import { LEVELS, type Tuning } from './levels'
import { thingOf, THINGS, type Thing } from './things'

/** Ms from the start of an ask to the voice that asks, so it does not talk over "Go!". */
export const ASK_DELAY_MS = 900
/** Ms the confetti and the sticker show after a find. */
export const FOUND_MS = 2600
/** Ms of the kind "Let's find something else!" after a time-out or a skip. */
export const NEXT_MS = 2400
/**
 * A hold survives a gap this long without the thing: the object model runs every 100 to 200 ms
 * (objectInterval in vision/visionPath), and it can miss a thing for a run while the hand turns it.
 */
export const OBJECT_GAP_MS = 450
/** Ms a hand stays on the skip arrow before the game skips the thing. */
export const SKIP_MS = 1500

/**
 * - 'ask': the voice asked for a thing; the game waits for a kid to hold it up.
 * - 'found': a kid holds it up: confetti, and the thing becomes a sticker.
 * - 'next': the thing did not come (the time-out) or a kid skipped it: a kind word, then the next.
 * - 'done': the game asked for all its things.
 */
export type Phase = 'ask' | 'found' | 'next' | 'done'

/** Why the game goes on to the next thing without a find. */
export type NextWhy = 'timeout' | 'skip'

export interface ShowFindEvents {
  /** The voice asks for `thing`. */
  ask(thing: Thing): void
  /** Half the time is over: look around the room for it. */
  remind(thing: Thing): void
  /** A kid holds up `seen`, but the game asks for `wanted`. */
  wrong(seen: Thing, wanted: Thing): void
  /** A kid holds the thing up. */
  found(thing: Thing, object: SeenObject): void
  /** No find: the game goes on to another thing, never a fail. */
  next(thing: Thing, why: NextWhy): void
}

/** What the camera sees in one frame. */
export interface ShowFindView {
  /** The things the object model found; undefined in a frame that did not run it (no news). */
  objects?: readonly SeenObject[]
  /** The hand points of the kids (pose/objects handPoints). */
  hands: readonly ViewPoint[]
  /** Width / height of the view. */
  aspect: number
  /** A hand is on the skip arrow. */
  skip: boolean
}

/**
 * The rules of Show and Find, without drawing or sound, so `node --test` can test them
 * (scripts/objects.test.mjs). `observe` takes what the camera sees in a frame, `update` moves
 * the game on; both get the time in ms. Nothing here can be lost: a thing that does not come
 * goes by with a kind word.
 */
export class ShowFindState {
  phase: Phase = 'ask'
  /** The thing the game asks for now. */
  thing: Thing = THINGS[0]
  /** The things found in this game, in order: the stickers. */
  readonly found: Thing[] = []
  /** Things asked for and finished (found, skipped or timed out). */
  finished = 0
  /** The time the current phase started. */
  phaseAt = 0
  /** The asked thing as a kid holds it now, for the drawing; null when none. */
  held: SeenObject | null = null
  /** 0-1: how far the hold of the asked thing is. */
  holdProgress = 0
  /** 0-1: how long a hand has been on the skip arrow. */
  skipProgress = 0
  private tuning: Tuning = atLevel(LEVELS, 1)
  private readonly hold = new GestureHold<ObjectLabel>(OBJECT_GAP_MS)
  private readonly other = new GestureHold<ObjectLabel>(OBJECT_GAP_MS)
  private heldAt = -Infinity
  private skipSince: number | null = null
  private asked = false
  private reminded = false
  /** Things held up by mistake during this ask that the voice named already. */
  private readonly named = new Set<ObjectLabel>()
  /** The things still to ask in this game, in a shuffled order. */
  private bag: Thing[] = []

  constructor(private readonly events: ShowFindEvents, private readonly random: () => number = Math.random) {}

  get goal(): number {
    return this.tuning.goal
  }

  /** The thing the game wants now, or null between asks (for the simulator). */
  get wanted(): ObjectLabel | null {
    return this.phase === 'ask' && this.asked ? this.thing.label : null
  }

  reset(level: Level, now: number): void {
    this.tuning = atLevel(LEVELS, level)
    this.found.length = 0
    this.finished = 0
    this.bag = this.shuffled()
    this.startAsk(this.bag.pop() ?? THINGS[0], now)
  }

  /** What the camera sees in one frame. */
  observe(view: ShowFindView, now: number): void {
    if (!this.wanted) return
    // The skip arrow: one hand held on it
    if (view.skip) {
      this.skipSince ??= now
      this.skipProgress = Math.min(1, (now - this.skipSince) / SKIP_MS)
      if (this.skipProgress >= 1) {
        this.goNext('skip', now)
        return
      }
    } else {
      this.skipSince = null
      this.skipProgress = 0
    }
    if (now - this.heldAt > OBJECT_GAP_MS) this.held = null
    if (!view.objects) return

    const { minScore, holdMs } = this.tuning
    const wanted = heldObject(view.objects, [this.thing.label], minScore, view.hands, view.aspect)
    const ms = this.hold.update(wanted ? this.thing.label : null, now)
    if (wanted) {
      this.held = wanted
      this.heldAt = now
    }
    this.holdProgress = ms < 0 ? 0 : Math.min(1, ms / holdMs)
    if (wanted && ms >= holdMs) {
      this.found.push(this.thing)
      this.enter('found', now)
      this.events.found(this.thing, wanted)
      return
    }

    // Another thing of the list held up: name it once per ask, then ask again
    const others = OBJECT_LABELS.filter((label) => label !== this.thing.label)
    const wrong = wanted ? null : heldObject(view.objects, others, minScore, view.hands, view.aspect)
    const wrongMs = this.other.update(wrong?.label ?? null, now)
    if (wrong && wrongMs >= holdMs && !this.named.has(wrong.label)) {
      this.named.add(wrong.label)
      this.events.wrong(thingOf(wrong.label), this.thing)
    }
  }

  update(now: number): void {
    const elapsed = now - this.phaseAt
    switch (this.phase) {
      case 'ask':
        if (!this.asked && elapsed >= ASK_DELAY_MS) {
          this.asked = true
          this.events.ask(this.thing)
        } else if (elapsed >= this.tuning.askMs) {
          this.goNext('timeout', now)
        } else if (!this.reminded && elapsed >= this.tuning.askMs / 2) {
          this.reminded = true
          this.events.remind(this.thing)
        }
        break
      case 'found':
        if (elapsed >= FOUND_MS) this.finish(now)
        break
      case 'next':
        if (elapsed >= NEXT_MS) this.finish(now)
        break
      case 'done':
        break
    }
  }

  private goNext(why: NextWhy, now: number): void {
    this.enter('next', now)
    this.events.next(this.thing, why)
  }

  /** One ask is over: the next thing, or the end of the game. */
  private finish(now: number): void {
    this.finished++
    if (this.finished >= this.tuning.goal) {
      this.phase = 'done'
      return
    }
    if (this.bag.length === 0) this.bag = this.shuffled(this.thing)
    this.startAsk(this.bag.pop() ?? THINGS[0], now)
  }

  private startAsk(thing: Thing, now: number): void {
    this.thing = thing
    this.asked = false
    this.reminded = false
    this.named.clear()
    this.hold.reset()
    this.other.reset()
    this.enter('ask', now)
  }

  private enter(phase: Phase, now: number): void {
    this.phase = phase
    this.phaseAt = now
    this.held = null
    this.heldAt = -Infinity
    this.holdProgress = 0
    this.skipSince = null
    this.skipProgress = 0
  }

  /** All things in a random order (the last one is asked first); `last` is not asked first. */
  private shuffled(last?: Thing): Thing[] {
    const bag = [...THINGS]
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1))
      ;[bag[i], bag[j]] = [bag[j], bag[i]]
    }
    if (last && bag[bag.length - 1] === last) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]]
    return bag
  }
}

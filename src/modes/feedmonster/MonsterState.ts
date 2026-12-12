import { atLevel, type Level } from '../../game/level'
import { GestureHold } from '../../pose/gestures'
import { FRUIT_LABELS, heldObject, type SeenObject, type ViewPoint } from '../../pose/objects'
import { OBJECT_GAP_MS } from '../showfind/ShowFindState'
import { LEVELS, type Tuning } from './levels'
import { fruitAtMouth } from './rules'

/** Ms from the start of a hungry phase to the voice, so it does not talk over "Go!". */
export const ASK_DELAY_MS = 900
/** Ms the monster chews after a bite. */
export const CHEW_MS = 2400
/** Ms between "Look around the room..." while no fruit comes. */
export const WAIT_MS = 25000
/** Ms a fruit is held up away from the mouth before "Bring it to my mouth!". */
export const CLOSER_MS = 2500

/**
 * - 'hungry': the mouth is open; the monster waits for a fruit.
 * - 'eat': it chews a bite, happy.
 * - 'done': it is full.
 */
export type Phase = 'hungry' | 'eat' | 'done'

export interface MonsterEvents {
  /** The mouth opens: `first` at the start of the game, else after a bite. */
  hungry(first: boolean): void
  /** No fruit for a while: look around the room. */
  look(): void
  /** A kid holds a fruit up, but not at the mouth. */
  closer(): void
  /** A bite of this fruit. */
  eat(fruit: SeenObject): void
}

/** What the camera sees in one frame. */
export interface MonsterView {
  /** The things the object model found; undefined in a frame that did not run it (no news). */
  objects?: readonly SeenObject[]
  /** The hand points of the kid (pose/objects handPoints). */
  hands: readonly ViewPoint[]
  /** The middle of the mouth of the monster, in view coordinates. */
  mouth: ViewPoint
  /** Width / height of the view. */
  aspect: number
}

/**
 * The rules of Feed the Monster, without drawing or sound, so `node --test` can test them
 * (scripts/objects.test.mjs). A real fruit held at the mouth is a bite. The kid keeps the
 * fruit, so after a bite the fruit must leave the mouth before the next bite counts.
 */
export class MonsterState {
  phase: Phase = 'hungry'
  bites = 0
  /** The fruits of the bites, in order. */
  readonly eaten: SeenObject['label'][] = []
  phaseAt = 0
  /** The fruit at the mouth now, or a fruit held up elsewhere, for the drawing; null when none. */
  fruit: SeenObject | null = null
  /** 0-1: how far the bite is. */
  biteProgress = 0
  private tuning: Tuning = atLevel(LEVELS, 1)
  private readonly hold = new GestureHold<'mouth'>(OBJECT_GAP_MS)
  private fruitAt = -Infinity
  /** After a bite the fruit is still at the mouth: it must go away first. */
  private needAway = false
  private greeted = false
  private nextLookAt = 0
  private heldSince: number | null = null
  private heldSeenAt = -Infinity
  private hinted = false

  constructor(private readonly events: MonsterEvents) {}

  get goal(): number {
    return this.tuning.goal
  }

  /** How near the mouth (view heights) a fruit must be, at this level. */
  get mouthRadius(): number {
    return this.tuning.mouth
  }

  reset(level: Level, now: number): void {
    this.tuning = atLevel(LEVELS, level)
    this.bites = 0
    this.eaten.length = 0
    this.needAway = false
    this.enter('hungry', now)
  }

  observe(view: MonsterView, now: number): void {
    if (now - this.fruitAt > OBJECT_GAP_MS) this.fruit = null
    if (this.phase !== 'hungry' || !view.objects) return
    const { minScore, eatMs, mouth } = this.tuning
    const atMouth = fruitAtMouth(view.objects, view.mouth, mouth, minScore, view.aspect)
    const elsewhere = atMouth ? null : heldObject(view.objects, FRUIT_LABELS, minScore, view.hands, view.aspect)
    const shown = atMouth ?? elsewhere
    if (shown) {
      this.fruit = shown
      this.fruitAt = now
    }
    if (this.needAway) {
      if (!atMouth) this.needAway = false
      this.hold.reset()
      this.biteProgress = 0
      return
    }

    const ms = this.hold.update(atMouth ? 'mouth' : null, now)
    this.biteProgress = ms < 0 ? 0 : Math.min(1, ms / eatMs)
    if (atMouth && ms >= eatMs) {
      this.bites++
      this.eaten.push(atMouth.label)
      this.enter('eat', now)
      this.events.eat(atMouth)
      return
    }

    // A fruit held up away from the mouth for a while: say where to bring it, once per phase
    if (elsewhere) {
      this.heldSince ??= now
      this.heldSeenAt = now
      if (!this.hinted && now - this.heldSince >= CLOSER_MS) {
        this.hinted = true
        this.events.closer()
      }
    } else if (now - this.heldSeenAt > OBJECT_GAP_MS) {
      this.heldSince = null
    }
  }

  update(now: number): void {
    const elapsed = now - this.phaseAt
    switch (this.phase) {
      case 'hungry':
        if (!this.greeted && elapsed >= ASK_DELAY_MS) {
          this.greeted = true
          this.nextLookAt = now + WAIT_MS
          this.events.hungry(this.bites === 0)
        } else if (this.greeted && now >= this.nextLookAt) {
          this.nextLookAt = now + WAIT_MS
          this.events.look()
        }
        break
      case 'eat':
        if (elapsed < CHEW_MS) break
        if (this.bites >= this.tuning.goal) {
          this.phase = 'done'
          break
        }
        // The kid still holds the fruit at the mouth: it must go away before the next bite
        this.needAway = true
        this.enter('hungry', now)
        break
      case 'done':
        break
    }
  }

  private enter(phase: Phase, now: number): void {
    this.phase = phase
    this.phaseAt = now
    this.greeted = false
    this.hinted = false
    this.heldSince = null
    this.biteProgress = 0
    this.hold.reset()
  }
}

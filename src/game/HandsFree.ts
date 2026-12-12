import { HAND } from '../pose/HandDetector'
import { GestureHold, THUMB_UP_MS } from '../pose/gestures'
import { LM, type Landmark, type PoseFrame } from '../pose/PoseDetector'
import type { Rect } from '../renderer/body'
import { HANDS_UP_MS, HandsUpHold, LOCK_MS, overHead, ReadyGate, type GateState, type Point } from './readyGate'

/**
 * Touch-free buttons for a player who stands 2 m from the screen.
 *
 * - Hand cursor: a hand raised above the shoulder moves a cursor. The hand moves in a box
 *   above the shoulders that maps to the whole screen: a hand at shoulder height points at
 *   the bottom of the screen, a hand stretched up at the top. So every button is in reach
 *   while the hand stays up. Held on a button with `data-dwell` for DWELL_MS, the cursor
 *   presses the button. A ring on the cursor and a fill on the button show the time, and a
 *   soft tick sounds at each quarter.
 * - Hands up: both hands straight up over the head, held still for HANDS_UP_MS, press the
 *   `handsUp` button ("Hands up to play again"). Arms that flap or wave do not
 *   (readyGate.ts HandsUpHold).
 *
 * Hands-only games (Puppet Show) run no pose model: there the first hand is the cursor, and
 * two hands high in the picture for HANDS_UP_MS count as hands up.
 *
 * - Thumbs up: in games that run the hand model (ModeInfo.hands), a thumbs up of any hand,
 *   held for THUMB_UP_MS (pose/gestures), presses the `thumbsUp` button ("Play again", "Yes"
 *   on "Leave the game?"). Other games do not load the hand model for it.
 *
 * - Guard: during play the hands play the game, so the cursor is off. Only the `guard`
 *   button (the quick settings button in the corner) still takes a hold, with stricter
 *   rules: exactly one hand above its shoulder, held on the button for DWELL_MS. The cursor
 *   shows only while it is on the button. Hands-only games get no guard.
 * - Wait: after a round, holdOff() keeps the hands from pressing anything until the time of
 *   readyGate.ts passed and the hands went down. A ring on the panel fills meanwhile.
 */

const DWELL_MS = 1200
/** After a press, the cursor waits this long, so one hold never presses two buttons. */
const COOLDOWN_MS = 900
/** A wrist counts from this model visibility; a raised, moving arm gets lower values. */
const MIN_VISIBILITY = 0.3
/** How far above its shoulder a wrist must be to move the cursor, in frame heights. */
const RAISE = 0.03
/** Hands-only games: a hand above this frame height counts as raised high. */
const HAND_HIGH = 0.35
/** Hands-only games: the cursor moves this much further than the hand from the middle of the screen. */
const GAIN = 1.25
/** The pointer box: half its width is the shoulder width times this (about one arm). */
const REACH = 1.6
/** Height of the pointer box, in reaches; it ends just above the shoulders. */
const BOX_HEIGHT = 1.2
/** Smoothing of the cursor: the share of the new position per frame. */
const FOLLOW = 0.45
/** A button counts as hit this many CSS pixels outside its edges. */
const SLACK = 14
/** Hands-only games: two hands high, as a hold that never moves (no shoulders to measure with). */
const HANDS_HIGH: readonly [Point, Point] = [{ x: 0, y: 0 }, { x: 0, y: 0 }]

export type Tick = (quarter: number) => void

export class HandsFree {
  private readonly cursor: HTMLDivElement
  private enabled = false
  private x = 0
  private y = 0
  private shown = false
  private target: HTMLElement | null = null
  private targetSince = 0
  private quarter = 0
  private readonly hold = new HandsUpHold()
  /** The `handsUp` button shows the fill of a hold. */
  private upShown = false
  private cooldownUntil = 0
  private upButton: HTMLElement | null = null
  /**
   * The button that a thumbs up held for THUMB_UP_MS presses: "Play again" and "Yes, leave".
   * Only games that run the hand model have gestures (ModeInfo.hands), so in the other games
   * a thumbs up does nothing. setEnabled(false) clears it.
   */
  thumbsUp: HTMLElement | null = null
  private readonly thumb = new GestureHold<'Thumb_Up'>()
  /** The `thumbsUp` button shows the fill of a thumbs up. */
  private thumbShown = false
  /** The one button a hold can press while the cursor is off, see the guard in the header. */
  guard: HTMLElement | null = null
  /**
   * Set while a layer covers the screen (a tour, TourView.ts): the cursor presses only the
   * buttons inside it, never a button that the layer hides.
   */
  scope: HTMLElement | null = null
  /**
   * Hands up counts only after the hands were down once while the button showed, so kids who
   * cheer with their arms up at the end of a round do not start the next one by accident.
   */
  private upArmed = false
  private readonly gate = new ReadyGate()
  /** The ring that shows the wait of holdOff(); null when no wait runs. */
  private ring: HTMLElement | null = null

  /** The button that "hands up" presses, e.g. Play again; null: hands up does nothing. */
  get handsUp(): HTMLElement | null {
    return this.upButton
  }

  set handsUp(button: HTMLElement | null) {
    this.upButton = button
    this.upArmed = false
    // Another panel (or none): the wait of holdOff() ends
    this.gate.clear()
    this.showWait('ready')
  }

  /**
   * After a round: neither "hands up" nor the hand cursor press a button until the wait of
   * readyGate.ts ends. `ring` shows it: it fills for LOCK_MS (CSS), then `data-state` says
   * `lower` (put the hands down) or `ready`. Set `handsUp` first; a new `handsUp` ends the wait.
   */
  holdOff(ring: HTMLElement, now: number): void {
    this.gate.close(now)
    this.ring = ring
    ring.style.setProperty('--lock', `${LOCK_MS}ms`)
    this.showWait('locked')
  }

  constructor(root: HTMLElement, private readonly tick: Tick) {
    this.cursor = document.createElement('div')
    this.cursor.className = 'hand-cursor'
    this.cursor.setAttribute('aria-hidden', 'true')
    root.appendChild(this.cursor)
  }

  /** On while a panel with touch-free buttons shows; off hides the cursor. Both clear the guard. */
  setEnabled(on: boolean): void {
    this.enabled = on
    this.guard = null
    if (!on) {
      this.handsUp = null
      this.thumbsUp = null
      this.reset()
    }
  }

  /** One pose frame. `rect` maps the frame to the screen (coverRect of the game). */
  update(frame: PoseFrame, rect: Rect, now: number): void {
    const guard = this.enabled ? null : this.guard
    if ((!this.enabled && !guard) || now < this.cooldownUntil) {
      this.reset()
      return
    }
    const reading = frame.people.length > 0 ? readPeople(frame, rect) : readHands(frame, rect)
    if (guard) {
      this.updateGuard(guard, reading, now)
      return
    }
    const wait = this.gate.update(reading.down, now)
    this.showWait(wait)
    if (wait !== 'ready') {
      this.reset()
      return
    }
    const { point, up } = reading

    // A thumbs up wins over the cursor: the index finger of that hand points nowhere. i18n-ignore
    const thumb = this.thumb.update(frame.hands?.some((h) => h.gesture === 'Thumb_Up') ? 'Thumb_Up' : null, now)
    if (thumb >= 0 && this.thumbsUp?.isConnected) {
      this.hideCursor()
      this.leaveTarget()
      this.clearUp()
      if (thumb === 0) this.quarter = 0
      this.thumbShown = true
      this.fill(this.thumbsUp, thumb, THUMB_UP_MS)
      if (thumb >= THUMB_UP_MS) this.press(this.thumbsUp, now)
      return
    }
    this.clearThumb()

    if (!up) this.upArmed = true
    const held = this.hold.update(up, now)
    // Hands up wins over the cursor: both hands are high, so no single hand points
    if (held >= 0 && this.upArmed && this.handsUp?.isConnected) {
      this.hideCursor()
      this.leaveTarget()
      // A new hold (or the hands moved): the fill and its ticks start again
      if (held === 0) this.quarter = 0
      this.upShown = true
      this.fill(this.handsUp, held, HANDS_UP_MS)
      if (held >= HANDS_UP_MS) this.press(this.handsUp, now)
      return
    }
    this.clearUp()
    if (!point) {
      this.reset()
      return
    }

    this.follow(point)
    this.cursor.classList.add('visible')
    this.dwell(this.hitTest(this.x, this.y), now)
  }

  /** During play: one raised hand only, and the cursor shows only on the guard button. */
  private updateGuard(guard: HTMLElement, { point, raised }: Reading, now: number): void {
    if (!point || raised !== 1 || !guard.isConnected) {
      this.reset()
      return
    }
    this.follow(point)
    const hit = near(guard, this.x, this.y) ? guard : null
    this.cursor.classList.toggle('visible', hit !== null)
    this.dwell(hit, now)
  }

  /** Moves the cursor toward the point, smoothed. */
  private follow(point: { x: number; y: number }): void {
    const sx = clamp(point.x, 0, innerWidth)
    const sy = clamp(point.y, 0, innerHeight)
    if (!this.shown) {
      this.x = sx
      this.y = sy
    } else {
      this.x += (sx - this.x) * FOLLOW
      this.y += (sy - this.y) * FOLLOW
    }
    this.shown = true
    this.cursor.style.transform = `translate(${this.x}px, ${this.y}px)`
  }

  /** The cursor is on `hit` (or on no button): fills it, and presses it after DWELL_MS. */
  private dwell(hit: HTMLElement | null, now: number): void {
    if (hit !== this.target) {
      this.leaveTarget()
      this.target = hit
      this.targetSince = now
      this.quarter = 0
    }
    if (!hit) {
      this.cursor.style.setProperty('--dwell', '0')
      return
    }
    const held = now - this.targetSince
    this.fill(hit, held, DWELL_MS)
    this.cursor.style.setProperty('--dwell', String(Math.min(1, held / DWELL_MS)))
    if (held >= DWELL_MS) this.press(hit, now)
  }

  private showWait(state: GateState): void {
    if (!this.ring) return
    if (this.ring.dataset.state !== state) this.ring.dataset.state = state
    if (state === 'ready') this.ring = null
  }

  private fill(el: HTMLElement, held: number, total: number): void {
    const part = Math.min(1, held / total)
    el.classList.add('dwelling')
    el.style.setProperty('--dwell', part.toFixed(3))
    const quarter = Math.floor(part * 4)
    if (quarter > this.quarter) {
      this.quarter = quarter
      this.tick(quarter)
    }
  }

  private press(el: HTMLElement, now: number): void {
    this.cooldownUntil = now + COOLDOWN_MS
    this.reset()
    el.click()
  }

  private hitTest(x: number, y: number): HTMLElement | null {
    for (const el of (this.scope ?? document).querySelectorAll<HTMLElement>('[data-dwell]')) {
      if (near(el, x, y)) return el
    }
    return null
  }

  private leaveTarget(): void {
    if (!this.target) return
    this.target.classList.remove('dwelling')
    this.target.style.removeProperty('--dwell')
    this.target = null
    this.quarter = 0
  }

  private clearUp(): void {
    if (!this.upShown) return
    this.upShown = false
    this.handsUp?.classList.remove('dwelling')
    this.handsUp?.style.removeProperty('--dwell')
  }

  private clearThumb(): void {
    if (!this.thumbShown) return
    this.thumbShown = false
    this.thumbsUp?.classList.remove('dwelling')
    this.thumbsUp?.style.removeProperty('--dwell')
  }

  private hideCursor(): void {
    this.shown = false
    this.cursor.classList.remove('visible')
    this.cursor.style.setProperty('--dwell', '0')
  }

  private reset(): void {
    this.hideCursor()
    this.leaveTarget()
    this.clearUp()
    this.clearThumb()
    this.hold.reset()
    this.thumb.reset()
    this.quarter = 0
  }
}

interface Reading {
  /** Where the raised hand points, in screen CSS pixels. */
  point: { x: number; y: number } | null
  /** Both wrists of a person with both hands over the head (readyGate.ts overHead), or null. */
  up: readonly [Point, Point] | null
  /** Wrists above their shoulders, of all people; 0 for hands-only games (no guard there). */
  raised: number
  /** No hand is raised: no wrist above its shoulder, or (hands only) no hand high. */
  down: boolean
}

/** The point is on the shown element, or less than SLACK outside it. */
function near(el: HTMLElement, x: number, y: number): boolean {
  const r = el.getBoundingClientRect()
  if (r.width === 0) return false
  return x >= r.left - SLACK && x <= r.right + SLACK && y >= r.top - SLACK && y <= r.bottom + SLACK
}

function seen(p: Landmark): boolean {
  return p.visibility >= MIN_VISIBILITY
}

/**
 * Body poses: a wrist above its shoulder points, through the pointer box of its person; the
 * highest raised wrist wins. Both wrists straight up over the head are hands up.
 */
function readPeople(frame: PoseFrame, rect: Rect): Reading {
  let point: Reading['point'] = null
  let highest = -Infinity
  let up: Reading['up'] = null
  let raised = 0
  const px = (p: Landmark): number => rect.x + p.x * rect.width
  const py = (p: Landmark): number => rect.y + p.y * rect.height
  for (const person of frame.people) {
    const lm = person.landmarks
    const nose = lm[LM.nose]
    const left = lm[LM.leftWrist]
    const right = lm[LM.rightWrist]
    const leftShoulder = lm[LM.leftShoulder]
    const rightShoulder = lm[LM.rightShoulder]
    const shoulders = Math.max(1, Math.abs(px(leftShoulder) - px(rightShoulder)))
    const reach = shoulders * REACH
    const sx = (px(leftShoulder) + px(rightShoulder)) / 2
    const sy = (py(leftShoulder) + py(rightShoulder)) / 2
    if (!up && seen(nose) && seen(left) && seen(right)) {
      // In shoulder widths from the middle of the shoulders
      const hands: [Point, Point] = [
        { x: (px(left) - sx) / shoulders, y: (py(left) - sy) / shoulders },
        { x: (px(right) - sx) / shoulders, y: (py(right) - sy) / shoulders }
      ]
      if (overHead(hands[0], hands[1], (py(nose) - sy) / shoulders)) up = hands
    }
    const boxTop = sy - reach * BOX_HEIGHT
    for (const [wrist, shoulder] of [[left, leftShoulder], [right, rightShoulder]]) {
      if (!seen(wrist) || wrist.y > shoulder.y - RAISE) continue
      raised++
      const lift = shoulder.y - wrist.y
      if (lift <= highest) continue
      highest = lift
      point = {
        x: innerWidth / 2 + ((px(wrist) - sx) / reach) * (innerWidth / 2),
        y: ((py(wrist) - boxTop) / (reach * BOX_HEIGHT)) * innerHeight
      }
    }
  }
  return { point, up, raised, down: raised === 0 && !up }
}

/** Hands only: the first hand's index finger points; two hands high are hands up. */
function readHands(frame: PoseFrame, rect: Rect): Reading {
  const hands = frame.hands ?? []
  const high = hands.filter((h) => h.landmarks[HAND.wrist].y < HAND_HIGH)
  const tip = hands[0]?.landmarks[HAND.indexTip]
  const cx = innerWidth / 2
  const cy = innerHeight / 2
  const point = tip
    ? { x: cx + (rect.x + tip.x * rect.width - cx) * GAIN, y: cy + (rect.y + tip.y * rect.height - cy) * GAIN }
    : null
  return { point, up: high.length >= 2 ? HANDS_HIGH : null, raised: 0, down: high.length === 0 }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

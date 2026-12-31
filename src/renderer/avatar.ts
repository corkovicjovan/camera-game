import { artUrl, loadArt } from '../game/art'
import { GUESS_MIN_VISIBILITY } from '../game/edgeTuning'
import { angleDiff, clamp } from '../game/math'
import { HAND, type TrackedHand } from '../pose/HandDetector'
import { LM, MIN_HAND_VISIBILITY, MIN_VISIBILITY, type Landmark, type PoseFrame } from '../pose/PoseDetector'
import { splitAlpha } from './tint'

/*
 * Avatar display mode: a robot drawn from the pose points, with no camera picture. The
 * robot is a 2D rig of the parts in public/art/avatars/robot (see ART.md): each part turns
 * about its joint. The joints sit on the player's own points (shoulders, elbows, wrists,
 * hips, knees, ankles, nose), so the robot has the player's size and place on screen and
 * the hit tests of the games, which use the same points, still match what the kid sees.
 *
 * Units: one view height. A landmark (x, y) is at (x * aspect, y).
 */

export type Costume = 'none' | 'cape' | 'cat-ears' | 'crown' | 'helmet'

/** Part angles and lengths follow the points with this time constant, so the robot does not shake. */
const SMOOTH_MS = 70
/** The body size follows more slowly: it only changes when the player walks closer or away. */
const SIZE_SMOOTH_MS = 250
/** A part the camera loses keeps its last angle this long, then eases to the idle pose. */
const HOLD_MS = 300
const REST_SMOOTH_MS = 350
/** A player who leaves fades out over this time (the pose tracker already holds them 0.2 s). */
const FADE_MS = 400
/** Bends past this look broken on a robot (elbow, knee), radians. */
const MAX_ELBOW = 2.7
const MAX_KNEE = 2.5
const MAX_WRIST = 1.2
/** A measured part may be this much shorter or longer than the drawn part, so a pose-model jump does not stretch it. */
const MIN_STRETCH = 0.4
const MAX_STRETCH = 1.5
/** Limb thickness, relative to the torso scale. */
const LIMB_WIDTH = 0.85
/** Head image width, in torso lengths (shoulder middle to hip middle). */
const HEAD_WIDTH = 0.85
/** The middle of the face screen in head.webp, as a fraction of its size; it sits on the nose. */
const FACE: readonly [number, number] = [0.5, 0.57]
/** Torso length / shoulder width at the start, until the camera sees the hips. */
const START_RATIO = 1.35
/** Halo width around each part, as a fraction of its larger side. */
const HALO = 0.05
/**
 * Tinted halos kept per part, by opaque color (splitAlpha: a glow that pulses in alpha keeps
 * one); a new color repaints the least recently used one. Freeze Dance glows in 9 colors.
 */
const MAX_TINTS = 10
/** Fingertips nearer the wrist than this many palm lengths (wrist to middle knuckle): a fist. */
const FIST_RATIO = 1.35
/** A hand of the hand model belongs to a body wrist this near, in view heights. */
const HAND_MATCH = 0.12

const PINKY = [17, 18] as const

/** The points of each side: 0 is the player's left (the left of the mirrored screen), 1 the right. */
const SIDES = [
  { shoulder: LM.leftShoulder, elbow: LM.leftElbow, wrist: LM.leftWrist, index: LM.leftIndex, pinky: PINKY[0], hip: LM.leftHip, knee: LM.leftKnee, ankle: LM.leftAnkle },
  { shoulder: LM.rightShoulder, elbow: LM.rightElbow, wrist: LM.rightWrist, index: LM.rightIndex, pinky: PINKY[1], hip: LM.rightHip, knee: LM.rightKnee, ankle: LM.rightAnkle }
] as const

interface RigPart {
  file: string
  width: number
  height: number
  pivot: [number, number]
  attach?: [number, number]
  shoulderLeft?: [number, number]
  shoulderRight?: [number, number]
  hipLeft?: [number, number]
  hipRight?: [number, number]
}

/** One picture that turns about its pivot, with a white halo for the player color. */
interface Part {
  readonly img: HTMLImageElement
  readonly w: number
  readonly h: number
  /** The pivot in image pixels. */
  readonly px: number
  readonly py: number
  /** Pivot to attach point (the next joint), image pixels; 0 for end parts. */
  readonly length: number
  readonly pad: number
  readonly mask: HTMLCanvasElement
  readonly tints: Map<string, HTMLCanvasElement>
}

interface Robot {
  head: Part
  torso: Part
  upperArm: Part
  forearm: Part
  handOpen: Part
  fist: Part
  thigh: Part
  shin: Part
  foot: Part
  /** Torso points relative to the shoulder middle, image pixels. */
  shoulders: readonly [readonly [number, number], readonly [number, number]]
  hips: readonly [readonly [number, number], readonly [number, number]]
  /** Shoulder middle to hip middle, image pixels. */
  torsoLength: number
  shoulderSpan: number
}

/**
 * Where each costume goes. `pivot` is the point of the costume picture (512 x 512) that
 * sits on `at`: for a hat a point in the head picture relative to the face middle, for the
 * cape a point in the torso picture relative to the shoulder middle. `scale` is costume
 * pixels to head or torso pixels.
 */
const COSTUME_FIT: Record<Exclude<Costume, 'none'>, { on: 'head' | 'torso'; behind: boolean; pivot: [number, number]; at: [number, number]; scale: number }> = {
  crown: { on: 'head', behind: false, pivot: [256, 430], at: [0, -66], scale: 0.42 },
  'cat-ears': { on: 'head', behind: true, pivot: [256, 140], at: [0, -80], scale: 0.5 },
  helmet: { on: 'head', behind: true, pivot: [256, 270], at: [0, 4], scale: 0.86 },
  cape: { on: 'torso', behind: true, pivot: [256, 96], at: [0, -34], scale: 0.7 }
}

interface Limb {
  /** Angle as in PoseAngles: 0 points straight down, PI / 2 to the right of the screen. */
  a: number
  /** Joint to joint, view heights. */
  l: number
  seenAt: number
}

interface Side {
  upper: Limb
  fore: Limb
  hand: Limb
  thigh: Limb
  shin: Limb
  fist: boolean
}

/** The drawn state of one person, eased toward their points. */
interface Avatar {
  landmarks: readonly Landmark[]
  seenAt: number
  fresh: boolean
  /** Shoulder middle. */
  x: number
  y: number
  /** Torso turn on the canvas (radians), its length (shoulder middle to hip middle), its width scale. */
  rot: number
  size: number
  sole: number
  width: number
  ratio: number
  /** Nose, head tilt (radians on the canvas) and turn (-1 looks left on screen ... 1 right). */
  hx: number
  hy: number
  roll: number
  turn: number
  sides: [Side, Side]
}

let robot: Robot | null = null
let loading: Promise<void> | null = null
const costumes = new Map<Costume, Part | null>()
const avatars = new Map<number, Avatar>()
let aspect = 4 / 3
let lastStep = 0

/** Floor shadows need the pose aspect even when there is no camera layer. */
export function avatarAspect(): number {
  if (robot) stepOnce(robot)
  return robot ? aspect : 0
}

/** Bottom of the lower boot, not the pose ankle. */
export function avatarSole(id: number): number | undefined {
  return avatars.get(id)?.sole
}

function stepOnce(r: Robot): void {
  const time = document.timeline.currentTime
  const now = typeof time === 'number' ? time : performance.now()
  if (now !== lastStep) {
    step(r, Math.min(100, Math.max(0, now - lastStep)), now)
    lastStep = now
  }
}

/** Starts loading the robot pictures; the robot shows once they are in. */
export function loadAvatar(): void {
  // A failed load stays failed until the page reloads, so it does not retry every frame
  loading ??= loadRobot().then((r) => { robot = r }, (error) => { console.warn('Avatar art could not load', error) })
}

/**
 * The people of a new pose frame. `viewAspect` is the view width / height. `only` set: only
 * the person with this tracker id gets a robot (VisionSource.showOnly); the others fade out.
 * Call on every pose frame while Avatar mode can show; it is cheap.
 */
export function updateAvatars(frame: PoseFrame, viewAspect: number, only: number | null = null): void {
  aspect = viewAspect
  const now = performance.now()
  frame.people.forEach((person, i) => {
    if (only !== null && person.id !== only) return
    const id = person.id ?? -1 - i
    let avatar = avatars.get(id)
    if (!avatar) avatars.set(id, avatar = newAvatar(person.landmarks))
    avatar.landmarks = person.landmarks
    avatar.seenAt = now
    for (let s = 0; s < 2; s++) avatar.sides[s].fist = isFist(person.landmarks[SIDES[s].wrist], frame.hands)
  })
}

/**
 * Draws every player as a robot, mirrored like the camera picture, in the frame that
 * `drawBody` would use: `height` tall, its top at `top`, its middle at `centerX`. `color`
 * is the player color, drawn as a halo around the robot.
 */
export function drawAvatars(ctx: CanvasRenderingContext2D, centerX: number, top: number, height: number, color: string, costume: Costume): void {
  loadAvatar()
  if (!robot || avatars.size === 0) return
  stepOnce(robot)
  const now = lastStep
  const extra = costume === 'none' ? null : costumePart(costume)

  ctx.save()
  ctx.translate(centerX - (aspect * height) / 2, top)
  ctx.scale(height, height)
  const alpha = ctx.globalAlpha
  // All halos first, so one robot's halo never covers another robot
  for (let pass = 0; pass < 2; pass++) {
    for (const avatar of avatars.values()) {
      const fade = 1 - Math.max(0, now - avatar.seenAt) / FADE_MS
      if (fade <= 0) continue
      ctx.globalAlpha = alpha * Math.min(1, fade)
      drawRobot(ctx, robot, avatar, pass === 0 ? color : null, costume, extra)
    }
  }
  ctx.restore()
}

function newLimb(): Limb {
  return { a: 0, l: 0, seenAt: -Infinity }
}

function newAvatar(landmarks: readonly Landmark[]): Avatar {
  const side = (): Side => ({ upper: newLimb(), fore: newLimb(), hand: newLimb(), thigh: newLimb(), shin: newLimb(), fist: false })
  return {
    landmarks, seenAt: 0, fresh: true,
    x: 0, y: 0, rot: 0, size: 0.3, sole: 0, width: 0.7, ratio: START_RATIO,
    hx: 0, hy: 0, roll: 0, turn: 0,
    sides: [side(), side()]
  }
}

/** True when the hand model sees a closed hand at this wrist. */
function isFist(wrist: Landmark, hands: readonly TrackedHand[] | undefined): boolean {
  if (!hands) return false
  let best: TrackedHand | null = null
  let bestDistance = HAND_MATCH
  for (const hand of hands) {
    const w = hand.landmarks[HAND.wrist]
    const d = Math.hypot((w.x - wrist.x) * aspect, w.y - wrist.y)
    if (d < bestDistance) {
      best = hand
      bestDistance = d
    }
  }
  if (!best) return false
  const p = best.landmarks
  const w = p[HAND.wrist]
  const palm = Math.hypot(p[HAND.middleKnuckle].x - w.x, p[HAND.middleKnuckle].y - w.y)
  if (palm <= 0) return false
  let reach = 0
  for (const tip of [HAND.indexTip, HAND.middleTip, HAND.ringTip, HAND.pinkyTip]) {
    reach += Math.hypot(p[tip].x - w.x, p[tip].y - w.y)
  }
  return reach / 4 < palm * FIST_RATIO
}

/** Eases every avatar toward the points of its person; drops those who left. */
function step(r: Robot, dt: number, now: number): void {
  const k = 1 - Math.exp(-dt / SMOOTH_MS)
  const kSize = 1 - Math.exp(-dt / SIZE_SMOOTH_MS)
  const kRest = 1 - Math.exp(-dt / REST_SMOOTH_MS)
  for (const [id, avatar] of avatars) {
    if (now - avatar.seenAt > FADE_MS) avatars.delete(id)
    else stepAvatar(r, avatar, avatar.fresh ? 1 : k, avatar.fresh ? 1 : kSize, avatar.fresh ? 1 : kRest, now)
    avatar.fresh = false
  }
}

function stepAvatar(r: Robot, av: Avatar, k: number, kSize: number, kRest: number, now: number): void {
  const lm = av.landmarks
  const X = (i: number) => lm[i].x * aspect
  const Y = (i: number) => lm[i].y
  const seen = (i: number, cut = MIN_VISIBILITY) => lm[i].visibility >= cut
  // A point past the edge of the picture has a low visibility, but its guessed place still
  // shows the way: a limb that reaches out of the picture points to that edge instead of dropping
  const reach = (i: number, cut = MIN_VISIBILITY) => {
    const p = lm[i]
    return p.visibility >= cut || (p.visibility >= GUESS_MIN_VISIBILITY && (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1))
  }

  // Torso: on the shoulders, down to the hips when the camera sees them
  const ls = LM.leftShoulder, rs = LM.rightShoulder, lh = LM.leftHip, rh = LM.rightHip
  av.x = (X(ls) + X(rs)) / 2
  av.y = (Y(ls) + Y(rs)) / 2
  const shoulderWidth = Math.max(0.01, Math.hypot(X(rs) - X(ls), Y(rs) - Y(ls)))
  let length: number
  let rot: number
  if (seen(lh) && seen(rh)) {
    const dx = (X(lh) + X(rh)) / 2 - av.x
    const dy = (Y(lh) + Y(rh)) / 2 - av.y
    length = Math.max(0.02, Math.hypot(dx, dy))
    rot = -Math.atan2(dx, dy)
    av.ratio += (clamp(length / shoulderWidth, 0.8, 2.5) - av.ratio) * kSize
  } else {
    // Close play: no hips in view. Keep the body size the hips gave last, and stand upright
    // with the shoulder line
    length = shoulderWidth * av.ratio
    rot = Math.atan2(Y(rs) - Y(ls), X(rs) - X(ls))
  }
  av.size += (length - av.size) * kSize
  av.rot += angleDiff(rot, av.rot) * k
  const width = clamp((shoulderWidth / length) * (r.torsoLength / r.shoulderSpan), 0.62, 0.9)
  av.width += (width - av.width) * kSize

  // Head on the nose; tilt from the ear line, turn from the nose between the ears
  av.hx = X(LM.nose)
  av.hy = Y(LM.nose)
  let roll = av.rot
  let turn = 0
  if (seen(LM.leftEar) && seen(LM.rightEar)) {
    const ex = X(LM.rightEar) - X(LM.leftEar)
    const ey = Y(LM.rightEar) - Y(LM.leftEar)
    roll = clamp(Math.atan2(ey, ex), -0.8, 0.8)
    turn = clamp((av.hx - (X(LM.leftEar) + X(LM.rightEar)) / 2) / Math.max(0.005, Math.hypot(ex, ey) / 2), -1, 1)
  }
  av.roll += angleDiff(roll, av.roll) * k
  av.turn += (turn - av.turn) * k

  const ky = av.size / r.torsoLength
  const kx = ky * av.width
  const cos = Math.cos(av.rot)
  const sin = Math.sin(av.rot)
  for (let s = 0; s < 2; s++) {
    const p = SIDES[s]
    const side = av.sides[s]
    const out = s === 0 ? -1 : 1
    // Small idle sway for parts the camera does not see, different on each side
    const sway = Math.sin(now / 700 + s * 2.1)

    const [sx, sy] = r.shoulders[s]
    const shoulderX = av.x + sx * kx * cos - sy * ky * sin
    const shoulderY = av.y + sx * kx * sin + sy * ky * cos
    const armSeen = seen(p.shoulder, MIN_HAND_VISIBILITY) && reach(p.elbow, MIN_HAND_VISIBILITY)
    const upperRest = r.upperArm.length * ky
    ease(side.upper, armSeen, shoulderX, shoulderY, X(p.elbow), Y(p.elbow), -av.rot + out * (0.16 + sway * 0.03), upperRest, now, k, kRest)
    const foreSeen = reach(p.elbow, MIN_HAND_VISIBILITY) && reach(p.wrist, MIN_HAND_VISIBILITY)
    ease(side.fore, foreSeen, X(p.elbow), Y(p.elbow), X(p.wrist), Y(p.wrist), side.upper.a - out * 0.08, r.forearm.length * ky, now, k, kRest)
    side.fore.a = side.upper.a + clamp(angleDiff(side.fore.a, side.upper.a), -MAX_ELBOW, MAX_ELBOW)
    const handSeen = foreSeen && reach(p.index, MIN_HAND_VISIBILITY) && reach(p.pinky, MIN_HAND_VISIBILITY)
    const tipX = (X(p.index) + X(p.pinky)) / 2
    const tipY = (Y(p.index) + Y(p.pinky)) / 2
    ease(side.hand, handSeen, X(p.wrist), Y(p.wrist), tipX, tipY, side.fore.a, 0, now, k, kRest)
    side.hand.a = side.fore.a + clamp(angleDiff(side.hand.a, side.fore.a), -MAX_WRIST, MAX_WRIST)

    const [hx, hy] = r.hips[s]
    const hipX = av.x + hx * kx * cos - hy * ky * sin
    const hipY = av.y + hx * kx * sin + hy * ky * cos
    ease(side.thigh, seen(p.hip) && reach(p.knee), hipX, hipY, X(p.knee), Y(p.knee), -av.rot + out * (0.05 + sway * 0.02), r.thigh.length * ky, now, k, kRest)
    ease(side.shin, reach(p.knee) && reach(p.ankle), X(p.knee), Y(p.knee), X(p.ankle), Y(p.ankle), side.thigh.a - out * 0.03, r.shin.length * ky, now, k, kRest)
    side.shin.a = side.thigh.a + clamp(angleDiff(side.shin.a, side.thigh.a), -MAX_KNEE, MAX_KNEE)
    // Same hip, bone rotations and unstretched foot scale as drawRobot.
    const boot = (r.foot.h - r.foot.py) * ky * LIMB_WIDTH
    const sole = hipY + Math.cos(side.thigh.a) * side.thigh.l + Math.cos(side.shin.a) * (side.shin.l + boot)
    av.sole = s === 0 ? sole : Math.max(av.sole, sole)
  }
}

/**
 * Moves one part toward the line from (ax, ay) to (bx, by) when the camera sees it; else
 * holds it for a moment, then eases it to the idle angle `rest` at its drawn length
 * `nominal` (0 for a hand, which is not stretched).
 */
function ease(limb: Limb, seen: boolean, ax: number, ay: number, bx: number, by: number,
  rest: number, nominal: number, now: number, k: number, kRest: number): void {
  let angle: number
  let length: number
  let rate = k
  if (seen) {
    limb.seenAt = now
    angle = Math.atan2(bx - ax, by - ay)
    length = nominal > 0 ? clamp(Math.hypot(bx - ax, by - ay), nominal * MIN_STRETCH, nominal * MAX_STRETCH) : 0
  } else if (now - limb.seenAt < HOLD_MS) {
    return
  } else {
    angle = rest
    length = nominal
    rate = kRest
  }
  limb.a += angleDiff(angle, limb.a) * rate
  limb.l += (length - limb.l) * rate
}

/**
 * One robot. `halo` set: draws the halo of every part in that color; null: the parts.
 * Back to front: cape, legs, torso, helmet or ears, head, crown, arms.
 */
function drawRobot(ctx: CanvasRenderingContext2D, r: Robot, av: Avatar, halo: string | null, costume: Costume, extra: Part | null): void {
  const ky = av.size / r.torsoLength
  const kx = ky * av.width
  const kl = ky * LIMB_WIDTH
  const fit = costume === 'none' ? null : COSTUME_FIT[costume]

  // Torso space: origin on the shoulder middle, torso picture pixels
  ctx.save()
  ctx.translate(av.x, av.y)
  ctx.rotate(av.rot)
  ctx.scale(kx, ky)
  if (extra && fit?.on === 'torso') placed(ctx, extra, fit.at, fit.scale, halo)
  ctx.restore()

  for (let s = 0; s < 2; s++) {
    const side = av.sides[s]
    const flip = s === 0 ? -1 : 1
    const [hx, hy] = r.hips[s]
    ctx.save()
    ctx.translate(av.x, av.y)
    ctx.rotate(av.rot)
    ctx.translate(hx * kx, hy * ky)
    ctx.rotate(-av.rot)
    bone(ctx, r.thigh, side.thigh, flip, kl, halo)
    bone(ctx, r.shin, side.shin, flip, kl, halo)
    bone(ctx, r.foot, side.shin, flip, kl, halo)
    ctx.restore()
  }

  ctx.save()
  ctx.translate(av.x, av.y)
  ctx.rotate(av.rot)
  ctx.scale(kx, ky)
  part(ctx, r.torso, r.torso.px, r.torso.py - r.torsoLength, halo)
  ctx.restore()

  // Head space: origin on the nose (the face middle), head picture pixels
  const kh = (av.size * HEAD_WIDTH) / r.head.w
  ctx.save()
  ctx.translate(av.hx, av.hy)
  ctx.rotate(av.roll)
  ctx.translate(av.turn * r.head.w * 0.06 * kh, 0)
  ctx.scale(kh * (1 - Math.abs(av.turn) * 0.12), kh)
  if (extra && fit?.on === 'head' && fit.behind) placed(ctx, extra, fit.at, fit.scale, halo)
  part(ctx, r.head, r.head.w * FACE[0], r.head.h * FACE[1], halo)
  if (extra && fit?.on === 'head' && !fit.behind) placed(ctx, extra, fit.at, fit.scale, halo)
  ctx.restore()

  for (let s = 0; s < 2; s++) {
    const side = av.sides[s]
    const flip = s === 0 ? -1 : 1
    const [sx, sy] = r.shoulders[s]
    ctx.save()
    ctx.translate(av.x, av.y)
    ctx.rotate(av.rot)
    ctx.translate(sx * kx, sy * ky)
    ctx.rotate(-av.rot)
    bone(ctx, r.upperArm, side.upper, flip, kl, halo)
    bone(ctx, r.forearm, side.fore, flip, kl, halo)
    bone(ctx, side.fist ? r.fist : r.handOpen, side.hand, flip, kl, halo)
    ctx.restore()
  }
}

/**
 * Draws a limb part from the current joint along `limb`, then moves the origin to its end
 * joint. The part is `width` thick and stretched to the limb length.
 */
function bone(ctx: CanvasRenderingContext2D, p: Part, limb: Limb, flip: number, width: number, halo: string | null): void {
  ctx.rotate(-limb.a)
  const stretch = p.length > 0 ? limb.l / p.length : width
  ctx.save()
  ctx.scale(flip * width, stretch)
  part(ctx, p, p.px, p.py, halo)
  ctx.restore()
  ctx.translate(0, limb.l)
  ctx.rotate(limb.a)
}

/** A costume at its fit point, in the current head or torso space. */
function placed(ctx: CanvasRenderingContext2D, p: Part, at: readonly [number, number], scale: number, halo: string | null): void {
  ctx.save()
  ctx.translate(at[0], at[1])
  ctx.scale(scale, scale)
  part(ctx, p, p.px, p.py, halo)
  ctx.restore()
}

/** The picture, or its halo in `halo` color, with the point (ox, oy) of the picture on the origin. */
function part(ctx: CanvasRenderingContext2D, p: Part, ox: number, oy: number, halo: string | null): void {
  if (halo === null) {
    ctx.drawImage(p.img, -ox, -oy, p.w, p.h)
    return
  }
  const { rgb, alpha } = splitAlpha(halo)
  const before = ctx.globalAlpha
  ctx.globalAlpha = before * alpha
  ctx.drawImage(tinted(p, rgb), -ox - p.pad, -oy - p.pad, p.w + p.pad * 2, p.h + p.pad * 2)
  ctx.globalAlpha = before
}

/**
 * The halo of a part in one opaque color, made once per color. The Map keeps the most
 * recently used color last; a new color past MAX_TINTS repaints the canvas of the oldest.
 */
function tinted(p: Part, rgb: string): HTMLCanvasElement {
  let canvas = p.tints.get(rgb)
  if (canvas) {
    p.tints.delete(rgb)
    p.tints.set(rgb, canvas)
    return canvas
  }
  const oldest = p.tints.size >= MAX_TINTS ? p.tints.keys().next().value : undefined
  if (oldest !== undefined) {
    canvas = p.tints.get(oldest)!
    p.tints.delete(oldest)
  } else {
    canvas = document.createElement('canvas')
    canvas.width = p.mask.width
    canvas.height = p.mask.height
  }
  const g = canvas.getContext('2d')!
  g.globalCompositeOperation = 'copy'
  g.drawImage(p.mask, 0, 0)
  g.globalCompositeOperation = 'source-in'
  g.fillStyle = rgb
  g.fillRect(0, 0, canvas.width, canvas.height)
  p.tints.set(rgb, canvas)
  return canvas
}

/** The picture grown by `pad` pixels on every side, in white with a soft outer edge. */
function silhouette(img: HTMLImageElement, pad: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth + pad * 2
  canvas.height = img.naturalHeight + pad * 2
  const g = canvas.getContext('2d')!
  for (const [radius, alpha, count] of [[pad, 0.35, 16], [pad * 0.6, 1, 12]]) {
    g.globalAlpha = alpha
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      g.drawImage(img, pad + Math.cos(a) * radius, pad + Math.sin(a) * radius)
    }
  }
  g.globalAlpha = 1
  g.drawImage(img, pad, pad)
  g.globalCompositeOperation = 'source-in'
  g.fillStyle = 'white'
  g.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}

/** A picture of public/art (see game/art), with its halo; `path` as for `loadArt`. */
async function loadPart(path: string, pivotX: number, pivotY: number, length = 0): Promise<Part> {
  const img = loadArt(path)
  await img.decode()
  const w = img.naturalWidth
  const h = img.naturalHeight
  const pad = Math.round(Math.max(w, h) * HALO)
  return { img, w, h, px: pivotX * w, py: pivotY * h, length: length * h, pad, mask: silhouette(img, pad), tints: new Map() }
}

async function loadRobot(): Promise<Robot> {
  const base = 'avatars/robot/'
  const rig = (await (await fetch(artUrl(`${base}rig.json`))).json()) as { parts: Record<string, RigPart> }
  const load = (name: string) => {
    const p = rig.parts[name]
    return loadPart(base + p.file, p.pivot[0], p.pivot[1], p.attach ? p.attach[1] - p.pivot[1] : 0)
  }
  const [head, torso, upperArm, forearm, handOpen, fist, thigh, shin, foot] = await Promise.all(
    ['head', 'torso', 'upper-arm', 'forearm', 'hand-open', 'hand-fist', 'thigh', 'shin', 'foot'].map(load))
  const t = rig.parts.torso
  const tw = torso.w
  const th = torso.h
  const shoulderY = ((t.shoulderLeft![1] + t.shoulderRight![1]) / 2) * th
  // Torso points relative to the shoulder middle
  const point = (q: [number, number]) => [q[0] * tw - tw / 2, q[1] * th - shoulderY] as const
  return {
    head, torso, upperArm, forearm, handOpen, fist, thigh, shin, foot,
    shoulders: [point(t.shoulderLeft!), point(t.shoulderRight!)],
    hips: [point(t.hipLeft!), point(t.hipRight!)],
    torsoLength: t.pivot[1] * th - shoulderY,
    shoulderSpan: (t.shoulderRight![0] - t.shoulderLeft![0]) * tw
  }
}

/** The costume picture, loaded the first time it is worn; null until then. */
function costumePart(costume: Exclude<Costume, 'none'>): Part | null {
  if (!costumes.has(costume)) {
    costumes.set(costume, null)
    const { pivot } = COSTUME_FIT[costume]
    loadPart(`costumes/${costume}.webp`, pivot[0] / 512, pivot[1] / 512).then(
      (p) => { costumes.set(costume, p) },
      (error) => { console.warn(`Costume ${costume} could not load`, error) })
  }
  return costumes.get(costume) ?? null
}

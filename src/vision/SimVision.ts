import { HAND_POINT_COUNT, HandFrameBuilder, type RawHand } from '../pose/HandDetector'
import type { Gesture } from '../pose/gestures'
import type { Blendshape } from '../pose/expressions'
import type { TrackedFace } from '../pose/faces'
import type { ObjectLabel, SeenObject, ViewPoint } from '../pose/objects'
import { LANDMARK_COUNT, LM, PoseFrameBuilder, type Landmark, type PoseFrame, type TrackedPerson } from '../pose/PoseDetector'
import { PART_COUNT } from '../pose/poseMatch'
import { coverRect } from '../renderer/body'
import { Framing } from './Framing'
import type { ToyShot, VisionNeeds, VisionSource } from './VisionSource'

/**
 * Simulated players for development without a camera: open the game with `?sim` in the URL.
 * No models load and no camera starts; stick figures stand in for the players.
 *
 *   Player 1: ← → move, ↑ jump, ↓ squat (hold), mouse = right hand (hold Shift: left hand)
 *   Player 2: J L move, I jump, K squat (hold)
 *   `?sim=auto`: everyone moves on their own (sways, jumps, squats, waves). Games whose main
 *   move this does not do get a move of their own (MOVES below): draw and release a bow,
 *   punch, copy a pose, run up and jump or throw.
 *
 * `window.sim.people[i]` can be changed from the browser console or a test script.
 * Set `size` below 1 to make a player stand farther away, to try the room zoom.
 *
 * Games that need hands also get simulated hands, two per person, in `window.sim.hands`:
 *   Hand 1: the mouse moves it; mouse button or Space (hold) closes its mouth;
 *           1 2 3 4 (hold) show a fist, an open palm, a V (Victory) or a thumbs up
 *   Hand 2: W A S D move it; Q (hold) closes its mouth
 *   `?sim=auto`: the hands also show a fist, an open palm and a V in turn.
 *
 * Games that need faces get a face on each stick figure. Both wrists at the face hide it, as
 * hands in front of a real face do: hold H to put the hands of player 1 on the face.
 *   `?sim=auto`: in Peekaboo, each player hides the face and peeks out in turn.
 *
 * Games that find things (Show and Find, Feed the Monster) get the thing the game wants
 * (`window.simWanted`) in the right hand of player 1 while O is held, or at the place the game
 * names (the mouth of the monster). Move the hand with the mouse.
 *   `?sim=auto`: the thing shows for 3 s of every 6 s.
 *
 * Games that read expressions (Funny Faces, Space Flap: Puff) also get blendshape scores on
 * each face: SimPerson.face. Hold 5 (mouth open), 6 (smile), 7 (puff), 8 (eyes closed) or 9
 * (eyebrows up) for the face of player 1.
 *   `?sim=auto`: in Funny Faces each player makes the face asked; in Space Flap: Puff the player puffs.
 */
export interface SimPerson {
  x: number          // body center, 0-1 across the camera frame (mirrored, like landmarks)
  squat: number      // 0 standing - 1 deep squat
  lift: number       // jump height, fraction of the frame height
  leftArm: number    // radians away from hanging down; Math.PI is straight up
  rightArm: number
  leftHand: { x: number; y: number } | null  // pins the wrist here (mirrored camera coords)
  rightHand: { x: number; y: number } | null
  size: number       // 1 = normal; smaller stands farther from the camera (feet stay at the bottom)
  /** Knee lifts, 0 standing - 1 knee up (running on the spot). */
  leftKnee?: number
  rightKnee?: number
  /** The wrist pushed toward the camera (MediaPipe z): 1 a full punch, negative swings it back. */
  leftPush?: number
  rightPush?: number
  /**
   * Part angles in the order of pose/poseMatch (upper arm, forearm, left and right, then thigh,
   * shin, torso): the limbs take them. NaN, or no `pose`, leaves a part as the other fields set it.
   * The torso stays upright.
   */
  pose?: ArrayLike<number> | null
  /** Blendshape scores of the face (pose/expressions), in games that read expressions; a missing one is 0. */
  face?: Partial<Record<Blendshape, number>>
}

/** A simulated hand, held like a sock puppet: the fingers are the upper jaw, the thumb the lower jaw. */
export interface SimHand {
  x: number         // centre of the hand, 0-1 across the camera frame (mirrored, like landmarks)
  y: number
  open: number      // mouth: 0 closed (thumb tip on the finger tips) - 1 wide open
  tilt: number      // radians, clockwise on screen; 0: side view, fingers point to the middle
  side?: 'Left' | 'Right' // the player's own hand; default: even entries right, odd entries left
  palm?: boolean    // palm toward the camera with the fingers up, instead of the side view
  size?: number     // 1 = a child an arm's length from the camera
  /** What the gesture model says for this hand (pose/gestures); default `None`. The points do not change. */
  gesture?: Gesture
}

/** The faces of Funny Faces as blendshape scores, by its move names (funnyfaces/moves). */
const SIM_FACES: Readonly<Record<string, Partial<Record<Blendshape, number>>>> = {
  mouth: { jawOpen: 0.8 },
  smile: { mouthSmileLeft: 0.8, mouthSmileRight: 0.75 },
  puff: { cheekPuff: 0.45, mouthPucker: 0.6 },
  eyes: { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 },
  brows: { browInnerUp: 0.7 },
  surprise: { jawOpen: 0.8, browInnerUp: 0.7 }
}
/** Keys 5 to 9 (hold): the face of player 1. */
const FACE_KEYS: Readonly<Record<string, string>> = { 5: 'mouth', 6: 'smile', 7: 'puff', 8: 'eyes', 9: 'brows' }
/** A calm face: every score a little over 0, as the model gives it. */
const CALM_SCORE = 0.04

/** Keys 1 to 4 (hold): the gesture of hand 1. */
const GESTURE_KEYS: Readonly<Record<string, Gesture>> = { 1: 'Closed_Fist', 2: 'Open_Palm', 3: 'Victory', 4: 'Thumb_Up' } // i18n-ignore
/** `?sim=auto`: the gestures the hands show in turn, each for AUTO_GESTURE_MS. */
const AUTO_GESTURES: readonly Gesture[] = ['Closed_Fist', 'Open_Palm', 'Victory'] // i18n-ignore: gesture names
const AUTO_GESTURE_MS = 2000

/** The size of a simulated thing, in view heights. */
const THING_SIZE = 0.12
/** `?sim=auto`: the thing shows for the second half of each period. */
const AUTO_THING_MS = 6000

declare global {
  interface Window {
    /** The simulator, when the game runs with `?sim`. */
    sim?: SimVision
    /**
     * The thing the running game wants, set by the game in the simulator, so a stick figure can
     * hold it up: its label, and where to hold it (null: in the right hand of player 1).
     */
    simWanted?: () => { label: ObjectLabel; at: ViewPoint | null } | null
  }
}

const WIDTH = 640
const HEIGHT = 480
const ASPECT = WIDTH / HEIGHT
const GLOW_WIDTH = 64
const FRAME_MS = 33
const JUMP_MS = 550
const JUMP_HEIGHT = 0.12
const MOVE_PER_FRAME = 0.012
const COLORS = ['#4FA3FF', '#FF7EB6']
const SKIN = '#F5C9A0'
const HAND_MOVE_PER_FRAME = 0.015
/** Wrist to middle knuckle, in frame heights, for a hand of size 1. */
const PALM = 0.085
/** Mouth fully open: angle between the fingers and the thumb, radians. */
const JAW = 0.9
/** How fast a simulated mouth opens or closes, full travel per second. */
const JAW_SPEED = 9
/** Half the shoulder width and the bones, in frame heights, for a person of size 1. */
const HALF_SHOULDER = 0.085
const UPPER_ARM = 0.13
const FOREARM = 0.12
const THIGH = 0.19
const SHIN = 0.16
/** Shoulder height of a person standing (squat 0, no jump), in frame heights. */
const SHOULDER_Y = 0.35
/** How far a full punch brings the wrist toward the camera (MediaPipe z, about frame widths). */
const PUSH_Z = 0.2

/** The parts of a pose (pose/poseMatch order): first joint, end joint, length, and the points below the end that move along. */
const POSE_PARTS: readonly (readonly [number, number, number, readonly number[]])[] = [
  [LM.leftShoulder, LM.leftElbow, UPPER_ARM, [LM.leftWrist, 17, 19, 21]],
  [LM.leftElbow, LM.leftWrist, FOREARM, [17, 19, 21]],
  [LM.rightShoulder, LM.rightElbow, UPPER_ARM, [LM.rightWrist, 18, 20, 22]],
  [LM.rightElbow, LM.rightWrist, FOREARM, [18, 20, 22]],
  [LM.leftHip, LM.leftKnee, THIGH, [LM.leftAnkle, 29, LM.leftFootIndex]],
  [LM.leftKnee, LM.leftAnkle, SHIN, [29, LM.leftFootIndex]],
  [LM.rightHip, LM.rightKnee, THIGH, [LM.rightAnkle, 30, LM.rightFootIndex]],
  [LM.rightKnee, LM.rightAnkle, SHIN, [30, LM.rightFootIndex]]
]

const BONES: [number, number][] = [
  [LM.leftShoulder, LM.leftElbow], [LM.leftElbow, LM.leftWrist],
  [LM.rightShoulder, LM.rightElbow], [LM.rightElbow, LM.rightWrist],
  [LM.leftHip, LM.leftKnee], [LM.leftKnee, LM.leftAnkle],
  [LM.rightHip, LM.rightKnee], [LM.rightKnee, LM.rightAnkle]
]

interface Controls {
  left: string
  right: string
  jump: string
  squat: string
}

const CONTROLS: Controls[] = [
  { left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', squat: 'ArrowDown' },
  { left: 'j', right: 'l', jump: 'i', squat: 'k' }
]

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context for the simulator')
  return ctx
}

export class SimVision implements VisionSource {
  readonly layers = {
    frame: undefined as PoseFrame | undefined,
    bodyCanvas: document.createElement('canvas'),
    glowCanvas: document.createElement('canvas'),
    /** BodyLayers.revision: one more per drawn frame. */
    revision: 0
  }
  readonly aspect = ASPECT
  readonly framing = new Framing()
  showOnly: number | null = null
  /** Tracker id of each stick figure in the last frame, so `showOnly` can leave the others out of the layers. */
  private readonly ids: number[] = []

  /** The whole simulated camera picture; the view is cut out of it like from a camera. */
  private readonly wideCanvas = document.createElement('canvas')
  private readonly wideCtx = context2d(this.wideCanvas)
  private readonly bodyCtx = context2d(this.layers.bodyCanvas)
  private readonly glowCtx = context2d(this.layers.glowCanvas)
  private readonly frames = new PoseFrameBuilder()
  private readonly handFrames = new HandFrameBuilder(false)
  private needs: VisionNeeds = { people: 1, hands: 0, faces: false, objects: false }
  private readonly keys = new Set<string>()
  private readonly jumpStart: number[] = []
  private readonly auto: boolean
  /** The game picked last on the menu (its data-mode), for its own move with `?sim=auto`. */
  private game = ''
  people: SimPerson[] = []
  /** Simulated hands, only while a game that needs hands runs. */
  hands: SimHand[] = []
  /** Mouth opening as drawn, moving toward each hand's `open`. */
  private readonly shownOpen: number[] = []
  private onFrame: (frame: PoseFrame) => void = () => {}
  private timer = 0

  constructor() {
    this.auto = new URLSearchParams(location.search).get('sim') === 'auto'
    this.layers.bodyCanvas.width = this.wideCanvas.width = WIDTH
    this.layers.bodyCanvas.height = this.wideCanvas.height = HEIGHT
    this.layers.glowCanvas.width = GLOW_WIDTH
    this.layers.glowCanvas.height = Math.round(GLOW_WIDTH / ASPECT)
    window.sim = this

    window.addEventListener('keydown', (e) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if (!this.keys.has(key)) {
        CONTROLS.forEach((c, i) => { if (key === c.jump) this.jump(i) })
        this.closeMouth(key, true)
        if (key in GESTURE_KEYS && this.hands[0]) this.hands[0].gesture = GESTURE_KEYS[key]
        if (key === 'h' && this.needs.faces && this.people[0]) coverFace(this.people[0], true)
        if (key in FACE_KEYS && this.people[0]) this.people[0].face = SIM_FACES[FACE_KEYS[key]]
      }
      this.keys.add(key)
    })
    window.addEventListener('keyup', (e) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      this.keys.delete(key)
      this.closeMouth(key, false)
      if (key in GESTURE_KEYS && this.hands[0]?.gesture === GESTURE_KEYS[key]) this.hands[0].gesture = 'None' // i18n-ignore
      if (key === 'h' && this.needs.faces && this.people[0]) coverFace(this.people[0], false)
      if (key in FACE_KEYS && this.people[0]) this.people[0].face = undefined
    })
    // The game a menu card (or the daily card) starts
    document.addEventListener('click', (e) => {
      const card = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-mode]') : null
      if (card?.dataset.mode) this.game = card.dataset.mode
    }, true)
    window.addEventListener('mousedown', (e) => { if (e.button === 0 && this.hands[0]) this.hands[0].open = 0 })
    window.addEventListener('mouseup', (e) => { if (e.button === 0 && this.hands[0]) this.hands[0].open = 1 })
    window.addEventListener('mousemove', (e) => {
      const person = this.people[0]
      if (!person) return
      const rect = coverRect(window.innerWidth, window.innerHeight, ASPECT)
      const crop = this.framing.crop
      // Screen -> view -> whole picture
      const point = {
        x: crop.x + ((e.clientX - rect.x) / rect.width) * crop.w,
        y: crop.y + ((e.clientY - rect.y) / rect.height) * crop.h
      }
      if (this.hands[0]) Object.assign(this.hands[0], point)
      else if (e.shiftKey) person.leftHand = point
      else person.rightHand = point
    })
  }

  /** Space closes the mouth of hand 1, Q the mouth of hand 2, while held. */
  private closeMouth(key: string, down: boolean): void {
    const hand = key === ' ' ? this.hands[0] : key === 'q' ? this.hands[1] : undefined
    if (hand) hand.open = down ? 0 : 1
  }

  async init(): Promise<void> {}

  preload(): void {}

  async open(needs: VisionNeeds, onFrame: (frame: PoseFrame) => void): Promise<void> {
    this.onFrame = onFrame
    this.needs = needs
    this.showOnly = null
    this.framing.need = needs.people
    // A hands-only game still shows a stick figure behind the hands
    const count = Math.max(1, needs.people)
    this.people = Array.from({ length: count }, (_, i) => ({
      x: count === 1 ? 0.5 : 0.3 + 0.4 * i,
      squat: 0,
      lift: 0,
      leftArm: 0.25,
      rightArm: 0.25,
      leftHand: null,
      rightHand: null,
      size: 1
    }))
    // Two hands per person, held up in front of the chest
    this.hands = Array.from({ length: Math.min(needs.hands, count * 2) }, (_, i) => ({
      x: this.people[i >> 1].x + (i % 2 === 0 ? 0.17 : -0.17),
      y: 0.5,
      open: 1,
      tilt: 0
    }))
    this.shownOpen.length = 0
    this.resume()
  }

  close(): void {
    this.pause()
  }

  pause(): void {
    clearInterval(this.timer)
  }

  async applyDisplayMode(): Promise<void> {}

  /** The stick figures cost nothing to draw: the layers go on. */
  hold(): void {}

  /** Toy Hero without a camera: a brown plush bear head at the point, and its mask. */
  async cutOut({ x, y }: ViewPoint): Promise<ToyShot | null> {
    const picture = document.createElement('canvas')
    picture.width = WIDTH
    picture.height = HEIGHT
    const ctx = context2d(picture)
    const r = HEIGHT * 0.08
    ctx.fillStyle = '#B07A4A'
    for (const [dx, dy, size] of [[0, 0, 1], [-0.75, -0.8, 0.42], [0.75, -0.8, 0.42]]) {
      ctx.beginPath()
      ctx.arc((1 - x) * WIDTH + dx * r, y * HEIGHT + dy * r, size * r, 0, Math.PI * 2)
      ctx.fill()
    }
    const pixels = ctx.getImageData(0, 0, WIDTH, HEIGHT).data
    const confidence = new Float32Array(WIDTH * HEIGHT)
    for (let i = 0; i < confidence.length; i++) confidence[i] = pixels[i * 4 + 3] / 255
    return { picture, mask: { width: WIDTH, height: HEIGHT, confidence } }
  }

  resume(): void {
    clearInterval(this.timer)
    this.timer = window.setInterval(() => this.tick(performance.now()), FRAME_MS)
  }

  destroy(): void {
    this.pause()
  }

  /** Starts a jump for person i. */
  jump(i: number, now: number = performance.now()): void {
    if (now - (this.jumpStart[i] ?? -Infinity) > JUMP_MS) this.jumpStart[i] = now
  }

  /** Ends a jump of person i at once. */
  land(i: number): void {
    this.jumpStart[i] = -Infinity
  }

  private tick(now: number): void {
    this.moveHands(now)
    this.people.forEach((person, i) => {
      if (this.auto) {
        const move = MOVES[this.game]
        if (!move?.(this, person, i, now)) this.animate(person, i, now)
      } else if (CONTROLS[i]) { // Only players 1 and 2 have keys; more people stand still
        const c = CONTROLS[i]
        if (this.keys.has(c.left)) person.x -= MOVE_PER_FRAME
        if (this.keys.has(c.right)) person.x += MOVE_PER_FRAME
        person.x = Math.max(0.1, Math.min(0.9, person.x))
        person.squat = this.keys.has(c.squat) ? Math.min(1, person.squat + 0.2) : Math.max(0, person.squat - 0.2)
      }
      const t = (now - (this.jumpStart[i] ?? -Infinity)) / JUMP_MS
      person.lift = t >= 0 && t < 1 ? Math.sin(t * Math.PI) * JUMP_HEIGHT : 0
    })

    // Hands first: they set where the arms reach
    const hands = this.hands.map((hand, i) => this.handPoints(hand, i))
    const skeletons = this.people.map(skeleton)
    this.draw(skeletons, hands)

    // Cut the view out, like CameraVision does with the camera frame
    this.framing.step(now)
    const crop = this.framing.crop
    this.bodyCtx.globalCompositeOperation = 'copy'
    this.bodyCtx.drawImage(this.wideCanvas, (1 - crop.x - crop.w) * WIDTH, crop.y * HEIGHT, crop.w * WIDTH, crop.h * HEIGHT, 0, 0, WIDTH, HEIGHT)
    const glow = this.glowCtx
    const { width, height } = this.layers.glowCanvas
    glow.globalCompositeOperation = 'copy'
    glow.drawImage(this.layers.bodyCanvas, 0, 0, width, height)
    glow.globalCompositeOperation = 'source-in'
    glow.fillStyle = 'white'
    glow.fillRect(0, 0, width, height)
    this.layers.revision++

    for (const lm of [...skeletons, ...hands.map(h => h.points)]) {
      for (const p of lm) {
        p.x = (p.x - crop.x) / crop.w
        p.y = (p.y - crop.y) / crop.h
        // Depth has about the scale of x, as with the pose model on the view
        p.z /= crop.w
      }
    }
    const frame = this.frames.build(skeletons, now)
    this.ids.length = 0
    for (const lm of skeletons) this.ids.push(this.frames.idOf(lm))
    // Like the camera: no pose model, no people
    if (this.needs.people === 0) frame.people = []
    if (this.needs.hands > 0) frame.hands = this.handFrames.build(hands, now)
    if (this.needs.faces) {
      const expressions = this.needs.faces === 'expressions'
      frame.faces = frame.people.flatMap((person) => {
        const face = simFace(person)
        if (!face) return []
        if (expressions) face.blendshapes = simShapes(this.people[this.ids.indexOf(face.personId)]?.face)
        return face
      })
    }
    if (this.needs.objects) frame.objects = this.simObjects(frame, now)
    this.layers.frame = frame
    this.onFrame(frame)
  }

  /** The thing the game wants, held up by player 1 while O is held (`?sim=auto`: now and then). */
  private simObjects(frame: PoseFrame, now: number): SeenObject[] {
    const wanted = window.simWanted?.()
    const person = frame.people[0]
    const holding = this.auto ? now % AUTO_THING_MS >= AUTO_THING_MS / 2 : this.keys.has('o')
    if (!wanted || !person || !holding) return []
    const at = wanted.at ?? person.landmarks[LM.rightWrist]
    const width = THING_SIZE / ASPECT
    return [{ label: wanted.label, score: 0.8, box: { x: at.x - width / 2, y: at.y - THING_SIZE / 2, width, height: THING_SIZE } }]
  }

  /** Keys and `?sim=auto` move the hands; arms reach for them; mouths move toward `open`. */
  private moveHands(now: number): void {
    const second = this.hands[1]
    if (second && !this.auto) {
      if (this.keys.has('a')) second.x -= HAND_MOVE_PER_FRAME
      if (this.keys.has('d')) second.x += HAND_MOVE_PER_FRAME
      if (this.keys.has('w')) second.y -= HAND_MOVE_PER_FRAME
      if (this.keys.has('s')) second.y += HAND_MOVE_PER_FRAME
    }
    this.hands.forEach((hand, i) => {
      if (this.auto) {
        const t = now / 1000 + i * 2.3
        const home = (this.people[i >> 1]?.x ?? 0.5) + (i % 2 === 0 ? 0.17 : -0.17)
        hand.x = home + Math.sin(t * 0.8) * 0.12
        hand.y = 0.45 + Math.sin(t * 1.3) * 0.15
        hand.open = Math.sin(t * 4) > 0 ? 1 : 0
        hand.tilt = Math.sin(t * 0.9) * 0.35
        hand.gesture = AUTO_GESTURES[Math.floor(now / AUTO_GESTURE_MS + i) % AUTO_GESTURES.length]
      }
      const shown = this.shownOpen[i] ?? hand.open
      const step = (JAW_SPEED * FRAME_MS) / 1000
      this.shownOpen[i] = shown + Math.max(-step, Math.min(step, hand.open - shown))
    })
  }

  /** The 21 MediaPipe hand points of a simulated hand, in mirrored camera coordinates. */
  private handPoints(hand: SimHand, i: number): RawHand {
    const side = hand.side ?? (i % 2 === 0 ? 'Right' : 'Left') // i18n-ignore: a hand side
    const right = side === 'Right'
    const unit = PALM * (hand.size ?? 1)
    // Forward (where the fingers point) and up (from the thumb to the fingers), on screen
    let f = hand.palm ? { x: 0, y: -1 } : { x: right ? -1 : 1, y: 0 }
    let u = hand.palm ? { x: right ? 1 : -1, y: 0 } : { x: 0, y: -1 }
    const c = Math.cos(hand.tilt)
    const s = Math.sin(hand.tilt)
    f = { x: f.x * c - f.y * s, y: f.x * s + f.y * c }
    u = { x: u.x * c - u.y * s, y: u.x * s + u.y * c }
    // Points are built along forward (a) and up (b), in palm lengths from the wrist
    const at = (a: number, b: number): Landmark => ({
      x: hand.x + ((f.x * (a - 0.85) + u.x * b) * unit) / ASPECT,
      y: hand.y + (f.y * (a - 0.85) + u.y * b) * unit,
      z: 0,
      visibility: 1
    })
    const open = Math.max(0, Math.min(1, this.shownOpen[i] ?? hand.open)) * JAW
    const points: Landmark[] = new Array(HAND_POINT_COUNT)
    points[0] = at(0, 0)
    // Fingers: knuckles across the hand, then three bones each; they lift as the mouth opens
    const knuckles = hand.palm ? [-0.25, 0, 0.22, 0.42] : [0, 0.06, 0.12, 0.18]
    const lengths = [1, 1.05, 0.95, 0.8]
    const lift = open * 0.35
    const tips: { a: number; b: number }[] = []
    knuckles.forEach((b0, k) => {
      let a = 1
      let b = b0
      points[5 + k * 4] = at(a, b)
      for (const [j, bone] of [0.45, 0.28, 0.24].entries()) {
        a += Math.cos(lift) * bone * lengths[k]
        b += Math.sin(lift) * bone * lengths[k]
        points[6 + k * 4 + j] = at(a, b)
      }
      tips.push({ a, b })
    })
    // Thumb: from its base below the fingers to the finger tips when closed, swinging down to open
    const base = { a: 0.25, b: hand.palm ? -0.45 : -0.3 }
    const target = { a: (tips[0].a + tips[1].a) / 2 - Math.cos(lift) * 0.02, b: (tips[0].b + tips[1].b) / 2 - 0.04 }
    const reach = Math.hypot(target.a - base.a, target.b - base.b)
    const angle = Math.atan2(target.b - base.b, target.a - base.a) - lift - open * 0.65
    points[1] = at(base.a, base.b)
    let a = base.a
    let b = base.b
    for (const [j, part] of [0.38, 0.33, 0.29].entries()) {
      a += Math.cos(angle) * part * reach
      b += Math.sin(angle) * part * reach
      points[2 + j] = at(a, b)
    }
    // Arms reach for the hands
    const person = this.people[i >> 1]
    if (person) person[right ? 'rightHand' : 'leftHand'] = { x: points[0].x, y: points[0].y }
    return { points, handedness: side, score: 1, gesture: hand.gesture ?? 'None' } // i18n-ignore: a gesture name
  }

  drawWide(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
    ctx.save()
    ctx.translate(x + width, y)
    ctx.scale(-1, 1)
    ctx.drawImage(this.wideCanvas, 0, 0, width, height)
    ctx.restore()
  }

  /** Where person i stands when nobody moves them: the middle, or side by side. */
  home(i: number): number {
    return this.people.length === 1 ? 0.5 : 0.3 + 0.4 * i
  }

  /** `?sim=auto`: sway, wave, jump every few seconds and squat now and then. */
  animate(person: SimPerson, i: number, now: number): void {
    rest(person)
    const t = now / 1000 + i * 1.7
    const home = this.home(i)
    person.x = home + Math.sin(t * 0.9) * (this.people.length === 1 ? 0.3 : 0.12)
    person.leftArm = 1.6 + Math.sin(t * 2.1) * 1.3
    person.rightArm = 1.6 + Math.sin(t * 2.1 + 2) * 1.3
    person.squat = Math.max(0, Math.sin(t * 0.7) * 2 - 1.2)
    if (Math.floor(t / 2.6) !== Math.floor((t - FRAME_MS / 1000) / 2.6)) this.jump(i, now)
  }

  /** Draws the stick figures and hands into the whole picture, like a camera cut-out (not mirrored). */
  private draw(skeletons: Landmark[][], hands: RawHand[]): void {
    const ctx = this.wideCtx
    ctx.clearRect(0, 0, WIDTH, HEIGHT)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    skeletons.forEach((lm, i) => {
      // The id of the last frame: the stick figures keep their order, so it is the same person
      if (this.showOnly !== null && this.ids[i] !== this.showOnly) return
      const px = (p: Landmark) => (1 - p.x) * WIDTH
      const py = (p: Landmark) => p.y * HEIGHT
      ctx.fillStyle = ctx.strokeStyle = COLORS[i % COLORS.length]
      const unit = HEIGHT * (this.people[i]?.size ?? 1)

      // Torso
      ctx.beginPath()
      for (const index of [LM.leftShoulder, LM.rightShoulder, LM.rightHip, LM.leftHip]) {
        ctx.lineTo(px(lm[index]), py(lm[index]))
      }
      ctx.closePath()
      ctx.lineWidth = unit * 0.05
      ctx.fill()
      ctx.stroke()

      // Limbs
      ctx.lineWidth = unit * 0.045
      ctx.beginPath()
      for (const [a, b] of BONES) {
        ctx.moveTo(px(lm[a]), py(lm[a]))
        ctx.lineTo(px(lm[b]), py(lm[b]))
      }
      ctx.stroke()

      // Head and hands
      ctx.fillStyle = SKIN
      ctx.beginPath()
      ctx.arc(px(lm[LM.nose]), py(lm[LM.nose]), unit * 0.055, 0, Math.PI * 2)
      ctx.moveTo(px(lm[LM.leftWrist]), py(lm[LM.leftWrist]))
      ctx.arc(px(lm[LM.leftWrist]), py(lm[LM.leftWrist]), unit * 0.028, 0, Math.PI * 2)
      ctx.moveTo(px(lm[LM.rightWrist]), py(lm[LM.rightWrist]))
      ctx.arc(px(lm[LM.rightWrist]), py(lm[LM.rightWrist]), unit * 0.028, 0, Math.PI * 2)
      ctx.fill()
    })

    // Hands: a palm and five fingers, in skin color
    const px = (p: Landmark) => (1 - p.x) * WIDTH
    const py = (p: Landmark) => p.y * HEIGHT
    ctx.strokeStyle = ctx.fillStyle = SKIN
    for (const { points } of hands) {
      const palm = Math.hypot(px(points[0]) - px(points[9]), py(points[0]) - py(points[9]))
      ctx.lineWidth = palm * 0.28
      ctx.beginPath()
      for (const finger of [1, 5, 9, 13, 17]) {
        ctx.moveTo(px(points[0]), py(points[0]))
        for (let j = finger; j < finger + 4; j++) ctx.lineTo(px(points[j]), py(points[j]))
      }
      ctx.stroke()
      ctx.beginPath()
      for (const index of [0, 1, 5, 9, 13, 17]) ctx.lineTo(px(points[index]), py(points[index]))
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
  }
}

/** All 33 MediaPipe landmarks for a simulated person, in mirrored camera coordinates. */
function skeleton(person: SimPerson): Landmark[] {
  // Lengths are in frame heights; divide x offsets by the aspect ratio
  const lm: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, z: 0, visibility: 1 }))
  const set = (index: number, x: number, y: number) => { lm[index].x = x; lm[index].y = y }
  const cx = person.x
  const hipY = SHOULDER_Y + 0.25 + person.squat * 0.14 - person.lift
  const shoulderY = hipY - 0.25
  const noseY = shoulderY - 0.11

  set(LM.nose, cx, noseY)
  for (let i = 1; i <= 10; i++) {
    const side = i <= 3 || i === 7 || i === 9 ? -1 : 1
    const spread = i <= 6 ? 0.015 + (i % 3) * 0.005 : 0.035
    set(i, cx + (side * spread) / ASPECT, noseY + (i <= 6 ? -0.015 : i <= 8 ? -0.005 : 0.025))
  }

  for (const side of [-1, 1] as const) {
    const left = side === -1
    const shoulder = { x: cx + (side * HALF_SHOULDER) / ASPECT, y: shoulderY }
    set(left ? LM.leftShoulder : LM.rightShoulder, shoulder.x, shoulder.y)

    const angle = left ? person.leftArm : person.rightArm
    const pinned = left ? person.leftHand : person.rightHand
    let elbow = {
      x: shoulder.x + (side * Math.sin(angle) * UPPER_ARM) / ASPECT,
      y: shoulder.y + Math.cos(angle) * UPPER_ARM
    }
    let wrist = {
      x: elbow.x + (side * Math.sin(angle + 0.2) * FOREARM) / ASPECT,
      y: elbow.y + Math.cos(angle + 0.2) * FOREARM
    }
    if (pinned) {
      wrist = pinned
      elbow = { x: (shoulder.x + pinned.x) / 2 + (side * 0.03) / ASPECT, y: (shoulder.y + pinned.y) / 2 + 0.04 }
    }
    set(left ? LM.leftElbow : LM.rightElbow, elbow.x, elbow.y)
    set(left ? LM.leftWrist : LM.rightWrist, wrist.x, wrist.y)
    // Pinky, index, thumb: just past the wrist
    for (const index of left ? [17, 19, 21] : [18, 20, 22]) {
      set(index, wrist.x + (wrist.x - elbow.x) * 0.25, wrist.y + (wrist.y - elbow.y) * 0.25)
    }

    const hip = { x: cx + (side * 0.06) / ASPECT, y: hipY }
    const kneeOut = 0.03 + person.squat * 0.07
    const knee = { x: hip.x + (side * kneeOut) / ASPECT, y: hip.y + THIGH - person.squat * 0.08 }
    const ankle = { x: hip.x + (side * 0.025) / ASPECT, y: 0.95 - person.lift }
    set(left ? LM.leftHip : LM.rightHip, hip.x, hip.y)
    set(left ? LM.leftKnee : LM.rightKnee, knee.x, knee.y)
    set(left ? LM.leftAnkle : LM.rightAnkle, ankle.x, ankle.y)
    set(left ? 29 : 30, ankle.x, ankle.y + 0.015)
    set(left ? LM.leftFootIndex : LM.rightFootIndex, ankle.x + (side * 0.03) / ASPECT, ankle.y + 0.02)
  }
  // Running on the spot: a lifted knee comes up and forward, its foot off the floor
  for (const side of [-1, 1] as const) {
    const lift = (side === -1 ? person.leftKnee : person.rightKnee) ?? 0
    if (lift <= 0) continue
    const [hip, knee, ankle, heel, toe] = side === -1
      ? [LM.leftHip, LM.leftKnee, LM.leftAnkle, 29, LM.leftFootIndex]
      : [LM.rightHip, LM.rightKnee, LM.rightAnkle, 30, LM.rightFootIndex]
    set(knee, lm[knee].x, lm[hip].y + (THIGH - person.squat * 0.08) * (1 - 0.7 * lift))
    for (const index of [ankle, heel, toe]) lm[index].y -= 0.1 * lift
  }

  // A pose: each part takes its angle (0 points down, PI / 2 to the right of the screen)
  const pose = person.pose
  if (pose) {
    POSE_PARTS.forEach(([from, to, length, below], k) => {
      if (Number.isNaN(pose[k])) return
      const x = lm[from].x + (Math.sin(pose[k]) * length) / ASPECT
      const y = lm[from].y + Math.cos(pose[k]) * length
      const dx = x - lm[to].x
      const dy = y - lm[to].y
      set(to, x, y)
      for (const index of below) set(index, lm[index].x + dx, lm[index].y + dy)
    })
  }

  // A punch: the wrist (and half as much the elbow) comes toward the camera
  for (const side of [-1, 1] as const) {
    const push = (side === -1 ? person.leftPush : person.rightPush) ?? 0
    if (push === 0) continue
    const z = -push * PUSH_Z
    for (const index of side === -1 ? [LM.leftWrist, 17, 19, 21] : [LM.rightWrist, 18, 20, 22]) lm[index].z = z
    lm[side === -1 ? LM.leftElbow : LM.rightElbow].z = z / 2
  }

  // Farther away: smaller around the point between the feet
  if (person.size !== 1) {
    for (const p of lm) {
      p.x = cx + (p.x - cx) * person.size
      p.y = 0.95 - (0.95 - p.y) * person.size
    }
  }
  return lm
}

/** Both hands this close to the nose (in shoulder widths) hide the face of a stick figure. */
const HIDE_REACH = 0.6

/**
 * The face of a stick figure, like the face model gives it (pose/faces): a box around the
 * nose and the 6 face points. None when both wrists are at the face, or the nose is out of view.
 */
function simFace(person: TrackedPerson): TrackedFace | null {
  const lm = person.landmarks
  const nose = lm[LM.nose]
  if (person.id === undefined || nose.x < 0 || nose.x > 1 || nose.y < 0 || nose.y > 1) return null
  const shoulders = Math.hypot((lm[LM.leftShoulder].x - lm[LM.rightShoulder].x) * ASPECT, lm[LM.leftShoulder].y - lm[LM.rightShoulder].y)
  const atFace = (wrist: Landmark) => Math.hypot((wrist.x - nose.x) * ASPECT, wrist.y - nose.y) < shoulders * HIDE_REACH
  if (atFace(lm[LM.leftWrist]) && atFace(lm[LM.rightWrist])) return null
  const size = shoulders * 0.5
  return {
    personId: person.id,
    box: { x: nose.x - size / 2 / ASPECT, y: nose.y - size * 0.6, width: size / ASPECT, height: size * 1.1 },
    score: 0.9,
    points: [LM.rightEye, LM.leftEye, LM.nose, LM.nose, LM.rightEar, LM.leftEar].map((k) => ({ x: lm[k].x, y: lm[k].y }))
  }
}

/** The blendshape scores of a stick figure's face: `face`, and a calm score for the rest. */
function simShapes(face: Partial<Record<Blendshape, number>> | undefined): Record<string, number> {
  const scores: Record<string, number> = {}
  for (const shape of Object.values(SIM_FACES)) {
    for (const name of Object.keys(shape)) scores[name] = CALM_SCORE
  }
  return Object.assign(scores, face)
}

/** Puts both hands of a stick figure on its face (Peekaboo), or lets them go. */
function coverFace(person: SimPerson, cover: boolean): void {
  if (!cover) {
    person.leftHand = person.rightHand = null
    return
  }
  person.leftHand = bodyPoint(person, -0.12, -0.45)
  person.rightHand = bodyPoint(person, 0.12, -0.45)
}

/** Back to just standing: no pinned hands, lifted knees, punches or pose. */
function rest(person: SimPerson): void {
  person.leftHand = person.rightHand = null
  person.leftKnee = person.rightKnee = 0
  person.leftPush = person.rightPush = 0
  person.pose = null
}

/**
 * A point by the body, in mirrored camera coordinates, for a person of size 1 who does not jump
 * or squat: `x` shoulder widths right of the body middle on screen, `y` below the shoulders.
 */
function bodyPoint(person: SimPerson, x: number, y: number): { x: number; y: number } {
  return { x: person.x + (x * 2 * HALF_SHOULDER) / ASPECT, y: SHOULDER_Y + y * 2 * HALF_SHOULDER }
}

/** The point `k` (0-1, clamped) of the way from a to b. */
function between(a: { x: number; y: number }, b: { x: number; y: number }, k: number): { x: number; y: number } {
  const t = Math.max(0, Math.min(1, k))
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

/**
 * The main move of one game with `?sim=auto`, for person i: it sets the person for this frame.
 * False: the game is not ready for it, and the person moves as usual this frame.
 */
type Move = (sim: SimVision, person: SimPerson, i: number, now: number) => boolean

/** Stands at home with the arms down, for a move that sets only what it needs. */
function stand(sim: SimVision, person: SimPerson, i: number): void {
  rest(person)
  person.x = sim.home(i)
  person.squat = 0
  person.leftArm = person.rightArm = 0.25
}

/** Bow Hero (archery/BowInput): one draw and shot each BOW_MS. */
const BOW_MS = 3200

/**
 * Bow Hero: the left arm holds the bow out to the side; the right hand comes to the bow to nock
 * an arrow, pulls back to the anchor by the cheek, holds still, and drops to let go.
 */
const bow: Move = (sim, person, i, now) => {
  stand(sim, person, i)
  const t = now % BOW_MS
  const down = bodyPoint(person, 0.35, 0.9)
  const nock = bodyPoint(person, -1.45, -0.15)
  // By the cheek on the pull side: 0.4 shoulder widths in from the right shoulder, a little up
  const anchor = bodyPoint(person, 0.1, -0.2)
  const dropped = bodyPoint(person, 0.1, 0.55)
  person.leftHand = bodyPoint(person, -1.85, -0.15)
  person.rightHand = t < 500 ? down
    : t < 900 ? between(down, nock, (t - 500) / 400)
      : t < 1600 ? between(nock, anchor, (t - 900) / 700)
        : t < 2200 ? anchor
          : t < 2300 ? between(anchor, dropped, (t - 2200) / 100)
            : between(dropped, down, (t - 2300) / 900)
  return true
}

/** Robot Boxing (boxing/PunchInput): one punch each PUNCH_MS, left and right hand in turn. */
const PUNCH_MS = 500
/** Where the punches go, in body points: the robot's face and body, on the left and the right. */
const PUNCH_TARGETS: readonly (readonly [number, number])[] = [[-0.13, -0.25], [0.13, -0.25], [-0.13, 0.55], [0.13, 0.55]]

/**
 * Robot Boxing: the guard by the chest, then punches at the robot's face and body in turn: the
 * glove goes out and toward the camera, as a real punch at the screen does.
 */
const punch: Move = (sim, person, i, now) => {
  stand(sim, person, i)
  const guard = [bodyPoint(person, -0.35, 0.05), bodyPoint(person, 0.35, 0.05)]
  person.leftHand = guard[0]
  person.rightHand = guard[1]
  const n = Math.floor(now / PUNCH_MS)
  const t = now % PUNCH_MS
  const [x, y] = PUNCH_TARGETS[n % PUNCH_TARGETS.length]
  const side = x < 0 ? 0 : 1
  const target = bodyPoint(person, x, y)
  const push = t < 110 ? t / 110 : t < 260 ? 1 : Math.max(0, 1 - (t - 260) / 200)
  const hand = t < 110 ? between(guard[side], target, t / 110) : between(guard[side], target, push)
  if (side === 0) {
    person.leftHand = hand
    person.leftPush = push
  } else {
    person.rightHand = hand
    person.rightPush = push
  }
  return true
}

/** The copied pose of each person, reused every frame. */
const COPIES = Array.from({ length: 4 }, () => new Float32Array(PART_COUNT))

/**
 * Copy the Coach and Copy Cat (mirror): while it is this person's turn to copy, take the frozen
 * pose of the coach or the leader. The rest of the time move as usual, also as the leader.
 */
const copyPose: Move = (sim, person, i, now) => {
  const game = window.mirror
  if (!game || game.phase !== 'copy' || game.copier !== i || !COPIES[i]) return false
  sim.animate(person, i, now)
  person.x = sim.home(i)
  person.squat = 0
  const { angle, ok } = game.frozenAngles
  const copy = COPIES[i]
  for (let k = 0; k < PART_COUNT; k++) copy[k] = ok[k] ? angle[k] : NaN
  person.pose = copy
  return true
}

/** Sports Day: steps a second while running on the spot (the most that counts is 4.4). */
const RUN_STEPS = 3.6

/**
 * Sports Day: stand still until the start, then run on the spot, knees up; in the last meters
 * before the line jump (long jump) or swing the right hand up over the head (javelin).
 */
const athlete: Move = (sim, person, i, now) => {
  const game = window.sportsday
  if (!game) return false
  stand(sim, person, i)
  if (game.phase !== 'run') return true
  const step = Math.sin((now / 1000) * RUN_STEPS * Math.PI)
  person.leftKnee = Math.max(0, step)
  person.rightKnee = Math.max(0, -step)
  const event = game.current
  const zone = event.runway - event.zone
  if (event.id === 'longjump') {
    if (game.distance >= zone + 1.2) sim.jump(i, now)
  } else if (game.distance >= zone + 1) {
    person.rightHand = bodyPoint(person, 0.6, -1.4)
  }
  return true
}

/** Bowling (bowling/swing): one swing each BOWL_MS while it is this person's turn to bowl. */
const BOWL_MS = 3000
/** Swing angle at the back and at the front of the swing, in push units (about 50°). */
const BOWL_SWING = 0.8

/**
 * Bowling: on this person's turn, the right arm hangs still, swings back (away from the camera
 * and a little up) and then forward through the bottom: an underarm roll.
 */
const bowl: Move = (sim, person, i, now) => {
  const game = window.bowling
  if (!game || game.phase !== 'aim' || game.active !== i) return false
  stand(sim, person, i)
  const t = now % BOWL_MS
  const swing = t < 1400 ? 0
    : t < 1800 ? -BOWL_SWING * ((t - 1400) / 400)
      : t < 2300 ? BOWL_SWING * (-1 + (2 * (t - 1800)) / 500)
        : BOWL_SWING * Math.max(0, 1 - (t - 2300) / 500)
  person.rightPush = swing
  person.rightArm = 0.25 + Math.abs(swing) * 0.6
  return true
}

/** Freeze Dance: dance as usual, and hold still from the moment the music stops. */
const freeze: Move = (sim, _person, i) => {
  if (window.freeze?.phase !== 'freeze') return false
  sim.land(i)
  return true
}

/** Peekaboo: one hide and peek each PEEK_MS; the second player hides in the other half. */
const PEEK_MS = 5000

/** Peekaboo: stand still, cover the face with both hands for 2 s, then open them. */
const peek: Move = (sim, person, i, now) => {
  stand(sim, person, i)
  coverFace(person, (now + i * (PEEK_MS / 2)) % PEEK_MS < 2000)
  return true
}

/**
 * Funny Faces: stand still, and make the face asked, a moment after the ask (player 2 a little
 * later than player 1); a calm face otherwise.
 */
const funnyFace: Move = (sim, person, i, now) => {
  stand(sim, person, i)
  const game = window.funnyfaces
  person.face = game?.phase === 'ask' && now - game.phaseAt > 1200 + i * 500 ? SIM_FACES[game.move] : undefined
  return true
}

/** Space Flap: Puff: one puff of 400 ms each PUFF_MS, and the usual sway steers. */
const PUFF_MS = 1100
const puffFlap: Move = (_sim, person, _i, now) => {
  person.face = now % PUFF_MS < 400 ? SIM_FACES.puff : undefined
  return false
}

/** Toy Hero: holds the right hand up high and still, as if it holds a toy. */
function holdToyUp(sim: SimVision, person: SimPerson, i: number): boolean {
  stand(sim, person, i)
  person.rightArm = Math.PI * 0.95
  return true
}

/** Games whose main move the usual `?sim=auto` moves do not do, by their id (data-mode). */
const MOVES: Readonly<Record<string, Move>> = {
  toyhero: holdToyUp,
  peekaboo: peek,
  funnyfaces: funnyFace,
  'spaceflap-puff': puffFlap,
  archery: bow,
  boxing: punch,
  bowling: bowl,
  'bowling-solo': bowl,
  freeze,
  mirror: copyPose,
  'mirror-solo': copyPose,
  sportsday: athlete
}

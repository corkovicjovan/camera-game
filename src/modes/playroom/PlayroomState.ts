import { playClock } from '../../game/playClock'
import { aimBodyPoints, newBodyPoints, POINT_PARTS, type BodyPart } from '../../game/bodyPoints'
import { easeHitPoints, newHitPoint, type HitPoint } from '../../game/hitPoints'
import { LM, MIN_VISIBILITY, type TrackedPerson } from '../../pose/PoseDetector'
import { coverRect, type BodyLayers, type Rect } from '../../renderer/body'
import { PARTY_PEOPLE } from '../../vision/party'
import { BodyMask } from './BodyMask'
import { MAX_PEOPLE } from './meta'

export { MAX_PEOPLE }
/** A scene plays this long, then the next one comes. */
export const SCENE_MS = 60_000
/** Both hands up over the head this long changes the scene. */
const WAVE_MS = 900
/** No wave change this soon after a scene starts. */
const WAVE_COOLDOWN_MS = 5000
const LOST_MS = 600
/** Where the head point sits: on the nose, bigger than a hand. */
const HEAD = { lift: 0, size: 1.4 }

/** A body point any scene can use: the BodyPoints parts, plus the shoulders. */
export type Part = BodyPart | 'shoulder'
/** The part of each point of a player: BodyPoints, then the left and right shoulder. */
export const PARTS: readonly Part[] = [...POINT_PARTS, 'shoulder', 'shoulder']

export interface Player {
  points: HitPoint[]
  seenAt: number
  /** Since when both hands are up over the head, NaN when they are not. */
  handsUpSince: number
}

/** What the scenes see of the room: the screen size, the players' points and the silhouette. */
export interface World {
  width: number
  height: number
  /** min(width, height): the size unit of the scenes. */
  unit: number
  /** Every point of every player in view, and the part of each. */
  points: HitPoint[]
  parts: Part[]
  mask: BodyMask
}

/** The players and their body points, the silhouette, and which scene plays. */
export class PlayroomState {
  /** A place for each kid, also the 6 of Party mode (vision/party); the frame says how many play. */
  readonly players: Player[] = Array.from({ length: PARTY_PEOPLE }, () => ({
    points: [...newBodyPoints(), newHitPoint(), newHitPoint()], seenAt: -Infinity, handsUpSince: NaN
  }))
  readonly world: World = { width: 0, height: 0, unit: 1, points: [], parts: [], mask: new BodyMask() }
  /** The scene playing (index), and the ms of play time it started. */
  scene = 0
  sceneAt = 0
  /** Play time in ms. */
  clock = 0
  /** Hand radius, px: grows with the bodies on screen. */
  radius = 24
  /** Party mode: more places than MAX_PEOPLE, so the renderer marks each kid with a color and a shape. */
  party = false
  private lastTick = playClock.now()

  resize(width: number, height: number): void {
    this.world.width = width
    this.world.height = height
    this.world.unit = Math.max(1, Math.min(width, height))
    for (const p of this.players) for (const pt of p.points) pt.visible = false
  }

  reset(): void {
    this.scene = 0
    this.sceneAt = 0
    this.clock = 0
    for (const p of this.players) p.handsUpSince = NaN
  }

  isPresent(i: number, now: number): boolean {
    return now - this.players[i].seenAt < LOST_MS
  }

  /** The camera frame on screen. */
  rect(aspect: number): Rect {
    return coverRect(this.world.width, this.world.height, aspect)
  }

  setPlayers(players: readonly (TrackedPerson | null)[], layers: BodyLayers, aspect: number, now: number): void {
    const rect = this.rect(aspect)
    this.world.mask.read(layers, rect)
    this.party = players.length > MAX_PEOPLE
    for (let i = 0; i < Math.min(players.length, this.players.length); i++) {
      const person = players[i]
      if (!person) continue
      const lm = person.landmarks
      const player = this.players[i]
      const torso = Math.hypot(
        (lm[LM.leftHip].x + lm[LM.rightHip].x - lm[LM.leftShoulder].x - lm[LM.rightShoulder].x) / 2 * rect.width,
        (lm[LM.leftHip].y + lm[LM.rightHip].y - lm[LM.leftShoulder].y - lm[LM.rightShoulder].y) / 2 * rect.height)
      this.radius = Math.max(18, torso * 0.16)
      if (aimBodyPoints(player.points, person, rect, this.radius, HEAD)) player.seenAt = now
      for (const [k, id] of [[9, LM.leftShoulder], [10, LM.rightShoulder]] as const) {
        const pt = player.points[k]
        pt.radius = this.radius
        pt.targetX = rect.x + lm[id].x * rect.width
        pt.targetY = rect.y + lm[id].y * rect.height
        pt.targetVisible = lm[id].visibility > MIN_VISIBILITY
        pt.stops = player.points[0].stops
      }
      // Both wrists over the nose: a wave for a new scene
      const up = lm[LM.leftWrist].y < lm[LM.nose].y && lm[LM.rightWrist].y < lm[LM.nose].y &&
        lm[LM.leftWrist].visibility > MIN_VISIBILITY && lm[LM.rightWrist].visibility > MIN_VISIBILITY
      if (!up) player.handsUpSince = NaN
      else if (Number.isNaN(player.handsUpSince)) player.handsUpSince = now
    }
  }

  /** Eases the points toward the camera and lists the visible ones for the scenes; every display frame. */
  trackPoints(now: number): void {
    const dt = Math.min(now - this.lastTick, 50)
    this.lastTick = now
    const { points, parts } = this.world
    points.length = 0
    parts.length = 0
    for (let i = 0; i < this.players.length; i++) {
      const player = this.players[i]
      easeHitPoints(player.points, dt, this.isPresent(i, now))
      for (let k = 0; k < player.points.length; k++) {
        if (!player.points[k].visible) continue
        points.push(player.points[k])
        parts.push(PARTS[k])
      }
    }
  }

  /** Moves the play clock on. Returns true when the scene changes, by time or by a wave. */
  update(deltaTime: number, now: number, sceneCount: number): boolean {
    this.clock += deltaTime
    let next = this.clock - this.sceneAt >= SCENE_MS
    if (!next && this.clock - this.sceneAt >= WAVE_COOLDOWN_MS) {
      next = this.players.some((p, i) => this.isPresent(i, now) && now - p.handsUpSince >= WAVE_MS)
    }
    if (!next) return false
    this.scene = (this.scene + 1) % sceneCount
    this.sceneAt = this.clock
    for (const p of this.players) p.handsUpSince = NaN
    return true
  }
}

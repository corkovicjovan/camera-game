import type { AudioManager } from '../audio/AudioManager'
import type { PoseFrame } from '../pose/PoseDetector'
import type { BodyLayers } from '../renderer/body'
import type { Viewport } from '../renderer/canvas'
import type { SpriteName } from '../renderer/sprites'

/**
 * One game on the menu. Each game lives in its own folder, src/modes/<id>/, and its
 * index.ts exports `mode: ModeDefinition`. The menu finds every such folder by itself.
 */
export interface ModeDefinition {
  id: string            // also the key for the saved best score
  title: string
  description: string   // one short sentence on the menu card: how to play
  art: SpriteName       // picture on the menu card
  card: { color: string; deep: string; ink?: string } // card fill, its 3D edge, text color (default white)
  players: 1 | 2        // the round starts only when the camera sees this many people
  order: number         // menu position, low first
  findHint?: string     // shown while waiting for the players; there is a default per player count
  create(context: ModeContext): ModeInstance
}

/** What the shell gives a game. */
export interface ModeContext {
  readonly ctx: CanvasRenderingContext2D
  readonly audio: AudioManager
  /** The players cut out of the camera frame, see renderer/body. */
  readonly body: BodyLayers
  /** Camera frame width / height, for coverRect. */
  cameraAspect(): number
  /** Best saved score of this game. */
  best(): number
}

/**
 * One running game. The shell owns the menu, the camera, "step back" hints, the 3-2-1
 * countdown, music, the back button and the game-over panel.
 */
export interface ModeInstance {
  resize(view: Viewport): void
  /** Starts a new round: clear the score and the world. */
  reset(): void
  /** Every pose frame that has at least `players` people, sorted left to right on screen. */
  onPose(frame: PoseFrame, now: number): void
  /** Game time, only while the round runs (after the countdown). Return a result to end the round. */
  update(deltaTime: number, now: number): RoundResult | null
  /** Every display frame, also before the round and behind the game-over panel. */
  render(now: number, debug: boolean): void
  /** Score to save when the player leaves for the menu during a round, for games without an end. */
  quitScore?(): number
}

export interface RoundResult {
  score: number
  detail: string           // small line under the score, e.g. "Level 3"
  rating: 0 | 1 | 2 | 3    // stars on the game-over panel
  headline?: string        // default "Game over"
  headlineColor?: string   // outline color of the headline, e.g. the winner's color; default dark ink
  cheer?: string           // default "New high score!" or "Great try!"
  record?: boolean         // false: do not save as best score, e.g. for 2-player rounds
}

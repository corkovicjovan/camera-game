import type { AudioManager } from '../audio/AudioManager'
import type { Level } from '../game/level'
import type { Voice } from '../audio/Voice'
import type { BodyProfile, CalStep } from '../pose/calibration'
import type { PoseFrame, TrackedPerson } from '../pose/PoseDetector'
import type { BodyLayers } from '../renderer/body'
import type { Viewport } from '../renderer/canvas'
import type { SpriteName } from '../renderer/sprites'
import type { ViewPoint } from '../pose/objects'
import type { ToyShot } from '../vision/VisionSource'

/**
 * One game on the menu. Each game lives in its own folder, src/modes/<id>/. Its meta.ts
 * exports `meta: ModeInfo` (the menu card and what the shell needs before the game runs), and
 * its index.ts exports `mode: ModeDefinition` (the game code). The menu finds every such
 * folder by itself. The menu loads only the meta.ts files; the code of a game loads, in a
 * file of its own, when the game starts.
 */
export interface ModeInfo {
  id: string            // the folder name; also the key for the saved best score
  title: string
  description: string   // one short sentence on the menu card: how to play
  art: SpriteName       // picture on the menu card
  card: { color: string; deep: string; ink?: string } // card fill, its 3D edge, text color (default white)
  players: 1 | 2        // the round starts only when the camera sees this many players
  /** Youngest age the game suits, for the menu badge ("5+") and the menu filter. */
  age: GameAge
  /**
   * How many can play, for the menu badge and the menu filter: 1 alone, 2 together only,
   * '1-2' alone or with friends (`maxPeople` or `hands` let more people join).
   */
  playerCount: PlayerCount
  /** How much body and room the game asks for, for the menu badge. */
  body: BodyNeed
  /**
   * The game judges the legs or the feet (a squat, a leg pose), so the shell marks a foot that is
   * out of the screen (game/edgeHints). Only for games without `customView`: the others get no marks.
   */
  feet?: boolean
  /**
   * Play from a chair ("I play sitting down" in Settings, see game/seated). 'chair': the game
   * needs the upper body only and plays the same from a chair. 'adapted': the game is made for
   * standing, so the menu shows a "needs standing" badge, and with the switch on the game
   * swaps the moves of the legs for moves of the upper body (`ModeContext.seated`).
   */
  seated: SeatFit
  /** The score is a race time in seconds: the lowest is the best, and it shows as "38.4 s". */
  scoreIsTime?: boolean
  /** Look for up to this many people, for games that friends can join; default `players`. */
  maxPeople?: number
  /**
   * The arms reach far out to the sides (a bow, swipes, flaps, poses). A phone held upright
   * shows only about 60 % of the view width, so the shell asks to turn the phone sideways, as
   * it does for games with more than one person (game/rotate).
   */
  wideArms?: boolean
  /**
   * The game draws the view in a place and size of its own (a small window, a lane, a frame
   * that follows the body), not over the whole screen with a cover fit (`coverRect`). Then the
   * screen cuts nothing off the view: auto fit and the edge hints use the whole view, the shell
   * draws no edge markers (game/edgeHints).
   */
  customView?: boolean
  order: number         // menu position, low first
  findHint?: string     // shown while waiting for the players; there is a default per player count
  /**
   * Track up to this many hands (21 points each, see HAND in pose/HandDetector); pose
   * frames then have `hands`. Only such games load and run the hand model.
   */
  hands?: number
  /**
   * 'hands': the round starts as soon as the camera sees a hand, the body need not be in
   * view, and the pose model does not run (body.bodyCanvas then holds the hands, cut out of
   * the camera view with shapes drawn from the hand points).
   * Default 'body': the round starts when the camera sees `players` people.
   */
  needs?: 'body' | 'hands'
  /**
   * Look for the face of each person in view; pose frames then have `faces`. true: where the
   * face is (pose/FaceDetector). 'expressions': also the expression, as blendshape scores
   * (pose/FaceLandmarker, pose/expressions). Only such games load and run a face model. The
   * faces stay in memory (PRIVACY.md).
   */
  faces?: boolean | 'expressions'
  /**
   * Look for everyday things that the kid holds up (a cup, a banana; OBJECT_LABELS in
   * pose/objects); pose frames then have `objects` a few times a second (objectInterval in
   * vision/visionPath). Only such games load and run the object model (pose/ObjectDetector).
   * The boxes stay in memory (PRIVACY.md).
   */
  objects?: boolean
  /**
   * Toy Hero: load the toy model (segmentation/ToySegmenter) with the game, for
   * `ModeContext.cutToy`. Only such games download it.
   */
  toy?: boolean
  /**
   * A game of two teams, Blue and Pink: with "Team shirts" on (Settings, Camera look) the
   * clothes of each kid get their player color (segmentation/clothes), so the kids see their
   * team at a glance. Only then does the clothes model load.
   */
  teamShirts?: boolean
  /**
   * Calibration steps this game reads (see pose/calibration). The shell runs them before the
   * first round, once per player and session, and hands the result to `calibrated`.
   */
  calibration?: readonly CalStep[]
  /**
   * Every sprite (src/assets/sprites) the game code draws. They are decoded when the game
   * starts, before its first frame. A sprite missing here shows an error in development and
   * appears a moment late in the game.
   */
  sprites: readonly SpriteName[]
}

/** The ages of the menu badges: 3+, 5+ and 7+. */
export type GameAge = 3 | 5 | 7

export type PlayerCount = 1 | 2 | '1-2'

/**
 * 'hands': hands only, the player can sit close. 'arms': standing, arms and upper body.
 * 'body': the whole body, with steps to the side. 'jump': the whole body with running or
 * jumping on the spot, the most room.
 */
export type BodyNeed = 'hands' | 'arms' | 'body' | 'jump'

/** How a game plays from a chair: see `ModeInfo.seated`. */
export type SeatFit = 'chair' | 'adapted'

/** The code of one game: src/modes/<id>/index.ts exports it as `mode`. */
export interface ModeDefinition {
  create(context: ModeContext): ModeInstance
}

/** What the shell gives a game. */
export interface ModeContext {
  readonly ctx: CanvasRenderingContext2D
  readonly audio: AudioManager
  /** Speaks short hints; the shell already says the countdown, "Go!" and the game-over line. */
  readonly voice: Voice
  /** The players cut out of the camera frame, see renderer/body. */
  readonly body: BodyLayers
  /** Camera frame width / height, for coverRect. */
  cameraAspect(): number
  /**
   * Difficulty from Settings: 0 Easy, 1 Normal (the default), 2 Hard. It changes only
   * outside a game; read it in `reset()` and keep its numbers for the round.
   * Each game maps it to its own numbers in `src/modes/<id>/levels.ts`.
   */
  readonly level: Level
  /**
   * "I play sitting down" from Settings. It changes only outside a game; read it in
   * `reset()`. On, a game with `seated: 'adapted'` reads the upper body only: no steps, no
   * jumps and no squats (see the table in game/seated).
   */
  readonly seated: boolean
  /** Best saved score of this game at the current level. */
  best(): number
  /**
   * Toy Hero (`ModeInfo.toy`): a picture of the view now, and the mask of the thing at
   * `point` (mirrored view coordinates, like the pose points), or null when the model finds
   * nothing there. 0.2 to 0.6 s; keep the result in memory only (PRIVACY.md).
   */
  cutToy(point: ViewPoint): Promise<ToyShot | null>
}

/** A pose frame for a game. `people` is everyone in view, sorted left to right on screen. */
export interface GameFrame extends PoseFrame {
  /**
   * The players by number (0 Blue, 1 Pink, ...; length `maxPeople ?? players`), see
   * pose/players: the same kid all game, also when kids cross or swap places, and nobody
   * who walks in later. null while that player is out of view. Valid during the call only.
   */
  readonly players: readonly (TrackedPerson | null)[]
}

/**
 * One running game. The shell owns the menu, the camera, "step back" hints, the 3-2-1
 * countdown, music, the back button and the game-over panel.
 */
export interface ModeInstance {
  resize(view: Viewport): void
  /** Starts a new round: clear the score and the world. */
  reset(): void
  /**
   * Every pose frame while at least `players` players are in view, or, with `activePlayers`,
   * while those players are. Games with `needs: 'hands'` get every frame once the round starts,
   * also without hands.
   */
  onPose(frame: GameFrame, now: number): void
  /** Game time, only while the round runs (after the countdown). Return a result to end the round. */
  update(deltaTime: number, now: number): RoundResult | null
  /** Every display frame, also before the round and behind the game-over panel. */
  render(now: number, debug: boolean): void
  /** Score to save when the player leaves for the menu during a round, for games without an end. */
  quitScore?(): number
  /**
   * Body sizes per player number (as in `GameFrame.players`), after the calibration; null for
   * a player who skipped it. Called before the first countdown of a game started from the menu.
   */
  calibrated?(bodies: readonly (BodyProfile | null)[]): void
  /**
   * Turn-based games: the player numbers that must be in view now, for example only the
   * player whose turn it is. The others may leave without stopping the round; the shell asks a
   * missing active player to come back. Default: all players.
   */
  activePlayers?(): readonly number[]
  /**
   * True in a moment when a hint of the shell would spoil the game: a freeze, a move that Simon
   * calls, a pose to hold or to copy. The shell then shows and says no edge hint. Default:
   * never.
   */
  quiet?(): boolean
  /**
   * The round stood still (a pause, nobody in view) and goes on with the next pose: forget where
   * the hands and the body were, so that no move is measured across the stop. The points of
   * game/hitPoints do it by themselves.
   */
  forgetMoves?(): void
  /** The game slows down and waits by itself when it sees nobody, so the shell does not stop it. */
  readonly waits?: boolean
  /**
   * A game of two side by side: while one kid is away, the other one plays on without clock and
   * score. The shell passes the poses of the kid who is there, and calls only the missing one.
   */
  readonly playsOn?: boolean
}

/**
 * The game-over panel. The voice says `headline.say` and `cheer.say` in English (each text
 * needs a recording, see scripts/voice); the screen shows `text` from the game's text table.
 */
export interface RoundResult {
  score: number
  detail: string           // small line under the score, from the text table, e.g. "Level 3"
  rating: 0 | 1 | 2 | 3    // stars on the game-over panel
  headline?: { say: string; text: string } // default "Game over"
  headlineColor?: string   // outline color of the headline, e.g. the winner's color; default dark ink
  cheer?: { say: string; text: string }    // default "New high score!" or "Great try!"
  record?: boolean         // false: do not save as best score, e.g. a race nobody finished
  strikes?: number         // bowling: strikes in the round, for the daily challenge
  /**
   * Toy Hero: the cut-out toy. The shell shows it on a panel of its own, "Keep it" or
   * "Try again", in place of the score and the stars, and saves nothing.
   */
  toy?: HTMLCanvasElement
}

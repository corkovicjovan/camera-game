import type { PoseFrame } from '../pose/PoseDetector'
import type { BodyLayers } from '../renderer/body'
import type { ShirtPaint } from '../segmentation/clothes'
import type { ToyMask } from '../segmentation/ToySegmenter'
import type { ViewPoint } from '../pose/objects'
import type { Framing } from './Framing'

/** What the running game needs the camera to find. */
export interface VisionNeeds {
  /** Look for up to this many people with the pose model. 0: the pose model does not run. */
  people: number
  /** Look for up to this many hands. 0: the hand model does not load or run. */
  hands: number
  /**
   * Look for the face of each person: true where the face is (pose/FaceDetector),
   * 'expressions' also its expression (pose/FaceLandmarker). False: no face model loads or runs.
   */
  faces: boolean | 'expressions'
  /** Look for everyday things that a kid holds up (pose/ObjectDetector). False: the object model does not load or run. */
  objects: boolean
  /** Toy Hero: load the toy model (segmentation/ToySegmenter) with the game, for `cutOut`. */
  toy?: boolean
  /**
   * "Paint my shirt" and "Team shirts" (Settings): paint the clothes of the players in Camera
   * mode (segmentation/clothes). Unset or null: the clothes model does not load or run.
   */
  clothes?: ShirtPaint | null
}

/** One toy cut (VisionSource.cutOut): the picture of the view (not mirrored) and the mask of the toy in it. */
export interface ToyShot {
  picture: HTMLCanvasElement
  mask: ToyMask
}

/**
 * Where the game gets players from: the real camera, or the simulator (`?sim` in the URL)
 * for development without a camera.
 */
export interface VisionSource {
  /**
   * The players cut out of the view (the part of the camera frame the room setup picked).
   * Without the pose model (hands-only games) this is the whole view, not cut out.
   */
  readonly layers: BodyLayers
  /** View width / height; the view has the shape of the camera frame at any zoom. */
  readonly aspect: number
  /** Room setup: zoom and pan of the view, auto fit, and the lock during a round. */
  readonly framing: Framing
  /**
   * Tracker id (TrackedPerson.id) of the one person that the layers show, or null for
   * everyone in view. 1-player games set it during a round, so a bystander is not drawn;
   * an id nobody has (-1) shows nobody. `open` sets it back to null.
   */
  showOnly: number | null
  /** Draws the camera's widest picture, mirrored, into this rectangle (setup screen). */
  drawWide(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void
  /**
   * Loads what every camera game needs (no model yet); `onProgress` gets the part downloaded
   * so far, 0-1, when it is known.
   */
  init(onProgress?: (fraction: number) => void): Promise<void>
  /**
   * A game was picked: its models start to load while its cards show, the pose model with its
   * final options when the display mode is `settled` (no display card to come), else only its file.
   */
  preload(needs: VisionNeeds, settled: boolean): void
  /**
   * Starts the camera and loads (the first time) and sets the models of what the game needs;
   * frames go to `onFrame`. `onProgress` gets the part of a model download so far, 0-1.
   */
  open(needs: VisionNeeds, onFrame: (frame: PoseFrame) => void, onProgress?: (fraction: number) => void): Promise<void>
  /** Stops the camera. */
  close(): void
  /** Stops and restarts detection while the camera stays on, e.g. while the tab is hidden. */
  pause(): void
  resume(): void
  /**
   * The round stands still (the quick settings, "Leave the game?"): the frames go on with the
   * points for the hand cursor only, and the layers keep their last picture; `applyDisplayMode`
   * fills them once. `open` and `close` end it.
   */
  hold(on: boolean): void
  /**
   * Toy Hero: takes a picture of the view now and cuts out the thing at `point` (in mirrored
   * view coordinates, like the pose points). Null when the model finds nothing there. It
   * runs once per toy and takes 0.2 to 0.6 s; the picture is valid until the next call.
   */
  cutOut(point: ViewPoint): Promise<ToyShot | null>
  /** Turns the silhouettes on or off for the display mode, also while the camera runs. */
  applyDisplayMode(): Promise<void>
  destroy(): void
}

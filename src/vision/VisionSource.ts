import type { PoseFrame } from '../pose/PoseDetector'
import type { BodyLayers } from '../renderer/body'

/**
 * Where the game gets players from: the real camera, or the simulator (`?sim` in the URL)
 * for development without a camera.
 */
export interface VisionSource {
  /** The players cut out of the camera frame. */
  readonly layers: BodyLayers
  /** Camera frame width / height. */
  readonly aspect: number
  /** Loads the models. */
  init(): Promise<void>
  /** Starts the camera and looks for up to `maxPeople` people; frames go to `onFrame`. */
  open(maxPeople: number, onFrame: (frame: PoseFrame) => void): Promise<void>
  /** Stops the camera. */
  close(): void
  /** Stops and restarts detection while the camera stays on, e.g. while the tab is hidden. */
  pause(): void
  resume(): void
  destroy(): void
}

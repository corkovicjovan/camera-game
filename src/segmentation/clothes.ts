/**
 * "Paint my shirt" and "Team shirts" (Settings, Camera look): the game paints the clothes of
 * the kids, and keeps skin, face and hair as they are. The MediaPipe Selfie Multiclass model
 * (segmentation/ClothesSegmenter) finds the clothes in the picture; the pose masks of the same
 * model run split them per person (segmentation/clothesSplit); segmentation/ClothesPainter
 * paints them on the cut-out of Camera mode. The masks stay in memory only (PRIVACY.md).
 *
 * This file is small and has no DOM: the menu code and the vision loop import it, and
 * `node --test` tests it. The model and the painter load only when a game needs them.
 */

import type { ShirtPattern } from '../game/settings'

/**
 * The MediaPipe Selfie Multiclass model, 256 x 256 (16 MB), a path in public/ (scripts/models.mjs).
 * The game serves it itself (PRIVACY.md).
 */
export const CLOTHES_MODEL = 'models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite'

/** What to paint on the clothes in one game (VisionNeeds.clothes); the choices are in game/settings. */
export interface ShirtPaint {
  /** "Paint my shirt": the fill of everyone's clothes; null paints only team shirts. */
  readonly fill: { readonly pattern: ShirtPattern; readonly color: string } | null
  /**
   * "Team shirts": the player color of the person with this tracker id (TrackedPerson.id),
   * or null for a person who is no player. Null: no team shirts in this game.
   */
  readonly team: ((id: number) => string | null) | null
}

/**
 * The clothes model loads and runs only when this is true: the game asks for paint, the
 * display mode shows the camera picture (Camera look) and the Lite profile is off. Lite has
 * no pose masks to split the clothes with, and a slow device should not run a second model.
 */
export function wantsClothes(paint: ShirtPaint | null | undefined, lite: boolean, showsCamera: boolean): boolean {
  return !!paint && (paint.fill !== null || paint.team !== null) && !lite && showsCamera
}

/**
 * The clothes model takes about 70 ms on the GPU of a Pixel 6 and about 220 ms on a CPU, so it
 * never runs on every frame: at most on every CLOTHES_EVERY-th model run, and after a run of
 * t ms it waits CLOTHES_GAP times t, so it takes at most a third of the time of the models.
 */
export const CLOTHES_EVERY = 4
export const CLOTHES_GAP = 2

/** When the clothes model may run; one per vision loop. */
export class ClothesRate {
  private wait = 0
  private lastAt = -Infinity
  private nextAt = -Infinity

  /** True: run the clothes model on this model run, at `now` ms. */
  take(now: number): boolean {
    if (++this.wait < CLOTHES_EVERY || now < this.nextAt) return false
    this.wait = 0
    this.lastAt = now
    return true
  }

  /** The run that `take` allowed last took `ms` in the clothes model. */
  ran(ms: number): void {
    this.nextAt = this.lastAt + ms * (1 + CLOTHES_GAP)
  }

  reset(): void {
    this.wait = 0
    this.lastAt = this.nextAt = -Infinity
  }
}

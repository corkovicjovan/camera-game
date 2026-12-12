/**
 * How the vision loop fills the players' layers (renderer/body) for one camera frame. No
 * plan puts the whole camera picture in the layers: camera pixels go in only inside the
 * shape of a person or a hand, so the game scene stays the background in every display mode.
 */
export type LayerSource =
  /** The silhouettes (masks) of the pose model: the full profile. */
  | 'mask'
  /** A figure drawn from the 33 body points: the Lite profile and Party mode (MoveNet), which make no masks. */
  | 'body-figure'
  /** Hand shapes drawn from the 21 points of each hand: games that run the hand model only. */
  | 'hand-figure'
  /** The layers stay empty: the display mode draws no silhouette (Avatar mode). */
  | 'none'

export interface LayerPlan {
  readonly source: LayerSource
  /**
   * True: the layers hold the camera picture cut out with the shape (Camera mode). False:
   * the layers hold the shape only, and no camera pixel reaches them (Shadow mode).
   */
  readonly camera: boolean
}

export interface LayerNeeds {
  /** The pose model runs; false in games that need the hands only. */
  readonly runPose: boolean
  /** The Lite profile (vision/lite) or Party mode (vision/party) is on: no masks. */
  readonly lite: boolean
  /** The display mode draws the players' silhouettes (renderer/player `usesMask`). */
  readonly masks: boolean
  /** The display mode shows camera pixels (renderer/player `showsCamera`). */
  readonly camera: boolean
}

export function layerPlan({ runPose, lite, masks, camera }: LayerNeeds): LayerPlan {
  if (!masks) return { source: 'none', camera: false }
  const source: LayerSource = !runPose ? 'hand-figure' : lite ? 'body-figure' : 'mask'
  return { source, camera }
}

import type { World } from './PlayroomState'

/** What happened in a scene, for sounds. */
export interface SceneEvents {
  /** Bits were shaken off a player. */
  shake(count: number): void
  /** A bubble popped; `note` 0-7 from left to right on screen. */
  pop(note: number): void
  /** A butterfly sat down on a hand. */
  land(): void
  /** Leaves were kicked up from the floor. */
  kick(): void
}

/** One playful scene. It has no score and no fail: it only reacts to the players. */
export interface Scene {
  /** The painted stage in public/art/. */
  readonly art: string
  /** Fills the screen until the art file is there. */
  paintStandIn(ctx: CanvasRenderingContext2D, width: number, height: number): void
  reset(world: World): void
  /** `f`: frame-time factor, 1 at 60 Hz. */
  update(world: World, f: number, now: number): void
  /** Draws the scene in front of the players. */
  draw(ctx: CanvasRenderingContext2D, world: World, now: number): void
}

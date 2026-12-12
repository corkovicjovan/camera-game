/**
 * The toy that a kid made in Toy Hero (src/modes/toyhero), and the switch that puts it in the
 * games (Space Flap and Space Flap: Puff fly it as the bird). The toy is a picture cut out of
 * the camera picture, so it stays in memory only: it is never saved (no localStorage, no
 * other storage) and never sent (PRIVACY.md). `forgetOnLeave` drops it when the page goes
 * away, also when the browser keeps the page for its Back button.
 *
 * No DOM at import time, so `node --test` can test it (scripts/toy.test.mjs).
 */

/** The part of a canvas that the box needs: a size, to clear the pixels when the toy goes. */
export interface ToyPicture {
  width: number
  height: number
}

export class ToyBox<T extends ToyPicture = HTMLCanvasElement> {
  private toy: T | null = null
  /** Toy Hero in the games; off until a kid keeps a toy, so the games look as before. */
  on = false

  /** The toy, also while the switch is off (the "My toy" screen shows it). */
  get picture(): T | null {
    return this.toy
  }

  /** The toy for a game: null without a toy or with the switch off. */
  get inGames(): T | null {
    return this.on ? this.toy : null
  }

  /** "Keep it": this toy replaces the last one, and the games get it. */
  keep(toy: T): void {
    if (this.toy !== toy) this.forget()
    this.toy = toy
    this.on = true
  }

  /** Drops the toy and clears its pixels; the games look as before. */
  forget(): void {
    // A canvas of size 0 frees its pixels at once, not when the garbage collector runs
    if (this.toy) this.toy.width = this.toy.height = 0
    this.toy = null
    this.on = false
  }
}

/** The one toy box of the page. */
export const toyBox = new ToyBox()

/** Forgets the toy of `box` when the page goes away (`pagehide` on `target`, the window). */
export function forgetOnLeave(box: ToyBox<ToyPicture>, target: Pick<EventTarget, 'addEventListener'>): void {
  target.addEventListener('pagehide', () => box.forget())
}

/**
 * The wait before the hands can press a button on the game-over panel. Kids who still flap,
 * jump or cheer with their arms up when the round ends must not start the next round at once.
 *
 * The gate opens when both are true:
 * - LOCK_MS passed since the panel opened.
 * - The hands were down (no wrist above its shoulder) for DOWN_MS without a break. A child who
 *   still flaps lowers the arms only for a moment, so one flap does not open the gate.
 *
 * Until then "hands up" and the hand cursor press nothing. A tap or a key still works.
 */

/** "Hands up" and the hand cursor wait this long after the game-over panel opens. */
export const LOCK_MS = 2500
/** Then the hands must stay down this long, without a break. */
export const DOWN_MS = 700

export type GateState = 'locked' | 'lower' | 'ready'

export class ReadyGate {
  private from = 0
  private downSince = -1
  private open = true

  /** Closes the gate at `now` (the game-over panel opens). */
  close(now: number): void {
    this.from = now
    this.downSince = -1
    this.open = false
  }

  /** Opens the gate at once (another panel, or the hands-free buttons turn off). */
  clear(): void {
    this.open = true
  }

  get isOpen(): boolean {
    return this.open
  }

  /**
   * One reading of the hands. `locked`: the time did not pass yet; `lower`: the time passed,
   * but the hands did not stay down long enough yet; `ready`: the hands can press buttons.
   */
  update(handsDown: boolean, now: number): GateState {
    if (this.open) return 'ready'
    if (!handsDown) this.downSince = -1
    else if (this.downSince < 0) this.downSince = now
    if (now - this.from < LOCK_MS) return 'locked'
    if (this.downSince >= 0 && now - this.downSince >= DOWN_MS) {
      this.open = true
      return 'ready'
    }
    return 'lower'
  }
}

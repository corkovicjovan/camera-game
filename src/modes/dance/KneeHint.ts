/** One short prompt per sustained loss, timed by the song rather than the page. */
export class KneeHint {
  private missingSince = Infinity
  private lastPose = -Infinity
  private shownAt = -Infinity

  observe(ms: number, visible: boolean): void {
    if (visible || ms - this.lastPose > 400) this.missingSince = Infinity
    if (!visible && this.missingSince === Infinity) this.missingSince = ms
    this.lastPose = ms
  }

  show(ms: number, needsLegs: boolean): boolean {
    if (!needsLegs || ms - this.lastPose > 400 || ms - this.missingSince < 1200) return false
    if (this.shownAt < this.missingSince && ms - this.shownAt >= 12000) this.shownAt = ms
    return this.shownAt >= this.missingSince && ms - this.shownAt < 1800
  }
}

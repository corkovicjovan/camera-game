/**
 * The main-action signal of the running game, for `npm run check:game` (scripts/game-check.mjs).
 * With `?sim` in the address, each game calls `simProgress` in `reset()`, at the start of every
 * round, so `window.progress` always reads the game that runs now (the shell keeps one instance
 * per game). It counts how often the main action of the game happened in this round: arrows
 * shot, punches landed, poses copied. The check fails a game whose main action never happens
 * with the simulated players. It only reads the game and changes nothing in it.
 */
export interface Progress {
  /** What the value counts, for the log of the check, e.g. 'arrows shot'. */
  what: string
  value: number
  /** The check passes once the value reaches this. */
  goal: number
}

declare global {
  interface Window {
    /** The main-action signal of the running game, only with `?sim`. */
    progress?: () => Progress
  }
}

/** Sets `window.progress` for the round that starts now, only in the simulator. */
export function simProgress(what: string, goal: number, value: () => number): void {
  if (window.sim) window.progress = () => ({ what, value: value(), goal })
}

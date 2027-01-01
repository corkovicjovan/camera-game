/** Game tuning values are written per 60 Hz frame; updates scale them by deltaTime / FRAME_MS. */
export const FRAME_MS = 1000 / 60

export type GamePhase = 'LOADING' | 'READY' | 'STARTING' | 'PLAYING' | 'ERROR'

/** A player who is out of view this long is away: the shell calls them, and the round stands still or the other kid plays on. */
export const LOST_MS = 1500

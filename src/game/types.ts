/** Game tuning values are written per 60 Hz frame; updates scale them by deltaTime / FRAME_MS. */
export const FRAME_MS = 1000 / 60

export type GamePhase = 'LOADING' | 'READY' | 'STARTING' | 'PLAYING' | 'ERROR'

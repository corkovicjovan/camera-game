import type { BodyNeed } from '../modes/types'

/*
 * The thresholds of the edge and distance hints (game/edgeHints) and the edge markers
 * (renderer/edgeMarkers), in one file, so that a test on a real phone can tune them. Sizes
 * are parts of the screen at the widest view (the part of the camera picture that the cover
 * fit can show). TOO_FAR and the OPEN values are parts of the screen at the zoom of the round.
 * The values come from the code and `?sim`, not from a phone test yet.
 */

/** A body middle nearer than this to the left or the right screen edge (screen widths): "Step left" or "Step right". */
export const EDGE_MARGIN = 0.12
/** A nose above this line (screen heights from the top edge; below 0 is above the screen): "Step back". */
export const HEAD_TOP = 0
/** "Step back" needs a head that the model is this sure of (visibility 0-1): a guess is no reason to send a kid away. */
export const HEAD_SURE = 0.5
/** A torso shorter than this (screen heights) is too far: "Come closer". */
export const TOO_FAR: Readonly<Record<BodyNeed, number>> = { hands: 0, arms: 0.12, body: 0.09, jump: 0.09 }
/** Two players whose body middles are nearer than this many shoulder widths: "Move apart". */
export const MOVE_APART = 1.4
/** A wrist this far past a screen edge (screen sizes) is out of the picture: "Hands in the picture". */
export const HAND_OUT = 0.02
/**
 * A point outside the screen counts from this visibility (0-1). The model gives a point past
 * the edge of the camera picture a low visibility and a guessed position; below this the
 * guess is too rough to use.
 */
export const GUESS_MIN_VISIBILITY = 0.05

/** A condition must hold this long (ms) before its hint shows, so a quick reach does not set it off. */
export const HINT_HOLD_MS = 1200
/** A hint shows this long (ms) at most; it goes away sooner when the kid fixed it. */
export const HINT_SHOW_MS = 3000
/** At most one new hint in this time (ms), counted from the start of the hint before. */
export const HINT_GAP_MS = 6000

/** The zoomed view opens in a round when a nose is this near the top of the screen (screen heights)... */
export const OPEN_TOP = 0.08
/** ...or, for a head that the model does not see, when the shoulders are this near the top. */
export const OPEN_SHOULDERS = 0.2

/** Radius of an edge marker, as a part of the shorter screen side. */
export const MARKER_RADIUS = 0.045

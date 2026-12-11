/*
 * The block chart of one song: when each block arrives (in beats of the background music),
 * which hand cuts it and which way. A new chart is made for each round, so it never plays
 * the same twice. It starts easy and slow, then gets more varied and faster.
 */

export type Dir = 'up' | 'down' | 'left' | 'right'
/** 0: the player's left hand, a blue block on the left; 1: the right hand, a pink block on the right. */
export type Hand = 0 | 1

/** Screen direction of each swipe, as a unit vector (y grows down). */
export const DIR_VECTORS: Record<Dir, { x: number; y: number }> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 }
}

export interface Note {
  /** Beat on which the block reaches the player. */
  beat: number
  hand: Hand
  dir: Dir
  /** Height next to the player: -1 above the shoulder, 0 at the shoulder, 1 at the chest. */
  row: -1 | 0 | 1
  /** Beats from far away to the player: more is slower. */
  approach: number
}

/** A new part of the song after the warm-up. */
export interface Part {
  /** First arrival beat of the part. */
  beat: number
  /** Which part: picks the banner text (text.ts `part.<id>`). */
  id: keyof typeof PART_LINES
  /** What the voice says when the part starts. */
  line: string
}

export interface Chart {
  notes: Note[]
  /** The parts after the warm-up, in order. */
  parts: Part[]
  /** The song ends on this beat. */
  endBeat: number
}

/** Parts of the song: warm-up with one hand at a time, every way, faster, both hands. */
const WARMUP = 4
const EVERY_WAY = 36
const FASTER = 68
const BOTH = 100
const LAST = 124
/** Beats from the last block to the end of the song. */
const OUTRO = 4
const SLOW_APPROACH = 4
const FAST_APPROACH = 3
const DIRS: readonly Dir[] = ['up', 'down', 'left', 'right']

export const PART_LINES = {
  everyWay: 'Now every way!',
  faster: 'Faster!',
  both: 'Both hands!'
} as const

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)]
}

/** A row that suits the swipe: an up swipe starts low, a down swipe starts high. */
function rowFor(dir: Dir): -1 | 0 | 1 {
  if (dir === 'up') return pick([0, 1] as const)
  if (dir === 'down') return pick([-1, 0] as const)
  return pick([-1, 0, 1] as const)
}

export function makeChart(): Chart {
  const notes: Note[] = []
  const add = (beat: number, hand: Hand, dir: Dir, approach: number) => {
    notes.push({ beat, hand, dir, row: rowFor(dir), approach })
  }

  // Warm-up: every 2 beats, the hands take turns; first only chops down, then up and down
  let hand: Hand = 0
  for (let beat = WARMUP, i = 0; beat < EVERY_WAY; beat += 2, i++) {
    add(beat, hand, i < 4 ? 'down' : pick(['up', 'down'] as const), SLOW_APPROACH)
    hand = (1 - hand) as Hand
  }
  // Every way: every 2 beats, any hand, any of the 4 ways, never the same block three times
  let last = ''
  let repeats = 0
  for (let beat = EVERY_WAY; beat < FASTER; beat += 2) {
    let h: Hand
    let dir: Dir
    do {
      h = pick([0, 1] as const)
      dir = pick(DIRS)
    } while (`${h}${dir}` === last && repeats >= 1)
    repeats = `${h}${dir}` === last ? repeats + 1 : 0
    last = `${h}${dir}`
    add(beat, h, dir, SLOW_APPROACH)
  }
  // Faster: three beats of every four, the hands take turns, and the blocks fly in quicker
  for (let beat = FASTER; beat < BOTH; beat++) {
    if (beat % 4 === 3) continue
    add(beat, hand, pick(DIRS), FAST_APPROACH)
    hand = (1 - hand) as Hand
  }
  // Both hands: a pair every 2 beats, both down, both up, or both out to the sides
  for (let beat = BOTH; beat < LAST; beat += 2) {
    const kind = pick(['down', 'up', 'out'] as const)
    add(beat, 0, kind === 'out' ? 'left' : kind, FAST_APPROACH)
    add(beat, 1, kind === 'out' ? 'right' : kind, FAST_APPROACH)
  }

  return {
    notes,
    parts: [
      { beat: EVERY_WAY, id: 'everyWay', line: PART_LINES.everyWay },
      { beat: FASTER, id: 'faster', line: PART_LINES.faster },
      { beat: BOTH, id: 'both', line: PART_LINES.both }
    ],
    endBeat: LAST + OUTRO
  }
}

// A game has `frames` frames (see levels.ts); the last frame works like the 10th frame of a real game.

export interface FrameView {
  marks: string[]        // what each roll box shows: 'X', '/', '-', or a number
  total: number | null   // running total, null until the frame's bonus rolls are known
}

/** The player's frames and running totals, with strike and spare bonuses. */
export function scoreSheet(rolls: readonly number[], frames: number): FrameView[] {
  const sheet: FrameView[] = []
  let i = 0
  let total = 0
  let known = true
  for (let f = 0; f < frames; f++) {
    const marks: string[] = []
    const last = f === frames - 1
    let score: number | null = null
    if (i < rolls.length) {
      const a = rolls[i]
      if (!last) {
        if (a === 10) {
          marks.push('X')
          const extra = bonus(rolls, i + 1, 2)
          score = extra === null ? null : 10 + extra
          i += 1
        } else {
          marks.push(mark(a))
          if (i + 1 < rolls.length) {
            const b = rolls[i + 1]
            marks.push(a + b === 10 ? '/' : mark(b))
            const extra = a + b === 10 ? bonus(rolls, i + 2, 1) : 0
            score = extra === null ? null : a + b + extra
          }
          i += 2
        }
      } else {
        // Up to three rolls; the pins are set again after a strike or a spare
        let standing = 10
        const done = lastFrameRolls(rolls.slice(i))
        for (let k = i; k < Math.min(rolls.length, i + 3); k++) {
          const r = rolls[k]
          marks.push(r === 10 && standing === 10 ? 'X' : r === standing && r > 0 ? '/' : mark(r))
          standing -= r
          if (standing === 0) standing = 10
        }
        if (done) score = rolls.slice(i).reduce((s, r) => s + r, 0)
      }
    }
    if (score === null) known = false
    if (known && score !== null) total += score
    sheet.push({ marks, total: known && score !== null ? total : null })
  }
  return sheet
}

/** Sum of the next n rolls after a strike or spare, or null when they are not rolled yet. */
function bonus(rolls: readonly number[], from: number, n: number): number | null {
  if (from + n > rolls.length) return null
  let s = 0
  for (let k = 0; k < n; k++) s += rolls[from + k]
  return s
}

function mark(pins: number): string {
  return pins === 0 ? '-' : String(pins)
}

/** True when the last frame has all its rolls. */
function lastFrameRolls(rolls: readonly number[]): boolean {
  if (rolls.length < 2) return false
  if (rolls[0] === 10 || rolls[0] + rolls[1] === 10) return rolls.length >= 3
  return true
}

/** Which frame (0-based) and roll in it the player is at; frame === frames when done. */
export function position(rolls: readonly number[], frames: number): { frame: number; roll: number } {
  let i = 0
  for (let f = 0; f < frames - 1; f++) {
    if (i >= rolls.length) return { frame: f, roll: 0 }
    if (rolls[i] === 10) { i += 1; continue }
    if (i + 1 >= rolls.length) return { frame: f, roll: 1 }
    i += 2
  }
  const rest = rolls.slice(i)
  if (lastFrameRolls(rest)) return { frame: frames, roll: 0 }
  return { frame: frames - 1, roll: rest.length }
}

/** Final total. */
export function total(rolls: readonly number[], frames: number): number {
  const sheet = scoreSheet(rolls, frames)
  for (let f = sheet.length - 1; f >= 0; f--) if (sheet[f].total !== null) return sheet[f].total!
  return 0
}

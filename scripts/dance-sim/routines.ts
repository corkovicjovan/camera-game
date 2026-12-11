// Dance Party routine check: builds 2000 rounds in a row and checks that every move exists,
// that the beats only go forward, that no move follows itself or a mix comes back to the move
// of two steps before, that the classic routine never plays twice in a row, and that no round
// repeats the round before it.
//
//   npx esbuild --bundle --platform=node scripts/dance-sim/routines.ts --outfile=/tmp/dance.mjs && node /tmp/dance.mjs
import { buildRoutine, type Routine } from '../../src/modes/dance/poses'

let failures = 0
function check(ok: boolean, what: string): void {
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
}

const rounds: Routine[] = []
for (let i = 0; i < 2000; i++) rounds.push(buildRoutine(rounds[i - 1], 1))

const broken = rounds.filter(({ notes }) => notes.some((n, i) => !n.pose ||
  (i > 0 && (n.beat <= notes[i - 1].beat + notes[i - 1].hold || n.pose.id === notes[i - 1].pose.id))))
check(broken.length === 0, `every move exists, beats go forward, no move twice in a row (${broken.length} broken)`)
const echoes = rounds.filter((r) => r.name === 'mix' && r.notes.some((n, i) => i > 1 && n.pose.id === r.notes[i - 2].pose.id))
check(echoes.length === 0, `a mix never comes back to the move of two steps before, so twins do not chain (${echoes.length} do)`)
check(rounds.every((r, i) => i === 0 || r.key !== rounds[i - 1].key), 'no round repeats the round before it')
check(rounds.every((r, i) => i === 0 || !(r.name === 'classic' && rounds[i - 1].name === 'classic')), 'the classic routine never plays twice in a row')
const classic = rounds.filter((r) => r.name === 'classic').length
check(classic > 300 && classic < 600, `classic routine in ${classic} of 2000 rounds`)
const used = new Set(rounds.flatMap((r) => r.notes.map((n) => n.pose.id)))
check(used.size === 20, `the mixes use all ${used.size} moves`)
const lengths = new Set(rounds.map((r) => r.notes.length))
const songs = rounds.map((r) => r.notes[r.notes.length - 1].beat)
console.log(`moves per round: ${[...lengths].join(', ')}; last move at beat ${Math.min(...songs)} to ${Math.max(...songs)}`)
console.log(`example mix: ${rounds.find((r) => r.name === 'mix')?.key}`)

console.log(failures ? `${failures} failed` : 'all passed')
process.exit(failures ? 1 : 0)

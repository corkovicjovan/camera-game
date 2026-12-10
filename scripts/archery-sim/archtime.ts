// Bow Hero time budget: a bot that shoots after T seconds of aiming. Does every game reach the
// last round and end with a finish?
//
//   npx esbuild --bundle --platform=node scripts/archery-sim/archtime.ts --outfile=/tmp/archtime.mjs && node /tmp/archtime.mjs
import { ArcheryState } from '../../src/modes/archery/ArcheryState'
import { ROUNDS } from '../../src/modes/archery/types'

const sounds = new Proxy({}, { get: () => () => {} }) as never
for (const T of [1500, 2500, 3500, 5000, 8000, Infinity]) {
  const s = new ArcheryState({ sounds, shake() {} })
  s.resize(1280, 800)
  s.reset()
  let now = 0
  let aimSince = -1
  let reached = 0
  for (let guard = 0; guard < 100000; guard++) {
    now += 16
    if (s.turn === 'aim') {
      if (aimSince < 0) aimSince = now
      if (now - aimSince >= T) {
        s.input.shot = 1
        aimSince = -1
      }
    } else aimSince = -1
    reached = Math.max(reached, s.round + 1)
    s.stepView(now)
    if (s.update(16, now)) break
  }
  const who = T === Infinity ? 'player who never shoots' : `player needs ${T / 1000}s per arrow`
  console.log(`${who}: shots ${s.shots}, reached round ${reached} of ${ROUNDS}, ended "${s.overText}", real time ${(s.clock / 1000).toFixed(0)}s`)
}

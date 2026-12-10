// Pin sweep: rolls the ball at every aim in 4 cm steps and at five speeds, and prints the
// pins knocked down. Run it after a change to the pin action in physics.ts:
//
//   npx esbuild src/modes/bowling/sweep.ts --bundle --platform=node --outfile=/tmp/sweep.cjs && node /tmp/sweep.cjs
//
// Good numbers: a strike near the pocket (about 6 cm off the middle) at every speed, no
// step of more than 2 pins between neighbor aims, and a ball that stays on the aim line.
import { AIM_RANGE, LANE_LENGTH, Lane, MAX_SPEED, MIN_SPEED, type LaneEvents } from './physics'

let touched = false
const events: LaneEvents = {
  ballHitPin() { touched = true }, pinHitPin() {}, gutter() {}, bumper() {}, pit() {}
}
const lane = new Lane(events)
/** Largest distance between the ball and its straight aim line before the first pin, m. */
let offLine = 0

function roll(target: number, speed: number): number {
  lane.rack()
  lane.aim(target)
  const x0 = lane.ball.x
  lane.release(speed)
  touched = false
  for (let t = 0; t < 9; t += 1 / 60) {
    lane.update(1 / 60)
    const b = lane.ball
    if (!touched && b.active && b.z <= LANE_LENGTH) {
      offLine = Math.max(offLine, Math.abs(b.x - (x0 + ((target - x0) * b.z) / LANE_LENGTH)))
    }
  }
  return lane.knocked()
}

function sweep(step: number, range: number, speeds: number[]): void {
  const xs: number[] = []
  for (let x = -range; x <= range + 1e-9; x += step) xs.push(+x.toFixed(2))
  console.log(`aim x m: ${xs.join(' ')}`)
  for (const speed of speeds) {
    const pins = xs.map((x) => roll(x, speed))
    let jump = 0
    for (let i = 1; i < pins.length; i++) jump = Math.max(jump, Math.abs(pins[i] - pins[i - 1]))
    const strikes = pins.filter((p) => p === 10).length
    console.log(`${speed.toFixed(1)} m/s: ${pins.join(' ')}  | strikes ${strikes}, biggest step ${jump}`)
  }
}

console.log('4 cm steps over the whole aim range')
sweep(0.04, AIM_RANGE, [MIN_SPEED, 4.8, 6, 7.5, MAX_SPEED])
console.log('\n1 cm steps near the middle')
sweep(0.01, 0.14, [MIN_SPEED, 6, MAX_SPEED])
console.log(`\nLargest gap between the ball and the aim line before the first pin: ${offLine.toExponential(1)} m`)

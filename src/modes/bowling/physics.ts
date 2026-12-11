// The lane in meters. x: across the lane, 0 is the middle, + is right on screen.
// z: down the lane, 0 is the foul line. y: up. Ball and pins move in 2D on the lane
// plane; a falling pin also tips over, and its top can knock the pins next to it.

/** A short kids' lane, so the pins are not tiny on screen and rolls stay quick. */
export const LANE_LENGTH = 10          // foul line to the head pin
export const LANE_HALF = 0.53
export const GUTTER_WIDTH = 0.23
export const DECK_END = LANE_LENGTH + 0.95   // end of the pin deck, the pit starts here
export const PIT_END = DECK_END + 0.8
export const KICKBACK = LANE_HALF + GUTTER_WIDTH  // side walls along the pin deck

/** Normal ball radius; levels.ts scales it per age preset into Lane.ballR. */
export const BALL_R = 0.11
export const PIN_R = 0.061
export const PIN_HEIGHT = 0.38
const BALL_MASS = 5
const PIN_MASS = 1.74

/**
 * The aim moves the ball's target at the head pin this far from the middle. At the edge the
 * ball still meets the 3 (or 2) pin and the 6 and 10 (or 4 and 7). A little farther out it
 * passes the 3 pin, and the count drops by 3 pins in one step.
 */
export const AIM_RANGE = 0.3
/** The ball starts this share of the way to its target, so a step also moves the start. */
export const START_SHARE = 0.5
/** Weakest and strongest roll, m/s. Even the weakest roll reaches the pins. */
export const MIN_SPEED = 3.6
export const MAX_SPEED = 9.5

// The pin action below is tuned together with a sweep of aim (2 cm steps) and speed: aiming at
// the pocket, about 6 cm off the middle, strikes at every speed, and 4 cm more or less aim never
// changes the count by more than 2 pins. Change these values together and sweep again.
const BALL_E = 0.39
const PIN_E = 0.67
const WALL_E = 0.45
/** A pin hit harder than this (m/s) tips over. Below it, it wobbles and slides. */
const TOPPLE_SPEED = 0.72
/** Sliding friction, m/s². */
const PIN_FRICTION = 1
const FALLEN_FRICTION = 1.2
/** Pendulum constant of a tipping pin (g / effective length), 1/s². */
const TIP_RATE = 54.6
const FALLEN_TILT = Math.PI / 2
/** Tip speed (rad/s) of a knocked pin per m/s of the hit. */
const TIP_KICK = 1.45
/** A tipping pin's top reaches this far (fraction of its height) and pushes pins it touches. */
const TOP_REACH = 0.7
/** The push of a falling top, m/s: a base plus a part of the fall speed (rad/s). */
const TOP_PUSH = 0.54
const TOP_PUSH_PER_TIP = 0.3
/** A lying pin's middle is this far from its base, and it collides this much wider. */
const LYING_MIDDLE = PIN_HEIGHT * 0.45
const LYING_GROWTH = 0.12
const STEP = 1 / 240

export interface Pin {
  index: number      // 0 head pin ... 9, standard numbering minus one
  homeX: number
  homeZ: number
  x: number
  z: number
  vx: number
  vz: number
  standing: boolean  // still in the game this frame (not swept yet)
  tipping: boolean   // falling or fallen
  tilt: number       // 0 upright, PI/2 lying down
  tiltSpeed: number
  dirX: number       // unit direction the pin falls toward
  dirZ: number
  spin: number       // lying pins spin on the lane, radians
  spinSpeed: number
  wobble: number     // a near miss makes a standing pin rock, decays to 0
  out: boolean       // fell into the gutter or the pit
  hit: boolean       // touched during this roll (for sounds)
}

export interface Ball {
  x: number
  z: number
  vx: number
  vz: number
  target: number     // x where the ball reaches the head pin row; the path there is straight
  roll: number       // rolled angle, for drawing the finger holes
  gutter: boolean
  active: boolean    // false before release and after it drops into the pit
  inPit: boolean
}

export interface LaneEvents {
  ballHitPin(speed: number): void
  pinHitPin(speed: number): void
  gutter(): void
  bumper(): void
  pit(): void
}

/** Standard triangle: row r has r + 1 pins, 12 in apart, rows 0.264 m apart. */
function pinHome(index: number): [number, number] {
  const rows = [0, 1, 1, 2, 2, 2, 3, 3, 3, 3]
  const firsts = [0, 1, 3, 6]
  const row = rows[index]
  const col = index - firsts[row]
  return [(col - row / 2) * 0.305, LANE_LENGTH + row * 0.264]
}

export class Lane {
  readonly pins: Pin[] = []
  readonly ball: Ball = { x: 0, z: 0, vx: 0, vz: 0, target: 0, roll: 0, gutter: false, active: false, inPit: false }
  /** Ball radius, m; the game sets it from the age preset. */
  ballR = BALL_R
  bumpers = false
  /** Seconds since the ball reached the pins (0 before). */
  deckTime = 0
  private carry = 0

  constructor(private readonly events: LaneEvents) {
    for (let i = 0; i < 10; i++) {
      const [x, z] = pinHome(i)
      this.pins.push({
        index: i, homeX: x, homeZ: z, x, z, vx: 0, vz: 0, standing: true, tipping: false,
        tilt: 0, tiltSpeed: 0, dirX: 0, dirZ: 1, spin: 0, spinSpeed: 0, wobble: 0, out: false, hit: false
      })
    }
  }

  /** All ten pins back in place. */
  rack(): void {
    for (const p of this.pins) {
      p.x = p.homeX
      p.z = p.homeZ
      p.standing = true
      this.calm(p)
    }
  }

  /** Removes the fallen pins; standing pins stay where they ended up, like a real pinsetter. */
  sweep(): void {
    for (const p of this.pins) {
      if (p.standing && this.isDown(p)) p.standing = false
      if (p.standing) this.calm(p)
    }
  }

  private calm(p: Pin): void {
    p.vx = p.vz = 0
    p.tipping = false
    p.tilt = p.tiltSpeed = 0
    p.spin = p.spinSpeed = 0
    p.wobble = 0
    p.out = false
    p.hit = false
  }

  isDown(p: Pin): boolean {
    return p.tipping || p.out
  }

  /** Standing pins knocked down during this roll. */
  knocked(): number {
    let n = 0
    for (const p of this.pins) if (p.standing && this.isDown(p)) n++
    return n
  }

  standingCount(): number {
    let n = 0
    for (const p of this.pins) if (p.standing && !this.isDown(p)) n++
    return n
  }

  /** Puts the ball at the foul line, aimed at `target` (x at the head pin row). */
  aim(target: number): void {
    const b = this.ball
    b.target = target
    b.x = target * START_SHARE
    b.z = 0
    b.vx = b.vz = 0
    b.gutter = false
    b.active = false
    b.inPit = false
    b.roll = 0
    this.deckTime = 0
  }

  /** Rolls the ball at speed m/s along the straight line to its target. No spin, no hook. */
  release(speed: number): void {
    const b = this.ball
    const s = Math.max(MIN_SPEED, Math.min(MAX_SPEED, speed))
    const angle = Math.atan2(b.target - b.x, LANE_LENGTH)
    b.vx = Math.sin(angle) * s
    b.vz = Math.cos(angle) * s
    b.active = true
  }

  /** True while anything still moves. */
  moving(): boolean {
    if (this.ball.active) return true
    for (const p of this.pins) {
      if (!p.standing) continue
      if (p.vx * p.vx + p.vz * p.vz > 0.0025) return true
      if (p.tipping && p.tilt < FALLEN_TILT) return true
    }
    return false
  }

  update(seconds: number): void {
    this.carry = Math.min(this.carry + seconds, 0.1)
    while (this.carry >= STEP) {
      this.carry -= STEP
      this.step(STEP)
    }
  }

  private step(h: number): void {
    const b = this.ball
    if (b.active) this.stepBall(h)
    if (b.z > LANE_LENGTH - 1 || this.deckTime > 0) {
      if (this.deckTime === 0 && b.z >= LANE_LENGTH - 0.5) this.deckTime = h
      else if (this.deckTime > 0) this.deckTime += h
      this.stepPins(h)
    }
  }

  private stepBall(h: number): void {
    const b = this.ball
    b.z += b.vz * h
    b.x += b.vx * h
    b.roll += (b.vz * h) / this.ballR
    if (b.gutter) {
      if (b.z > DECK_END) this.dropBall()
      return
    }
    // The lane is slightly slower on the deck, where there is no oil
    if (b.z > LANE_LENGTH) b.vz *= 1 - 0.2 * h

    const edge = LANE_HALF - this.ballR
    if (b.z < LANE_LENGTH + 0.2 && Math.abs(b.x) > edge) {
      if (this.bumpers) {
        b.x = Math.sign(b.x) * edge
        b.vx = -b.vx * 0.5
        this.events.bumper()
      } else if (Math.abs(b.x) > LANE_HALF - this.ballR * 0.3) {
        b.gutter = true
        b.x = Math.sign(b.x) * (LANE_HALF + GUTTER_WIDTH / 2)
        b.vx = 0
        this.events.gutter()
        return
      }
    }

    for (const p of this.pins) {
      if (!p.standing || p.out) continue
      const dx = p.x - b.x
      const dz = p.z - b.z
      const min = this.ballR + PIN_R
      const d2 = dx * dx + dz * dz
      if (d2 >= min * min || d2 === 0) continue
      const d = Math.sqrt(d2)
      const nx = dx / d
      const nz = dz / d
      const rel = (b.vx - p.vx) * nx + (b.vz - p.vz) * nz
      // Push apart along the normal, mostly the light pin
      const overlap = min - d
      p.x += nx * overlap * 0.85
      p.z += nz * overlap * 0.85
      b.x -= nx * overlap * 0.15
      b.z -= nz * overlap * 0.15
      if (rel <= 0) continue
      const j = ((1 + BALL_E) * rel) / (1 / BALL_MASS + 1 / PIN_MASS)
      b.vx -= (j / BALL_MASS) * nx
      b.vz -= (j / BALL_MASS) * nz
      p.vx += (j / PIN_MASS) * nx
      p.vz += (j / PIN_MASS) * nz
      // A bowling ball keeps rolling forward
      if (b.vz < 1.2) b.vz = 1.2
      this.knock(p, j / PIN_MASS)
      this.events.ballHitPin(rel)
    }

    if (Math.abs(b.x) > KICKBACK - this.ballR && b.z > LANE_LENGTH) {
      b.x = Math.sign(b.x) * (KICKBACK - this.ballR)
      b.vx = -b.vx * WALL_E
    }
    if (b.z > DECK_END) this.dropBall()
  }

  private dropBall(): void {
    const b = this.ball
    b.active = false
    b.inPit = true
    this.events.pit()
  }

  /** Starts a pin falling when the hit was hard enough, otherwise it rocks. */
  private knock(p: Pin, speed: number): void {
    p.hit = true
    if (p.tipping) return
    if (speed < TOPPLE_SPEED) {
      p.wobble = Math.min(0.35, p.wobble + speed * 0.8)
      return
    }
    const v = Math.hypot(p.vx, p.vz) || 1
    p.tipping = true
    p.dirX = p.vx / v
    p.dirZ = p.vz / v
    p.tilt = 0.12
    p.tiltSpeed = Math.min(9, speed * TIP_KICK)
    p.spinSpeed = (Math.random() - 0.5) * speed * 3
  }

  private stepPins(h: number): void {
    const pins = this.pins
    for (const p of pins) {
      if (!p.standing) continue
      if (p.tipping && p.tilt < FALLEN_TILT) {
        p.tiltSpeed += TIP_RATE * Math.sin(p.tilt) * h
        p.tilt += p.tiltSpeed * h
        if (p.tilt >= FALLEN_TILT) {
          p.tilt = FALLEN_TILT
          // Lying pins bounce off the deck and spin
          this.events.pinHitPin(Math.min(2, p.tiltSpeed * 0.15))
          p.spinSpeed += (Math.random() - 0.5) * 6
          p.tiltSpeed = 0
        }
      }
      p.wobble *= 1 - 3 * h
      const v = Math.hypot(p.vx, p.vz)
      if (v > 0) {
        const slow = (p.tipping ? FALLEN_FRICTION : PIN_FRICTION) * h
        const k = v > slow ? (v - slow) / v : 0
        p.vx *= k
        p.vz *= k
      }
      p.x += p.vx * h
      p.z += p.vz * h
      p.spin += p.spinSpeed * h
      p.spinSpeed *= 1 - 1.5 * h

      // Side walls of the deck and the back of the pit
      if (Math.abs(p.x) > KICKBACK - PIN_R) {
        p.x = Math.sign(p.x) * (KICKBACK - PIN_R)
        p.vx = -p.vx * WALL_E
        this.knock(p, Math.abs(p.vx) + TOPPLE_SPEED)
      }
      if (p.z > PIT_END) {
        p.z = PIT_END
        p.vz = -p.vz * 0.2
      }
      if (!p.out && (Math.abs(p.x) > LANE_HALF + PIN_R || p.z > DECK_END + PIN_R)) {
        p.out = true
        if (!p.tipping) this.knock(p, TOPPLE_SPEED + 0.5)
      }
    }

    // Pin against pin: bases, and the top of a tipping pin against the bases near it
    for (let i = 0; i < pins.length; i++) {
      const a = pins[i]
      if (!a.standing) continue
      for (let k = i + 1; k < pins.length; k++) {
        const c = pins[k]
        if (!c.standing) continue
        this.collide(a, c)
      }
    }
    for (const a of pins) {
      if (!a.standing || !a.tipping || a.tilt < 0.35 || a.tilt >= FALLEN_TILT) continue
      const reach = PIN_HEIGHT * TOP_REACH * Math.sin(a.tilt)
      const tx = a.x + a.dirX * reach
      const tz = a.z + a.dirZ * reach
      for (const c of pins) {
        if (c === a || !c.standing || c.tipping) continue
        const dx = c.x - tx
        const dz = c.z - tz
        const min = PIN_R * 2.1
        if (dx * dx + dz * dz > min * min) continue
        // The falling top shoves the pin along the fall direction
        const push = TOP_PUSH + a.tiltSpeed * TOP_PUSH_PER_TIP
        c.vx += a.dirX * push
        c.vz += a.dirZ * push
        this.knock(c, push)
        this.events.pinHitPin(push)
      }
    }
  }

  /**
   * Pin against pin. A tipping or lying pin is long, so it collides as a bigger circle
   * around its middle; that is how sliding pins take out their neighbors.
   */
  private collide(a: Pin, c: Pin): void {
    const sa = Math.sin(a.tilt)
    const sc = Math.sin(c.tilt)
    const dx = c.x + c.dirX * sc * LYING_MIDDLE - a.x - a.dirX * sa * LYING_MIDDLE
    const dz = c.z + c.dirZ * sc * LYING_MIDDLE - a.z - a.dirZ * sa * LYING_MIDDLE
    const min = PIN_R * 2 + (sa + sc) * LYING_GROWTH
    const d2 = dx * dx + dz * dz
    if (d2 >= min * min || d2 === 0) return
    const d = Math.sqrt(d2)
    const nx = dx / d
    const nz = dz / d
    const overlap = (min - d) / 2
    a.x -= nx * overlap
    a.z -= nz * overlap
    c.x += nx * overlap
    c.z += nz * overlap
    const rel = (a.vx - c.vx) * nx + (a.vz - c.vz) * nz
    if (rel <= 0) return
    const j = ((1 + PIN_E) * rel) / 2
    a.vx -= j * nx
    a.vz -= j * nz
    c.vx += j * nx
    c.vz += j * nz
    this.knock(a, j)
    this.knock(c, j)
    this.events.pinHitPin(rel)
  }
}

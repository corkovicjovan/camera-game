import { INK } from '../../renderer/canvas'
import { L_FORE, L_SHIN, L_THIGH, L_UPPER, R_FORE, R_SHIN, R_THIGH, R_UPPER, TORSO } from '../../pose/poseMatch'

/** Joint slots in a figure layout: x at 2 * j, y at 2 * j + 1. */
export const HIP = 0
export const NECK = 1
export const L_SH = 2
export const R_SH = 3
export const L_EL = 4
export const R_EL = 5
export const L_WR = 6
export const R_WR = 7
export const L_HIP = 8
export const R_HIP = 9
export const L_KN = 10
export const R_KN = 11
export const L_AN = 12
export const R_AN = 13
export const HEAD = 14
export const JOINT_COUNT = 15

/** Body proportions as a fraction of the figure height. */
const TORSO_LEN = 0.3
const SHOULDER_HALF = 0.11
const HIP_HALF = 0.065
const UPPER_LEN = 0.17
const FORE_LEN = 0.16
const THIGH_LEN = 0.22
const SHIN_LEN = 0.21
const HEAD_R = 0.1

export const SKIN = '#F5C9A0'
const PANTS = '#3B3F8F'
const HAIR = '#6B3E9E'
const SHOE = '#FFFFFF'

/**
 * Places the joints of a figure `size` tall in the pose `angles`, with the hip middle at
 * x = cx and the lower foot on y = floorY.
 */
export function layoutFigure(out: Float32Array, angles: Float32Array, size: number, cx: number, floorY: number): void {
  const set = (j: number, x: number, y: number) => { out[j * 2] = x; out[j * 2 + 1] = y }
  const t = angles[TORSO]
  const dx = Math.sin(t)
  const dy = Math.cos(t)
  set(HIP, 0, 0)
  set(NECK, dx * TORSO_LEN * size, dy * TORSO_LEN * size)
  // Shoulders sit across the torso: the right of the screen is (-dy, dx) from "up"
  set(L_SH, out[2] + dy * SHOULDER_HALF * size, out[3] - dx * SHOULDER_HALF * size)
  set(R_SH, out[2] - dy * SHOULDER_HALF * size, out[3] + dx * SHOULDER_HALF * size)
  set(HEAD, out[2] + dx * (HEAD_R + 0.03) * size, out[3] + dy * (HEAD_R + 0.03) * size)
  set(L_HIP, -HIP_HALF * size, 0)
  set(R_HIP, HIP_HALF * size, 0)
  limb(out, L_SH, L_EL, angles[L_UPPER], UPPER_LEN * size)
  limb(out, L_EL, L_WR, angles[L_FORE], FORE_LEN * size)
  limb(out, R_SH, R_EL, angles[R_UPPER], UPPER_LEN * size)
  limb(out, R_EL, R_WR, angles[R_FORE], FORE_LEN * size)
  limb(out, L_HIP, L_KN, angles[L_THIGH], THIGH_LEN * size)
  limb(out, L_KN, L_AN, angles[L_SHIN], SHIN_LEN * size)
  limb(out, R_HIP, R_KN, angles[R_THIGH], THIGH_LEN * size)
  limb(out, R_KN, R_AN, angles[R_SHIN], SHIN_LEN * size)

  const offsetY = floorY - Math.max(out[L_AN * 2 + 1], out[R_AN * 2 + 1])
  for (let j = 0; j < JOINT_COUNT; j++) {
    out[j * 2] += cx
    out[j * 2 + 1] += offsetY
  }
}

function limb(out: Float32Array, from: number, to: number, angle: number, length: number): void {
  out[to * 2] = out[from * 2] + Math.sin(angle) * length
  out[to * 2 + 1] = out[from * 2 + 1] + Math.cos(angle) * length
}

function line(ctx: CanvasRenderingContext2D, p: Float32Array, a: number, b: number): void {
  ctx.moveTo(p[a * 2], p[a * 2 + 1])
  ctx.lineTo(p[b * 2], p[b * 2 + 1])
}

function stroke(ctx: CanvasRenderingContext2D, p: Float32Array, pairs: readonly number[], width: number, color: string): void {
  ctx.beginPath()
  for (let i = 0; i < pairs.length; i += 2) line(ctx, p, pairs[i], pairs[i + 1])
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.moveTo(x + r, y)
  ctx.arc(x, y, r, 0, Math.PI * 2)
}

const LEGS = [L_HIP, L_KN, L_KN, L_AN, R_HIP, R_KN, R_KN, R_AN]
const UPPER_ARMS = [L_SH, L_EL, R_SH, R_EL]
const FOREARMS = [L_EL, L_WR, R_EL, R_WR]
const BODY = [HIP, NECK]
const SHOULDERS = [L_SH, R_SH]

/** The cartoon dancer: thick rounded limbs with an ink outline, shirt in the move's color. */
export function drawDancer(ctx: CanvasRenderingContext2D, p: Float32Array, size: number, shirt: string): void {
  const o = size * 0.022 // outline width
  const legW = size * 0.08
  const armW = size * 0.065
  const bodyW = size * 0.19
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // Ink pass under everything, so all parts share one outline
  stroke(ctx, p, LEGS, legW + o * 2, INK)
  stroke(ctx, p, BODY, bodyW + o * 2, INK)
  stroke(ctx, p, SHOULDERS, armW + o * 2, INK)
  stroke(ctx, p, UPPER_ARMS, armW + o * 2, INK)
  stroke(ctx, p, FOREARMS, armW * 0.9 + o * 2, INK)

  stroke(ctx, p, LEGS, legW, PANTS)
  // Shoes
  ctx.fillStyle = SHOE
  ctx.strokeStyle = INK
  ctx.lineWidth = o
  ctx.beginPath()
  dot(ctx, p[L_AN * 2], p[L_AN * 2 + 1], legW * 0.75)
  dot(ctx, p[R_AN * 2], p[R_AN * 2 + 1], legW * 0.75)
  ctx.fill()
  ctx.stroke()

  stroke(ctx, p, BODY, bodyW, shirt)
  stroke(ctx, p, SHOULDERS, armW, shirt)
  stroke(ctx, p, UPPER_ARMS, armW, shirt)
  stroke(ctx, p, FOREARMS, armW * 0.9, SKIN)
  // Shirt shine
  ctx.globalAlpha = 0.3
  stroke(ctx, p, BODY, bodyW * 0.35, 'white')
  ctx.globalAlpha = 1

  // Hands
  ctx.fillStyle = SKIN
  ctx.lineWidth = o
  ctx.beginPath()
  dot(ctx, p[L_WR * 2], p[L_WR * 2 + 1], armW * 0.72)
  dot(ctx, p[R_WR * 2], p[R_WR * 2 + 1], armW * 0.72)
  ctx.fill()
  ctx.stroke()

  drawHead(ctx, p[HEAD * 2], p[HEAD * 2 + 1], size * HEAD_R, o)
}

function drawHead(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, o: number): void {
  // Hair puffs behind the face
  ctx.fillStyle = HAIR
  ctx.strokeStyle = INK
  ctx.lineWidth = o
  ctx.beginPath()
  dot(ctx, x - r * 0.7, y - r * 0.55, r * 0.6)
  dot(ctx, x + r * 0.7, y - r * 0.55, r * 0.6)
  dot(ctx, x, y - r * 0.85, r * 0.65)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = SKIN
  ctx.beginPath()
  dot(ctx, x, y, r)
  ctx.fill()
  ctx.stroke()

  // Fringe
  ctx.fillStyle = HAIR
  ctx.beginPath()
  ctx.ellipse(x, y - r * 0.62, r * 0.8, r * 0.38, 0, Math.PI, 0)
  ctx.fill()

  // Face
  ctx.fillStyle = INK
  ctx.beginPath()
  dot(ctx, x - r * 0.35, y, r * 0.12)
  dot(ctx, x + r * 0.35, y, r * 0.12)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 110, 150, 0.55)'
  ctx.beginPath()
  dot(ctx, x - r * 0.6, y + r * 0.3, r * 0.16)
  dot(ctx, x + r * 0.6, y + r * 0.3, r * 0.16)
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = o * 0.9
  ctx.beginPath()
  ctx.arc(x, y + r * 0.18, r * 0.38, 0.15 * Math.PI, 0.85 * Math.PI)
  ctx.stroke()
}

/** Simple white stick figure with an ink outline, for the move cards. */
export function drawStickFigure(ctx: CanvasRenderingContext2D, p: Float32Array, size: number, color: string = 'white'): void {
  const w = size * 0.075
  const o = size * 0.03
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const all = [...LEGS, ...BODY, ...SHOULDERS, ...UPPER_ARMS, ...FOREARMS]
  stroke(ctx, p, all, w + o * 2, INK)
  stroke(ctx, p, BODY, w * 1.8 + o * 2, INK)
  stroke(ctx, p, all, w, color)
  stroke(ctx, p, BODY, w * 1.8, color)
  ctx.fillStyle = color
  ctx.strokeStyle = INK
  ctx.lineWidth = o
  ctx.beginPath()
  dot(ctx, p[HEAD * 2], p[HEAD * 2 + 1], size * HEAD_R)
  ctx.fill()
  ctx.stroke()
}

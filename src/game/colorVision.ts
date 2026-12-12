/*
 * Color checks for color-blind players, used by the tests (scripts/colors.test.mjs): how a
 * color looks with protanopia or deuteranopia (no red or no green cones, the two most common
 * kinds), how far apart two colors look, and the WCAG contrast of text.
 *
 * The simulation is the matrix of Machado, Oliveira and Fernandes (2009) at full severity, on
 * linear RGB. The distance is CIEDE2000 in CIELAB (D65). The module reads no browser API.
 */

export type Vision = 'normal' | 'protan' | 'deutan'

const MATRIX: Record<Exclude<Vision, 'normal'>, readonly number[]> = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881]
}

type Rgb = [number, number, number]

function linear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** '#RRGGBB' as linear RGB, 0-1. */
function toLinear(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [linear(((n >> 16) & 255) / 255), linear(((n >> 8) & 255) / 255), linear((n & 255) / 255)]
}

/** Linear RGB as seen with `vision`. */
function see(rgb: Rgb, vision: Vision): Rgb {
  if (vision === 'normal') return rgb
  const m = MATRIX[vision]
  const clamp = (v: number): number => Math.min(1, Math.max(0, v))
  return [
    clamp(m[0] * rgb[0] + m[1] * rgb[1] + m[2] * rgb[2]),
    clamp(m[3] * rgb[0] + m[4] * rgb[1] + m[5] * rgb[2]),
    clamp(m[6] * rgb[0] + m[7] * rgb[1] + m[8] * rgb[2])
  ]
}

function lab([r, g, b]: Rgb): Rgb {
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

/** CIEDE2000 distance of two CIELAB colors: about 2 is a just visible step, over 20 is clearly different. */
function ciede2000([l1, a1, b1]: Rgb, [l2, a2, b2]: Rgb): number {
  const rad = Math.PI / 180
  const c1 = Math.hypot(a1, b1), c2 = Math.hypot(a2, b2)
  const cm = (c1 + c2) / 2
  const g = 0.5 * (1 - Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7)))
  const ap1 = a1 * (1 + g), ap2 = a2 * (1 + g)
  const cp1 = Math.hypot(ap1, b1), cp2 = Math.hypot(ap2, b2)
  const hue = (b: number, a: number): number => (b === 0 && a === 0 ? 0 : ((Math.atan2(b, a) / rad) + 360) % 360)
  const hp1 = hue(b1, ap1), hp2 = hue(b2, ap2)
  const dl = l2 - l1, dc = cp2 - cp1
  let dh = 0
  if (cp1 * cp2 !== 0) dh = Math.abs(hp2 - hp1) <= 180 ? hp2 - hp1 : hp2 - hp1 > 180 ? hp2 - hp1 - 360 : hp2 - hp1 + 360
  const dH = 2 * Math.sqrt(cp1 * cp2) * Math.sin((dh / 2) * rad)
  const lm = (l1 + l2) / 2, cpm = (cp1 + cp2) / 2
  let hm = hp1 + hp2
  if (cp1 * cp2 !== 0) hm = Math.abs(hp1 - hp2) <= 180 ? hm / 2 : hm < 360 ? (hm + 360) / 2 : (hm - 360) / 2
  const t = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad)
  const sl = 1 + (0.015 * (lm - 50) ** 2) / Math.sqrt(20 + (lm - 50) ** 2)
  const sc = 1 + 0.045 * cpm
  const sh = 1 + 0.015 * cpm * t
  const rt = -2 * Math.sqrt(cpm ** 7 / (cpm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad)
  return Math.sqrt((dl / sl) ** 2 + (dc / sc) ** 2 + (dH / sh) ** 2 + rt * (dc / sc) * (dH / sh))
}

/** How far apart two '#RRGGBB' colors look with `vision` (CIEDE2000). */
export function colorDistance(a: string, b: string, vision: Vision): number {
  return ciede2000(lab(see(toLinear(a), vision)), lab(see(toLinear(b), vision)))
}

/** WCAG 2 contrast ratio of two '#RRGGBB' colors, 1 to 21. AA asks 4.5 for normal text, 3 for large text. */
export function contrast(a: string, b: string): number {
  const luminance = (hex: string): number => {
    const [r, g, b] = toLinear(hex)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

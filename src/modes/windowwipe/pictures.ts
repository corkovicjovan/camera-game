import { drawSprite, type SpriteName } from '../../renderer/sprites'

/*
 * The hidden pictures: the painted scenes in public/art/scenes (wipe-1 to wipe-10, see ART.md).
 * A scene loads when the game starts. Until it is there, or offline before it is in the cache,
 * a picture drawn in code with the game's own sprites stands in for it.
 */

export interface Picture {
  /** File name of the scene in public/art/scenes, without ".webp". */
  scene: string
  /** What the voice says when the scene shows. */
  say: string
  /** The stand-in while the scene loads. */
  drawn: DrawnPicture
}

/** A picture drawn in code. */
export interface DrawnPicture {
  /** What the voice says when this picture shows. */
  say: string
  paint(ctx: CanvasRenderingContext2D, width: number, height: number): void
}

/** Size of the main object: big, but clear of the edges on a phone and on a TV. */
function hero(width: number, height: number): number {
  return Math.min(width * 0.72, height * 0.62)
}

function sky(ctx: CanvasRenderingContext2D, width: number, height: number, top: string, bottom: string): void {
  const g = ctx.createLinearGradient(0, 0, 0, height)
  g.addColorStop(0, top)
  g.addColorStop(1, bottom)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, width, height)
}

function ground(ctx: CanvasRenderingContext2D, width: number, height: number, color: string, at: number): void {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(width / 2, height * (at + 0.45), width * 0.9, height * 0.45, 0, 0, Math.PI * 2)
  ctx.fill()
}

function sun(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = 'rgba(255, 220, 90, 0.35)'
  ctx.beginPath()
  ctx.arc(x, y, r * 1.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#FFC93C'
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.beginPath()
  for (const [dx, dy, r] of [[-0.6, 0.1, 0.4], [-0.15, -0.15, 0.55], [0.4, 0.05, 0.45], [0.05, 0.2, 0.45]]) {
    ctx.moveTo(x + dx * s + r * s, y + dy * s)
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2)
  }
  ctx.fill()
}

/** Soft round shapes scattered with a fixed pattern, so a picture looks the same each time. */
function dots(ctx: CanvasRenderingContext2D, width: number, height: number, color: string, count: number, size: number): void {
  ctx.fillStyle = color
  for (let i = 0; i < count; i++) {
    const x = ((i * 0.618034 + 0.13) % 1) * width
    const y = ((i * 0.381966 + 0.29) % 1) * height
    const r = size * (0.5 + ((i * 0.7548) % 1) * 0.8)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** One big sprite in the middle, a little above the center. */
function centerSprite(ctx: CanvasRenderingContext2D, width: number, height: number, name: SpriteName, scale = 1): void {
  drawSprite(ctx, name, width / 2, height * 0.5, hero(width, height) * scale)
}

/** The stand-ins, one of them for each scene. */
const DRAWN: readonly DrawnPicture[] = [
  {
    say: 'A puppy! Woof woof!',
    paint(ctx, w, h) {
      sky(ctx, w, h, '#7FD3FF', '#D6F3FF')
      sun(ctx, w * 0.85, h * 0.18, Math.min(w, h) * 0.08)
      cloud(ctx, w * 0.18, h * 0.2, Math.min(w, h) * 0.1)
      ground(ctx, w, h, '#7BD88F', 0.68)
      centerSprite(ctx, w, h, 'rr-pup')
    }
  },
  {
    say: 'Two kitties! Meow!',
    paint(ctx, w, h) {
      sky(ctx, w, h, '#FFD6E7', '#FFEFD6')
      dots(ctx, w, h, 'rgba(255, 255, 255, 0.5)', 24, Math.min(w, h) * 0.025)
      ctx.fillStyle = '#B57BFF'
      ctx.beginPath()
      ctx.ellipse(w / 2, h * 0.8, w * 0.38, h * 0.1, 0, 0, Math.PI * 2)
      ctx.fill()
      centerSprite(ctx, w, h, 'mirror-cats', 1.1)
    }
  },
  {
    say: 'A robot! Beep boop!',
    paint(ctx, w, h) {
      sky(ctx, w, h, '#2B2D5B', '#6A5AC8')
      dots(ctx, w, h, 'rgba(255, 255, 255, 0.8)', 40, Math.min(w, h) * 0.006)
      ctx.fillStyle = '#FF7A59'
      ctx.beginPath()
      ctx.arc(w * 0.16, h * 0.24, Math.min(w, h) * 0.07, 0, Math.PI * 2)
      ctx.fill()
      ground(ctx, w, h, '#B57BFF', 0.74)
      centerSprite(ctx, w, h, 'boxing-robot-1')
    }
  },
  {
    say: 'A fish! Blub blub!',
    paint(ctx, w, h) {
      sky(ctx, w, h, '#5EC8F2', '#1F6FB0')
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
      ctx.lineWidth = 3
      for (let i = 0; i < 14; i++) {
        const x = ((i * 0.618034 + 0.05) % 1) * w
        const y = ((i * 0.381966 + 0.1) % 1) * h * 0.8
        ctx.beginPath()
        ctx.arc(x, y, 6 + (i % 4) * 5, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.strokeStyle = '#3DDC97'
      ctx.lineCap = 'round'
      ctx.lineWidth = Math.max(8, w * 0.012)
      for (const x of [0.1, 0.16, 0.84, 0.9]) {
        ctx.beginPath()
        ctx.moveTo(w * x, h)
        ctx.quadraticCurveTo(w * (x + 0.05), h * 0.8, w * x, h * 0.62)
        ctx.stroke()
      }
      ground(ctx, w, h, '#F3D9A4', 0.88)
      centerSprite(ctx, w, h, 'puppets-fish')
    }
  },
  {
    say: 'Yummy fruit!',
    paint(ctx, w, h) {
      sky(ctx, w, h, '#BFF3D9', '#FFF6D6')
      // A picnic cloth
      const cell = Math.max(30, Math.min(w, h) * 0.08)
      ctx.fillStyle = 'rgba(255, 93, 143, 0.35)'
      for (let y = h * 0.55, row = 0; y < h; y += cell, row++) {
        for (let x = (row % 2) * cell; x < w; x += cell * 2) ctx.fillRect(x, y, cell, cell)
      }
      const s = hero(w, h)
      drawSprite(ctx, 'slice-watermelon', w / 2, h * 0.52, s * 0.7, -0.2)
      drawSprite(ctx, 'slice-apple', w / 2 - s * 0.48, h * 0.6, s * 0.42)
      drawSprite(ctx, 'slice-banana', w / 2 + s * 0.48, h * 0.6, s * 0.45, 0.3)
    }
  },
  {
    say: 'Balloons! Up, up, up!',
    paint(ctx, w, h) {
      sky(ctx, w, h, '#8FD8FF', '#E8F8FF')
      cloud(ctx, w * 0.8, h * 0.25, Math.min(w, h) * 0.09)
      cloud(ctx, w * 0.15, h * 0.7, Math.min(w, h) * 0.07)
      const s = hero(w, h)
      drawSprite(ctx, 'balloon-pink', w / 2 - s * 0.36, h * 0.55, s * 0.5, -0.15)
      drawSprite(ctx, 'balloon-blue', w / 2 + s * 0.36, h * 0.55, s * 0.5, 0.15)
      drawSprite(ctx, 'balloon-green', w / 2 - s * 0.14, h * 0.4, s * 0.52, -0.05)
      drawSprite(ctx, 'balloon-gold', w / 2 + s * 0.16, h * 0.45, s * 0.55, 0.08)
    }
  },
  {
    say: 'A disco ball! Let’s dance!',
    paint(ctx, w, h) {
      sky(ctx, w, h, '#3A1E6E', '#B5397F')
      const colors = ['rgba(255, 201, 60, 0.35)', 'rgba(94, 200, 242, 0.35)', 'rgba(255, 93, 143, 0.35)']
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = colors[i % 3]
        ctx.beginPath()
        ctx.moveTo(w / 2, h * 0.3)
        ctx.lineTo(w * (i / 5) - w * 0.08, h)
        ctx.lineTo(w * (i / 5) + w * 0.08, h)
        ctx.fill()
      }
      centerSprite(ctx, w, h, 'disco', 0.9)
    }
  },
  {
    say: 'Yummy treats!',
    paint(ctx, w, h) {
      sky(ctx, w, h, '#FFE3F0', '#FFF4C9')
      dots(ctx, w, h, 'rgba(255, 255, 255, 0.6)', 18, Math.min(w, h) * 0.04)
      const s = hero(w, h)
      drawSprite(ctx, 'puppets-donut', w / 2, h * 0.5, s * 0.66)
      drawSprite(ctx, 'puppets-cookie', w / 2 - s * 0.5, h * 0.62, s * 0.4, -0.2)
      drawSprite(ctx, 'puppets-candy', w / 2 + s * 0.5, h * 0.62, s * 0.42, 0.3)
    }
  },
  {
    say: 'A rainbow and a star!',
    paint(ctx, w, h) {
      sky(ctx, w, h, '#9AD9FF', '#F0FAFF')
      const colors = ['#FF5D5D', '#FF9F1C', '#FFD23F', '#3DDC97', '#4FA3FF', '#B57BFF']
      const r = Math.min(w * 0.45, h * 0.6)
      const band = r * 0.08
      for (let i = 0; i < colors.length; i++) {
        ctx.strokeStyle = colors[i]
        ctx.lineWidth = band
        ctx.beginPath()
        ctx.arc(w / 2, h * 0.9, r - i * band, Math.PI, 0)
        ctx.stroke()
      }
      cloud(ctx, w / 2 - r * 0.92, h * 0.88, r * 0.2)
      cloud(ctx, w / 2 + r * 0.92, h * 0.88, r * 0.2)
      centerSprite(ctx, w, h, 'star', 0.6)
    }
  }
]

// Stand-ins: 0 puppy, 1 kitties, 2 robot, 3 fish, 4 fruit, 5 balloons, 6 disco ball, 7 treats, 8 rainbow
export const PICTURES: readonly Picture[] = [
  { scene: 'wipe-1', say: 'A farm! Moo! Oink!', drawn: DRAWN[0] },
  { scene: 'wipe-2', say: 'An aquarium! So many fish!', drawn: DRAWN[3] },
  { scene: 'wipe-3', say: 'A space station! Blast off!', drawn: DRAWN[2] },
  { scene: 'wipe-4', say: 'A jungle! Look at the monkeys!', drawn: DRAWN[4] },
  { scene: 'wipe-5', say: 'A castle! Wow!', drawn: DRAWN[8] },
  { scene: 'wipe-6', say: 'Dinosaurs! Roar!', drawn: DRAWN[1] },
  { scene: 'wipe-7', say: 'A toy shop! So many toys!', drawn: DRAWN[5] },
  { scene: 'wipe-8', say: 'A train station! Choo choo!', drawn: DRAWN[6] },
  { scene: 'wipe-9', say: 'A bakery! Yummy treats!', drawn: DRAWN[7] },
  { scene: 'wipe-10', say: 'A pirate island! Ahoy!', drawn: DRAWN[3] }
]

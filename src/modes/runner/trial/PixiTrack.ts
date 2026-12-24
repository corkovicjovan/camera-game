import 'pixi.js/mesh'
import { Color, Container, MeshSimple, Sprite, Texture, WebGLRenderer } from 'pixi.js'
import type { Viewport } from '../../../renderer/canvas'
import { paintArrow, type RunnerTrack } from '../RunnerRenderer'

type Image = HTMLImageElement | HTMLCanvasElement

/** Small reusable masks, not frames. The street is drawn directly to the visible WebGL canvas. */
function stamp(paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  paint(c.getContext('2d')!)
  return c
}

export async function createTrack(canvas: HTMLCanvasElement, view: Viewport) {
  const renderer = new WebGLRenderer()
  await renderer.init({
    canvas, width: view.width, height: view.height, resolution: view.dpr,
    antialias: true, skipExtensionImports: true
  })
  const stage = new Container()
  const skies = [stage.addChild(new Sprite()), stage.addChild(new Sprite())]
  const street = stage.addChild(new Container())
  const pool: MeshSimple[] = []
  const textures = new WeakMap<Image, Texture>()
  const texture = (source: Image) => {
    let t = textures.get(source)
    if (!t) {
      t = Texture.from(source, true)
      textures.set(source, t)
    }
    return t
  }
  const circle = stamp(ctx => {
    ctx.fillStyle = '#fff'
    ctx.arc(64, 64, 64, 0, Math.PI * 2)
    ctx.fill()
  })
  const arrow = stamp(ctx => paintArrow(ctx, 64, 64, 56))
  const mist = document.createElement('canvas')
  mist.width = 1
  mist.height = 128
  const gradient = mist.getContext('2d')!
  let used = 0
  let skyCount = 0

  // Slot order is the game's painter order. Each four-vertex mesh can join the same Pixi batch.
  function mesh(t: Texture, color: string, alpha: number, top = 0, bottom = 1) {
    if (used === pool.length) pool.push(street.addChild(new MeshSimple({ texture: t })))
    const m = pool[used++]
    m.visible = true
    m.texture = t
    const tint = Color.shared.setValue(color)
    m.alpha = alpha * tint.alpha
    m.tint = tint.toNumber()
    const uv = m.geometry.uvs
    uv[1] = uv[3] = top
    uv[5] = uv[7] = bottom
    return m.vertices
  }

  function rect(v: MeshSimple['vertices'], x: number, y: number, w: number, h: number) {
    v[0] = v[6] = x
    v[1] = v[3] = y
    v[2] = v[4] = x + w
    v[5] = v[7] = y + h
  }

  const track: RunnerTrack = {
    sky(layer, alpha) {
      const s = skies[skyCount++]
      s.visible = true
      s.texture = texture(layer)
      s.position.set(-40, -40)
      s.scale.set(1 / view.dpr)
      s.alpha = alpha
    },
    roll(x, y, dx, dy, angle) {
      street.pivot.set(x, y)
      street.position.set(x + dx, y + dy)
      street.rotation = angle
    },
    quad(color, alpha, ax, ay, bx, by, cx, cy, dx, dy) {
      const v = mesh(Texture.WHITE, color, alpha)
      v[0] = ax; v[1] = ay; v[2] = bx; v[3] = by
      v[4] = cx; v[5] = cy; v[6] = dx; v[7] = dy
    },
    haze(width, top, fog, clear, from, to) {
      const g = gradient.createLinearGradient(0, 0, 0, mist.height)
      g.addColorStop(0, from)
      g.addColorStop((fog - top) / (clear - top), to)
      g.addColorStop(1, 'transparent')
      gradient.globalCompositeOperation = 'copy'
      gradient.fillStyle = g
      gradient.fillRect(0, 0, 1, mist.height)
      texture(mist).source.update()
      this.image(mist, 1, -width, top, width * 3, clear - top)
    },
    image(source, alpha, x, y, w, h, flip = false, strip = 0, strips = 1) {
      const v = mesh(texture(source), '#fff', alpha, strip / strips, (strip + 1) / strips)
      rect(v, flip ? x + w : x, y, flip ? -w : w, h)
    },
    lamp(alpha, bx, by, x, y, s) {
      const pole = '#6C6A9C'
      const r = Math.max(0.5, 0.07 * s)
      rect(mesh(Texture.WHITE, pole, alpha), bx - r, y - r, 2 * r, by - y + r)
      rect(mesh(Texture.WHITE, pole, alpha), bx, y - r, x - bx, 2 * r)
      this.oval(pole, alpha, bx, by, r, r)
      this.oval(pole, alpha, x, y, r, r)
      this.oval('#FFF3B0', alpha, x, y + 0.15 * s, 0.25 * s, 0.25 * s)
    },
    oval(color, alpha, x, y, rx, ry) {
      rect(mesh(texture(circle), color, alpha), x - rx, y - ry, 2 * rx, 2 * ry)
    },
    arrow(alpha, x, y, size) {
      const r = size * 64 / 56
      this.image(arrow, alpha, x - r, y - r, 2 * r, 2 * r)
    },
    submit() {
      for (let i = used; i < pool.length; i++) pool[i].visible = false
      skies[1].visible = skyCount === 2
      renderer.render(stage)
      used = skyCount = 0
    }
  }
  return { track, gl: renderer.gl }
}

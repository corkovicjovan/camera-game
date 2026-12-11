import type { SpriteName } from '../../renderer/sprites'
import type { Bubble } from './text'

/** One puppet look. Every hand gets one; the same hand keeps it. */
export interface Character {
  feature: 'dragon' | 'monster' | 'frog' | 'cat'
  body: string     // felt color
  light: string    // highlight of the felt
  dark: string     // shade, sock stripes
  belly: string    // lower jaw
  outline: string
  /** Babble pitch, Hz. */
  pitch: number
  /** Things it says while it talks without food: keys of text.ts. */
  words: Bubble[]
}

export const CHARACTERS: Character[] = [
  {
    feature: 'dragon', body: '#4CC94F', light: '#9BF08A', dark: '#2E9A3A', belly: '#C8F59A', outline: '#1F5E2A',
    pitch: 300, words: ['say.roar', 'say.rawr', 'say.grr', 'say.blah']
  },
  {
    feature: 'monster', body: '#FF6FB5', light: '#FFB3DA', dark: '#D9458F', belly: '#FFD1E8', outline: '#8A1F57',
    pitch: 420, words: ['say.boo', 'say.nom', 'say.hee', 'say.blah']
  },
  {
    feature: 'frog', body: '#4FA3FF', light: '#A8D4FF', dark: '#2B78D9', belly: '#CFE8FF', outline: '#1B4A8A',
    pitch: 240, words: ['say.ribbit', 'say.croak', 'say.blub', 'say.ooh']
  },
  {
    feature: 'cat', body: '#FF9F3D', light: '#FFD08A', dark: '#E0761A', belly: '#FFE6C2', outline: '#8A4A10',
    pitch: 560, words: ['say.meow', 'say.mew', 'say.purr', 'say.nya']
  }
]

export interface SnackKind {
  sprite: SpriteName
  points: number
  /** Crumb color when eaten. */
  crumb: string
  /** How often it comes, relative to the others. */
  weight: number
  gold?: boolean
  /** The yucky thing: eating it makes the puppet sick for a moment. */
  yucky?: boolean
  /** This character loves it: double points. */
  favorite?: Character['feature']
}

export const SNACKS: SnackKind[] = [
  { sprite: 'puppets-cookie', points: 1, crumb: '#C98A45', weight: 5 },
  { sprite: 'puppets-cherry', points: 1, crumb: '#E8203A', weight: 4 },
  { sprite: 'puppets-candy', points: 1, crumb: '#FF5D8F', weight: 4 },
  { sprite: 'puppets-donut', points: 2, crumb: '#FF7EB6', weight: 3 },
  { sprite: 'puppets-fish', points: 2, crumb: '#3FB6E8', weight: 2, favorite: 'cat' },
  { sprite: 'puppets-gold', points: 5, crumb: '#FFD02A', weight: 0.7, gold: true },
  { sprite: 'puppets-sock', points: 0, crumb: '#8FA33A', weight: 1.4, yucky: true }
]

export interface Snack {
  kind: SnackKind
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  /** Floating snacks bob around this height; tossed ones fly in an arc. */
  baseY: number
  floating: boolean
  r: number
  rot: number
  spin: number
  phase: number
  /** The open mouth it was last inside, and when (display time). */
  mouthOf: Puppet | null
  mouthAt: number
}

export interface Puppet {
  handId: number
  character: Character
  side: 'Left' | 'Right'
  /** The hand is seen now; otherwise the puppet sinks away. */
  seen: boolean
  /** 0 hidden below the stage - 1 fully up. */
  shown: number
  // Head on screen, px. The head's own frame: `ax, ay` points to the snout, `ux, uy` to the top.
  x: number
  y: number
  r: number
  ax: number
  ay: number
  ux: number
  uy: number
  /** Body path: wrist and a point down the forearm, px. */
  wristX: number
  wristY: number
  armX: number
  armY: number
  /** Mouth: 0 closed - 1 wide open, as drawn. */
  open: number
  /** Thumb-to-fingers distance (in palm lengths) seen for closed and wide open; adapts per hand. */
  closedAt: number
  openAt: number
  /** Hand roll the puppet ignores, so a hand held any way gives an upright puppet. */
  neutral: number
  /** The mouth opened wide; closing it now is a chomp. */
  armed: boolean
  eaten: number
  /** Size factor, grows as the puppet eats. */
  grow: number
  happyAt: number
  yuckAt: number
  chompAt: number
  talkAt: number
  blinkAt: number
  lookX: number
  lookY: number
  bubble: Bubble | null // key of the speech bubble text
  bubbleAt: number
}

export interface Popup {
  x: number
  y: number
  text: string
  color: string
  at: number
  big: boolean
}

export interface Particle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  life: number
  size: number
  color: string
  spark: boolean
}

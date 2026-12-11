import { bodyShape, matchProfile, newProfile, type BodyProfile } from '../pose/calibration'
import { LM, MIN_VISIBILITY, type Landmark } from '../pose/PoseDetector'
import { loadSetting, saveSetting } from './device'
import { t } from '../i18n'

/*
 * Player profiles: a name and a color per player, typed by a grown-up on the menu. Each
 * profile keeps its own best scores, stickers and daily challenges (PersistenceManager, one
 * localStorage key per profile). The camera knows a player again by body shape: two numbers,
 * torso and head size in shoulder widths (pose/calibration bodyShape). No picture is saved.
 */

export interface Profile {
  id: string
  /** Typed by a grown-up; empty for the first profile until someone names it. */
  name: string
  color: string
  /** [torso, head] in shoulder widths, learned the first time this player plays; null until then. */
  shape: [number, number] | null
}

interface Saved {
  active: string
  list: Profile[]
}

const STORAGE_KEY = 'camera-game-profiles'
/** The first profile keeps the stats key of the time before profiles, so old best scores stay. */
const FIRST_ID = 'p1'
const STATS_KEY = 'camera-game-stats'
export const MAX_PROFILES = 8
export const MAX_NAME = 14

/** The colors a player can pick; `name` is for a screen reader, in the language of the screen. */
export const PROFILE_COLORS: readonly { color: string; readonly name: string }[] = [
  { color: '#4FA3FF', get name() { return t('color.blue') } },
  { color: '#FF7EB6', get name() { return t('color.pink') } },
  { color: '#3DBE7A', get name() { return t('color.green') } },
  { color: '#FF9F43', get name() { return t('color.orange') } },
  { color: '#A57BFF', get name() { return t('color.purple') } },
  { color: '#FFC93C', get name() { return t('color.yellow') } },
  { color: '#FF5D5D', get name() { return t('color.red') } },
  { color: '#2EC4B6', get name() { return t('color.teal') } }
]

/** A learned body shape follows a new match this much, so it adapts to a growing kid. */
const SHAPE_FOLLOW = 0.2
/** Shape samples to average before a match. */
const LOOK_SAMPLES = 20
/** The countdown waits at most this long for the samples once the first one came. */
const LOOK_MAX_MS = 1500

export const SAY_WELCOME = 'Welcome back!'
/**
 * Names that have a recording (scripts/voice/lines.tsv). A typed name cannot be recorded, so
 * the voice says the name only when it is one of these, else "Welcome back!" without the name.
 */
const WELCOME_LINES: Readonly<Record<string, string>> = {
  mia: 'Welcome back, Mia!',
  emma: 'Welcome back, Emma!',
  olivia: 'Welcome back, Olivia!',
  ava: 'Welcome back, Ava!',
  sofia: 'Welcome back, Sofia!',
  lily: 'Welcome back, Lily!',
  ella: 'Welcome back, Ella!',
  zoe: 'Welcome back, Zoe!',
  anna: 'Welcome back, Anna!',
  lena: 'Welcome back, Lena!',
  sara: 'Welcome back, Sara!',
  nina: 'Welcome back, Nina!',
  mila: 'Welcome back, Mila!',
  luna: 'Welcome back, Luna!',
  eva: 'Welcome back, Eva!',
  noah: 'Welcome back, Noah!',
  liam: 'Welcome back, Liam!',
  leo: 'Welcome back, Leo!',
  luka: 'Welcome back, Luka!',
  max: 'Welcome back, Max!',
  sam: 'Welcome back, Sam!',
  ben: 'Welcome back, Ben!',
  tom: 'Welcome back, Tom!',
  jack: 'Welcome back, Jack!',
  oliver: 'Welcome back, Oliver!',
  lucas: 'Welcome back, Lucas!',
  adam: 'Welcome back, Adam!',
  alex: 'Welcome back, Alex!',
  david: 'Welcome back, David!',
  marko: 'Welcome back, Marko!',
  mom: 'Welcome back, Mom!',
  mum: 'Welcome back, Mum!',
  mama: 'Welcome back, Mama!',
  dad: 'Welcome back, Dad!',
  papa: 'Welcome back, Papa!',
  grandma: 'Welcome back, Grandma!',
  grandpa: 'Welcome back, Grandpa!'
}

/** The names the voice can say, as the name field suggests them. */
export const SPOKEN_NAMES: readonly string[] = Object.values(WELCOME_LINES).map((line) => line.slice('Welcome back, '.length, -1))

/** What the voice says when it knows the player again. */
export function welcomeLine(profile: Profile): string {
  return WELCOME_LINES[profile.name.trim().toLowerCase()] ?? SAY_WELCOME
}

/** The name on the screen; a profile without a name is "Player". */
export function displayName(profile: Profile): string {
  return profile.name.trim() || t('profiles.default')
}

/** Text for innerHTML: a typed name may hold < or &. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

function isShape(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0)
}

function parse(raw: string | null): Saved | null {
  try {
    const stored: unknown = JSON.parse(raw ?? 'null')
    if (!stored || typeof stored !== 'object' || !('list' in stored) || !Array.isArray(stored.list)) return null
    const list: Profile[] = []
    for (const p of stored.list as unknown[]) {
      if (!p || typeof p !== 'object' || !('id' in p) || typeof p.id !== 'string') continue
      list.push({
        id: p.id,
        name: 'name' in p && typeof p.name === 'string' ? p.name.slice(0, MAX_NAME) : '',
        color: 'color' in p && typeof p.color === 'string' ? p.color : PROFILE_COLORS[0].color,
        shape: 'shape' in p && isShape(p.shape) ? p.shape : null
      })
    }
    if (list.length === 0) return null
    const active = 'active' in stored && typeof stored.active === 'string' && list.some((p) => p.id === stored.active)
      ? stored.active : list[0].id
    return { active, list }
  } catch {
    return null
  }
}

/** The profiles on this device and the one who plays now. */
export class Profiles {
  private readonly saved: Saved = parse(loadSetting(STORAGE_KEY))
    ?? { active: FIRST_ID, list: [{ id: FIRST_ID, name: '', color: PROFILE_COLORS[0].color, shape: null }] }

  get list(): readonly Profile[] {
    return this.saved.list
  }

  get active(): Profile {
    return this.saved.list.find((p) => p.id === this.saved.active)!
  }

  /** The localStorage key of the best scores and stickers of a profile. */
  statsKey(profile: Profile = this.active): string {
    return profile.id === FIRST_ID ? STATS_KEY : `${STATS_KEY}-${profile.id}`
  }

  setActive(id: string): void {
    if (!this.saved.list.some((p) => p.id === id)) return
    this.saved.active = id
    this.save()
  }

  /** A new profile, which then plays. Null when the list is full. */
  add(name: string, color: string): Profile | null {
    if (this.saved.list.length >= MAX_PROFILES) return null
    const profile: Profile = { id: `p${Date.now().toString(36)}`, name: name.trim().slice(0, MAX_NAME), color, shape: null }
    this.saved.list.push(profile)
    this.saved.active = profile.id
    this.save()
    return profile
  }

  update(id: string, name: string, color: string): void {
    const profile = this.saved.list.find((p) => p.id === id)
    if (!profile) return
    profile.name = name.trim().slice(0, MAX_NAME)
    profile.color = color
    this.save()
  }

  /** The camera learns the shape again the next time this player plays. */
  forgetShape(id: string): void {
    const profile = this.saved.list.find((p) => p.id === id)
    if (!profile) return
    profile.shape = null
    this.save()
  }

  /** Removes a profile and its scores; the last profile stays. */
  remove(id: string): void {
    if (this.saved.list.length <= 1) return
    const index = this.saved.list.findIndex((p) => p.id === id)
    if (index < 0) return
    const [profile] = this.saved.list.splice(index, 1)
    try {
      localStorage.removeItem(this.statsKey(profile))
    } catch {
      // localStorage unavailable - nothing was saved
    }
    if (this.saved.active === id) this.saved.active = this.saved.list[0].id
    this.save()
  }

  /**
   * The profile whose body shape fits, which then plays. The player who plays now wins when
   * the shape fits them too. A player without a learned shape learns this one when no other
   * profile fits. Null when no profile fits.
   */
  recognize(shape: [number, number]): Profile | null {
    const owners = new Map<BodyProfile, Profile>()
    for (const p of this.saved.list) if (p.shape) owners.set({ ...newProfile(), torso: p.shape[0], head: p.shape[1] }, p)
    const bodies = [...owners.keys()]
    const active = this.active
    const activeBody = bodies.find((b) => owners.get(b) === active)
    const body = (activeBody && matchProfile(shape, [activeBody])) ?? matchProfile(shape, bodies)
    const match = body ? owners.get(body)! : null
    if (!match) {
      if (!active.shape) {
        active.shape = [shape[0], shape[1]]
        this.save()
      }
      return null
    }
    const learned = match.shape!
    match.shape = [learned[0] + (shape[0] - learned[0]) * SHAPE_FOLLOW, learned[1] + (shape[1] - learned[1]) * SHAPE_FOLLOW]
    this.saved.active = match.id
    this.save()
    return match
  }

  private save(): void {
    saveSetting(STORAGE_KEY, JSON.stringify(this.saved))
  }
}

const SHAPE_POINTS = [LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip, LM.leftEar, LM.rightEar]

/** Averages the body shape of one player over a few frames while the game waits for the start. */
export class ShapeLook {
  private torso = 0
  private head = 0
  private samples = 0
  private firstAt = -1

  /** One pose of the player; poses with a hidden shoulder, hip or ear do not count. */
  add(landmarks: readonly Landmark[], aspect: number, now: number): void {
    if (SHAPE_POINTS.some((i) => landmarks[i].visibility < MIN_VISIBILITY)) return
    const [torso, head] = bodyShape(landmarks, aspect)
    if (!Number.isFinite(torso) || !Number.isFinite(head) || head <= 0) return
    if (this.firstAt < 0) this.firstAt = now
    this.samples++
    this.torso += (torso - this.torso) / this.samples
    this.head += (head - this.head) / this.samples
  }

  get ready(): boolean {
    return this.samples >= LOOK_SAMPLES
  }

  /** The look has begun and needs a moment more: the countdown waits for it. */
  waiting(now: number): boolean {
    return this.firstAt >= 0 && !this.ready && now - this.firstAt < LOOK_MAX_MS
  }

  get shape(): [number, number] {
    return [this.torso, this.head]
  }
}

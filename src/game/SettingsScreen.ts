import type { AudioManager } from '../audio/AudioManager'
import type { Voice } from '../audio/Voice'
import { hasTwoCameras } from '../camera/CameraManager'
import type { Costume } from '../renderer/avatar'
import { costumeInfo, DISPLAY_MODES, displayInfo, displayMode, setCostume, setDisplayMode, type DisplayMode } from '../renderer/player'
import { liteAutoReason, liteOn, setLite } from '../vision/lite'
import type { GameAge } from '../modes/types'
import { artUrl } from './art'
import { DIFFICULTY_NOTE, LEVEL_INFO, type Level } from './level'
import { ageBadge, FILTER_AGES, PLAYER_BADGES, playersText } from './menuGroups'
import { settings, stepVolume, VOLUME_STEPS, type CameraFacing } from './settings'

/**
 * The Settings screen, opened from the one Settings button on the menu. Five sections with a
 * picture or an icon each: Look, Sound, Camera, Games (difficulty and menu filter) and
 * Players. Every choice applies at once and is saved.
 * The buttons are big and carry `data-dwell`, so a held hand can press them too. The shell's
 * Back button (nav.ts) closes it.
 */

export const SAY_MODE: Record<DisplayMode, string> = { camera: 'Camera mode!', shadow: 'Shadow mode!', avatar: 'Avatar mode!' }
const SAY_SETTINGS = 'Here you can change how the game looks and sounds.'
const SAY_LOUD = 'Is this loud enough?'
const SAY_VOICE_ON = 'Voice on!'
/** The music plays this long after a press on its volume, so the player hears the new level. */
const MUSIC_SAMPLE_MS = 1600

/** A preview picture of each display mode (public/art/settings, see ART.md). */
const LOOK_ART: Record<DisplayMode, string> = {
  camera: 'settings/look-camera.webp',
  shadow: 'settings/look-shadow.webp',
  avatar: 'settings/look-avatar.webp'
}
const SECTION_ART = {
  look: 'settings/section-look.webp',
  sound: 'settings/section-sound.webp',
  camera: 'settings/section-camera.webp',
  players: 'settings/section-players.webp'
}
/** Sections without a picture in public/art show this emoji instead. */
const SECTION_ICON = { games: '🎮' }

// The text of the Games section
const GAMES_TEXT = {
  title: 'Games',
  difficulty: 'Difficulty',
  filter: 'Menu filter',
  filterToggle: 'Show only games that fit',
  filterOff: 'Off: the menu shows all games.',
  filterOn: 'The menu shows only the games for this age and this many players. “Show all” on the menu turns the filter off.',
  age: 'Age of the kids',
  players: 'Players'
}
/** The costume pictures of the Avatar robot (public/art/costumes); "none" shows its emoji. */
const COSTUMES: readonly Costume[] = ['none', 'cape', 'cat-ears', 'crown', 'helmet']

/** What the screen asks of the game shell. */
export interface SettingsActions {
  readonly audio: AudioManager
  readonly voice: Voice
  level(): Level
  setLevel(level: Level): void
  /** Name (HTML-escaped) and color of the player who plays now. */
  player(): { name: string; color: string }
  /** Opens the player list (profiles.ts); it comes back to Settings. */
  players(): void
  /** Mutes or unmutes, and saves it. */
  toggleSound(): void
  roomSetup(): void
}

/** The three display modes as big picture buttons; Settings and the quick panel use them. */
export function lookTiles(): string {
  const current = displayMode()
  return DISPLAY_MODES.map((mode) => {
    const { label } = displayInfo(mode)
    return `<button class="look-tile" data-display="${mode}" data-dwell aria-pressed="${mode === current}">
      <img class="settings-art" src="${artUrl(LOOK_ART[mode])}" alt=""><span class="look-label">${label}</span></button>`
  }).join('')
}

/** A switch with a picture and an "on" or "off" text, pressed state in aria-pressed. */
function toggle(action: string, on: boolean, icon: string, label: string): string {
  return `<button class="settings-toggle" data-action="${action}" data-dwell aria-pressed="${on}">
    <span class="settings-icon" aria-hidden="true">${icon}</span><span>${label}</span><b>${on ? 'On' : 'Off'}</b></button>`
}

function volume(kind: 'music' | 'voice', value: number, icon: string, label: string): string {
  const step = Math.round(value * VOLUME_STEPS)
  const pips = Array.from({ length: VOLUME_STEPS }, (_, i) => `<i class="${i < step ? 'on' : ''}"></i>`).join('')
  return `<div class="settings-volume" role="group" aria-label="${label} volume">
    <span class="settings-volume-label"><span class="settings-icon" aria-hidden="true">${icon}</span>${label}</span>
    <button class="volume-step" data-action="${kind}" data-step="-1" data-dwell aria-label="${label} quieter"${step === 0 ? ' disabled' : ''}>−</button>
    <span class="volume-pips" role="meter" aria-label="${label} volume" aria-valuemin="0" aria-valuemax="${VOLUME_STEPS}" aria-valuenow="${step}">${pips}</span>
    <button class="volume-step" data-action="${kind}" data-step="1" data-dwell aria-label="${label} louder"${step === VOLUME_STEPS ? ' disabled' : ''}>+</button>
  </div>`
}

function section(id: keyof typeof SECTION_ART | keyof typeof SECTION_ICON, title: string, body: string): string {
  const picture = id in SECTION_ART
    ? `<img class="settings-art settings-section-art" src="${artUrl(SECTION_ART[id as keyof typeof SECTION_ART])}" alt="">`
    : `<span class="settings-section-art settings-section-icon" aria-hidden="true">${SECTION_ICON[id as keyof typeof SECTION_ICON]}</span>`
  return `<section class="settings-section" aria-labelledby="settings-${id}">
    <div class="settings-section-head">
      ${picture}
      <h2 id="settings-${id}">${title}</h2>
    </div>
    ${body}
  </section>`
}

/**
 * Draws itself into `root`, an element of its own: when the screen goes, the element goes
 * with its click listener.
 */
export class SettingsScreen {
  private twoCameras = false
  private musicTimer = 0

  constructor(private readonly root: HTMLElement, private readonly actions: SettingsActions) {
    root.addEventListener('click', (event) => this.click(event))
    this.render()
    void actions.voice.say(SAY_SETTINGS, { interrupt: true })
    // A phone with a front and a back camera gets the choice. Before the first camera start
    // some browsers list one camera only: then the choice shows after it.
    void hasTwoCameras().then((two) => {
      if (two === this.twoCameras || !root.isConnected) return
      this.twoCameras = two
      this.render()
    })
  }

  private render(): void {
    const { audio, voice } = this.actions
    const { music, voice: voiceVolume, camera, mirror, filter, filterAge, filterPlayers } = settings.get()
    const avatar = displayMode() === 'avatar'
    const costumes = COSTUMES.map((costume) => {
      const { icon, label } = costumeInfo(costume)
      const picture = costume === 'none'
        ? `<span class="costume-icon" aria-hidden="true">${icon}</span>`
        : `<img class="settings-art costume-art" src="${artUrl(`costumes/${costume}.webp`)}" alt="">`
      return `<button class="costume-chip" data-costume="${costume}" data-dwell aria-pressed="${costume === currentCostume()}"
        aria-label="${label}" title="${label}">${picture}<span class="costume-label">${label}</span></button>`
    }).join('')
    const cameras: [CameraFacing, string, string][] = [['front', '🤳', 'Front'], ['back', '📷', 'Back']]
    const reason = liteAutoReason()
    const player = this.actions.player()

    this.root.innerHTML = `
      <div class="settings">
        <header class="settings-head">
          <h1 class="title settings-title">Settings</h1>
        </header>
        <div class="settings-sections">
          ${section('look', 'Look', `
            <p class="settings-note">How you show on the screen. The camera always watches your moves.</p>
            <div class="look-tiles">${lookTiles()}</div>
            ${avatar ? `<p class="settings-sub">Robot costume</p><div class="costume-chips">${costumes}</div>` : ''}
          `)}
          ${section('sound', 'Sound', `
            ${toggle('sound', !audio.muted, audio.muted ? '🔇' : '🔊', 'Sound')}
            ${volume('music', music, '🎵', 'Music')}
            ${voice.available ? `
              ${toggle('voice-on', voice.enabled, voice.enabled ? '🗣️' : '🤫', 'Voice coach')}
              ${volume('voice', voiceVolume, '🗣️', 'Voice')}` : ''}
          `)}
          ${section('camera', 'Camera', `
            ${this.twoCameras ? `<div class="settings-choice" role="group" aria-label="Which camera">
              ${cameras.map(([facing, icon, label]) => `<button class="settings-pick" data-camera="${facing}" data-dwell aria-pressed="${facing === camera}">
                <span class="settings-icon" aria-hidden="true">${icon}</span>${label} camera</button>`).join('')}
            </div>` : ''}
            ${toggle('mirror', mirror, '↔️', 'Mirror')}
            <p class="settings-note">${mirror ? 'Like a mirror: you step right, you move right on the screen.' : 'The picture shows the room as the camera sees it.'}</p>
            ${toggle('lite', liteOn(), '🐢', 'Lite: faster on slow phones')}
            <p class="settings-note">${reason ? `On by itself: this device is slow (${reason}).` : 'Lite draws the players from their points and skips the cut-out.'}</p>
            <button class="settings-pick settings-room" data-action="room" data-dwell><span class="settings-icon" aria-hidden="true">📐</span>Room setup: zoom the camera</button>
          `)}
          ${section('games', GAMES_TEXT.title, `
            <p class="settings-sub" id="settings-difficulty">${GAMES_TEXT.difficulty}</p>
            <div class="settings-choice level-choice" role="group" aria-labelledby="settings-difficulty">
              ${LEVEL_INFO.map(({ icon, name, hint }, i) => `<button class="settings-pick" data-level="${i}" data-dwell aria-pressed="${i === this.actions.level()}">
                <span class="settings-icon" aria-hidden="true">${icon}</span><span>${name}<small>${hint}</small></span></button>`).join('')}
            </div>
            <p class="settings-note">${DIFFICULTY_NOTE}</p>
            <p class="settings-sub">${GAMES_TEXT.filter}</p>
            ${toggle('filter', filter, '🔎', GAMES_TEXT.filterToggle)}
            ${filter ? `
              <div class="settings-choice level-choice" role="group" aria-label="${GAMES_TEXT.age}">
                ${FILTER_AGES.map(({ age, ages }) => `<button class="settings-pick" data-filter-age="${age}" data-dwell aria-pressed="${age === filterAge}">
                  <span class="settings-icon" aria-hidden="true">${ageBadge(age).icon}</span><span>${ageBadge(age).text}<small>${ages}</small></span></button>`).join('')}
              </div>
              <div class="settings-choice" role="group" aria-label="${GAMES_TEXT.players}">
                ${([1, 2] as const).map((count) => `<button class="settings-pick" data-filter-players="${count}" data-dwell aria-pressed="${count === filterPlayers}">
                  <span class="settings-icon" aria-hidden="true">${PLAYER_BADGES[count].icon}</span>${playersText(count)}</button>`).join('')}
              </div>` : ''}
            <p class="settings-note">${filter ? GAMES_TEXT.filterOn : GAMES_TEXT.filterOff}</p>
          `)}
          ${section('players', 'Players', `
            <button class="settings-pick settings-player" data-action="players" data-dwell style="--profile: ${player.color}">
              <span class="profile-dot" aria-hidden="true"></span><span>Player: ${player.name}<small>Change player</small></span></button>
          `)}
        </div>
      </div>
    `
    // Art that cannot load (offline before the first visit): no picture, the label stays
    for (const img of this.root.querySelectorAll<HTMLImageElement>('img.settings-art')) {
      img.addEventListener('error', () => img.remove(), { once: true })
    }
  }

  private click(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLButtonElement>('button')
    if (!button || !this.root.contains(button)) return
    const { audio, voice } = this.actions
    // A tap: sound may start here (iOS)
    voice.unlock()
    const data = button.dataset
    if (data.display) {
      const mode = data.display as DisplayMode
      setDisplayMode(mode)
      audio.playCatch()
      void voice.say(SAY_MODE[mode], { interrupt: true })
    } else if (data.costume) {
      setCostume(data.costume as Costume)
      audio.playCatch()
    } else if (data.camera) {
      settings.set({ camera: data.camera as CameraFacing })
    } else if (data.level) {
      this.actions.setLevel(Number(data.level) as Level)
    } else if (data.filterAge) {
      settings.set({ filterAge: Number(data.filterAge) as GameAge })
    } else if (data.filterPlayers) {
      settings.set({ filterPlayers: data.filterPlayers === '2' ? 2 : 1 })
    } else {
      switch (data.action) {
        case 'room':
          this.stop()
          this.actions.roomSetup()
          return
        case 'players':
          this.stop()
          this.actions.players()
          return
        case 'sound':
          this.actions.toggleSound()
          break
        case 'voice-on':
          voice.setEnabled(!voice.enabled)
          void voice.say(SAY_VOICE_ON, { interrupt: true })
          break
        case 'music':
          settings.set({ music: stepVolume(settings.get().music + Number(data.step) / VOLUME_STEPS) })
          this.playMusicSample()
          break
        case 'voice':
          settings.set({ voice: stepVolume(settings.get().voice + Number(data.step) / VOLUME_STEPS) })
          void voice.say(SAY_LOUD, { interrupt: true })
          break
        case 'mirror':
          settings.set({ mirror: !settings.get().mirror })
          break
        case 'filter':
          settings.set({ filter: !settings.get().filter })
          break
        case 'lite':
          setLite(!liteOn())
          break
        default:
          return
      }
    }
    this.render()
  }

  /** A short bit of the game music at the new volume. */
  private playMusicSample(): void {
    const { audio } = this.actions
    if (audio.muted) return
    clearTimeout(this.musicTimer)
    audio.startMusic()
    this.musicTimer = window.setTimeout(() => this.stop(), MUSIC_SAMPLE_MS)
  }

  /** Stops the music sample; the screen closes or opens another screen. */
  stop(): void {
    clearTimeout(this.musicTimer)
    this.actions.audio.stopMusic()
  }
}

function currentCostume(): Costume {
  return COSTUMES.find((costume) => costumeInfo(costume) === costumeInfo()) ?? 'none'
}

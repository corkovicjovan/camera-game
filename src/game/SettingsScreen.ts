import type { AudioManager } from '../audio/AudioManager'
import type { Voice } from '../audio/Voice'
import { hasTwoCameras } from '../camera/CameraManager'
import type { Costume } from '../renderer/avatar'
import { costumeInfo, DISPLAY_MODES, displayInfo, displayMode, setCostume, setDisplayMode, type DisplayMode } from '../renderer/player'
import { liteAutoReason, liteOn, setLite } from '../vision/lite'
import { partyAvailable } from '../vision/party'
import { deviceAsksCalm } from './access'
import type { GameAge } from '../modes/types'
import { artUrl } from './art'
import { LEVEL_INFO, type Level } from './level'
import { ageBadge, FILTER_AGES, PLAYER_BADGES, playersText } from './menuGroups'
import {
  settings, SHIRT_COLORS, SHIRT_PATTERNS, stepVolume, VOLUME_STEPS, type CameraFacing, type ShirtColor, type ShirtPattern
} from './settings'
import { lang, LANGS, setLang, t, type Lang } from '../i18n'

/**
 * The Settings screen, opened from the one Settings button on the menu. Seven sections with a
 * picture or an icon each: Language, Look, Sound, Camera, Games (difficulty, menu filter and
 * Party mode on a device that can run it, see vision/party),
 * Play your way (seated play, calm effects, bigger text and the "For parents" screen, see
 * game/access) and Players. Every choice applies at once and is saved.
 * The buttons are big and carry `data-dwell`, so a held hand can press them too. The shell's
 * Back button (nav.ts) closes it.
 */

export const SAY_MODE: Record<DisplayMode, string> = { camera: 'Camera mode!', shadow: 'Shadow mode!', avatar: 'Avatar mode!' }
const SAY_SETTINGS = 'Here you can change how the game looks and sounds.'
const SAY_LOUD = 'Is this loud enough?'
const SAY_VOICE_ON = 'Voice on!'
/** The music plays this long after a press on its volume, so the player hears the new level. */
const MUSIC_SAMPLE_MS = 1600
/** Who made the music, and the license of each file. */
const MUSIC_CREDITS_URL = 'https://github.com/corkovicjovan/camera-game/blob/main/MUSIC-CREDITS.md'

const SECTION_ART = {
  look: 'settings/section-look.webp',
  sound: 'settings/section-sound.webp',
  camera: 'settings/section-camera.webp',
  players: 'settings/section-players.webp'
}
/** Sections without a picture in public/art show this emoji instead. */
const SECTION_ICON = { language: '🌐', games: '🎮', access: '♿' }

/** Each language by its own name, so a player finds it in any language. */
const LANG_NAMES: Record<Lang, { icon: string; name: string }> = {
  en: { icon: '🇬🇧', name: 'English' }, // i18n-ignore: the name of the language itself
  sr: { icon: '🇷🇸', name: 'Srpski' } // i18n-ignore
}
/** The costume pictures of the Avatar robot (public/art/costumes); "none" shows its emoji. */
const COSTUMES: readonly Costume[] = ['none', 'cape', 'cat-ears', 'crown', 'helmet']
const SHIRT_ICONS: Record<ShirtPattern, string> = { plain: '👕', stars: '⭐', stripes: '🦓', rainbow: '🌈' }

/**
 * "Paint my shirt" and "Team shirts" of the Camera look (segmentation/clothes): the switches,
 * and while the paint is on, a big round button per color (none for the rainbow) and one per
 * pattern.
 */
function shirtChoices(): string {
  const { shirt, shirtColor, shirtPattern, teamShirts } = settings.get()
  const colors = (Object.keys(SHIRT_COLORS) as ShirtColor[]).map((color) => {
    const name = t(`color.${color}`)
    return `<button class="settings-pick" data-shirt-color="${color}" data-dwell aria-pressed="${color === shirtColor}" aria-label="${name}" title="${name}">
      <span class="profile-dot" style="--profile: ${SHIRT_COLORS[color]}; width: 34px; height: 34px" aria-hidden="true"></span></button>`
  }).join('')
  const patterns = SHIRT_PATTERNS.map((pattern) => `<button class="settings-pick" data-shirt-pattern="${pattern}" data-dwell aria-pressed="${pattern === shirtPattern}">
    <span class="settings-icon" aria-hidden="true">${SHIRT_ICONS[pattern]}</span>${t(`shirt.${pattern}`)}</button>`).join('') // i18n-ignore: a text key
  return `
    ${toggle('shirt', shirt, '👕', t('settings.shirt'))}
    ${shirt ? `
      <div class="settings-choice level-choice" role="group" aria-label="${t('settings.shirtPattern')}">${patterns}</div>
      ${shirtPattern === 'rainbow' ? '' : `<div class="settings-choice" role="group" aria-label="${t('settings.shirtColor')}">${colors}</div>`}` : ''}
    ${toggle('team-shirts', teamShirts, '🎽', t('settings.teamShirts'))}
    <p class="settings-note">${t('settings.shirtNote')}</p>`
}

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
  /** Opens the "For parents" screen (ParentsScreen.ts); it comes back to Settings. */
  parents(): void
  /** Mutes or unmutes, and saves it. */
  toggleSound(): void
  roomSetup(): void
}

/** The three display modes as big picture buttons; Settings and the quick panel use them. */
export function lookTiles(): string {
  const current = displayMode()
  return DISPLAY_MODES.map((mode) => {
    const { label, art } = displayInfo(mode)
    return `<button class="look-tile" data-display="${mode}" data-dwell aria-pressed="${mode === current}">
      <img class="settings-art" src="${artUrl(art)}" alt=""><span class="look-label">${label}</span></button>`
  }).join('')
}

/** A switch with a picture and an "on" or "off" text, pressed state in aria-pressed. */
function toggle(action: string, on: boolean, icon: string, label: string): string {
  return `<button class="settings-toggle" data-action="${action}" data-dwell aria-pressed="${on}">
    <span class="settings-icon" aria-hidden="true">${icon}</span><span>${label}</span><b>${on ? t('settings.on') : t('settings.off')}</b></button>`
}

function volume(kind: 'music' | 'voice', value: number, icon: string, label: string): string {
  const step = Math.round(value * VOLUME_STEPS)
  const pips = Array.from({ length: VOLUME_STEPS }, (_, i) => `<i class="${i < step ? 'on' : ''}"></i>`).join('')
  return `<div class="settings-volume" role="group" aria-label="${t('settings.volume', { label })}">
    <span class="settings-volume-label"><span class="settings-icon" aria-hidden="true">${icon}</span>${label}</span>
    <button class="volume-step" data-action="${kind}" data-step="-1" data-dwell aria-label="${t('settings.quieter', { label })}"${step === 0 ? ' disabled' : ''}>−</button>
    <span class="volume-pips" role="meter" aria-label="${t('settings.volume', { label })}" aria-valuemin="0" aria-valuemax="${VOLUME_STEPS}" aria-valuenow="${step}">${pips}</span>
    <button class="volume-step" data-action="${kind}" data-step="1" data-dwell aria-label="${t('settings.louder', { label })}"${step === VOLUME_STEPS ? ' disabled' : ''}>+</button>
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
  /** The music plays because of a press on its volume, and stops after MUSIC_SAMPLE_MS. */
  private sampling = false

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
    const { music, voice: voiceVolume, camera, mirror, filter, filterAge, filterPlayers, seated, calm, bigText, party } = settings.get()
    const deviceCalm = deviceAsksCalm()
    const avatar = displayMode() === 'avatar'
    const cameraLook = displayMode() === 'camera'
    const costumes = COSTUMES.map((costume) => {
      const { icon, label } = costumeInfo(costume)
      const picture = costume === 'none'
        ? `<span class="costume-icon" aria-hidden="true">${icon}</span>`
        : `<img class="settings-art costume-art" src="${artUrl(`costumes/${costume}.webp`)}" alt="">`
      return `<button class="costume-chip" data-costume="${costume}" data-dwell aria-pressed="${costume === currentCostume()}"
        aria-label="${label}" title="${label}">${picture}<span class="costume-label">${label}</span></button>`
    }).join('')
    const cameras: [CameraFacing, string, string][] = [['front', '🤳', t('settings.front')], ['back', '📷', t('settings.back')]]
    const reason = liteAutoReason()
    const player = this.actions.player()

    this.root.innerHTML = `
      <div class="settings">
        <header class="settings-head">
          <h1 class="title settings-title">${t('settings.title')}</h1>
        </header>
        <div class="settings-sections">
          ${section('language', t('settings.language'), `
            <div class="settings-choice" role="group" aria-labelledby="settings-language">
              ${LANGS.map((code) => `<button class="settings-pick" data-lang="${code}" data-dwell aria-pressed="${code === lang()}" lang="${code}">
                <span class="settings-icon" aria-hidden="true">${LANG_NAMES[code].icon}</span>${LANG_NAMES[code].name}</button>`).join('')}
            </div>
          `)}
          ${section('look', t('settings.look'), `
            <p class="settings-note">${t('settings.lookNote')}</p>
            <div class="look-tiles">${lookTiles()}</div>
            ${avatar ? `<p class="settings-sub">${t('settings.costume')}</p><div class="costume-chips">${costumes}</div>` : ''}
            ${cameraLook ? shirtChoices() : ''}
          `)}
          ${section('sound', t('settings.sound'), `
            ${toggle('sound', !audio.muted, audio.muted ? '🔇' : '🔊', t('settings.sound'))}
            ${volume('music', music, '🎵', t('settings.music'))}
            ${voice.available ? `
              ${toggle('voice-on', voice.enabled, voice.enabled ? '🗣️' : '🤫', t('settings.voiceCoach'))}
              ${volume('voice', voiceVolume, '🗣️', t('settings.voice'))}
              ${lang() === 'en' ? '' : `<p class="settings-note">${t('settings.voiceNote')}</p>`}` : ''}
            <p class="settings-note settings-credits">${t('settings.musicBy')}
              <a href="${MUSIC_CREDITS_URL}" target="_blank" rel="noopener">${t('settings.musicCredits')}</a></p>
          `)}
          ${section('camera', t('settings.camera'), `
            ${this.twoCameras ? `<div class="settings-choice" role="group" aria-label="${t('settings.whichCamera')}">
              ${cameras.map(([facing, icon, label]) => `<button class="settings-pick" data-camera="${facing}" data-dwell aria-pressed="${facing === camera}">
                <span class="settings-icon" aria-hidden="true">${icon}</span>${label}</button>`).join('')}
            </div>` : ''}
            ${toggle('mirror', mirror, '↔️', t('settings.mirror'))}
            <p class="settings-note">${mirror ? t('settings.mirrorOn') : t('settings.mirrorOff')}</p>
            ${toggle('lite', liteOn(), '🐢', t('lite.toggle'))}
            <p class="settings-note">${reason ? t('lite.auto', { reason }) : t('settings.liteNote')}</p>
            <button class="settings-pick settings-room" data-action="room" data-dwell><span class="settings-icon" aria-hidden="true">📐</span>${t('settings.room')}</button>
          `)}
          ${section('games', t('settings.games'), `
            <p class="settings-sub" id="settings-difficulty">${t('settings.difficulty')}</p>
            <div class="settings-choice level-choice" role="group" aria-labelledby="settings-difficulty">
              ${LEVEL_INFO.map(({ icon, name, hint }, i) => `<button class="settings-pick" data-level="${i}" data-dwell aria-pressed="${i === this.actions.level()}">
                <span class="settings-icon" aria-hidden="true">${icon}</span><span>${name}<small>${hint}</small></span></button>`).join('')}
            </div>
            <p class="settings-note">${t('level.note')}</p>
            <p class="settings-sub">${t('settings.filter')}</p>
            ${toggle('filter', filter, '🔎', t('settings.filterToggle'))}
            ${filter ? `
              <div class="settings-choice level-choice" role="group" aria-label="${t('settings.age')}">
                ${FILTER_AGES.map(({ age, ages }) => `<button class="settings-pick" data-filter-age="${age}" data-dwell aria-pressed="${age === filterAge}">
                  <span class="settings-icon" aria-hidden="true">${ageBadge(age).icon}</span><span>${ageBadge(age).text}<small>${ages}</small></span></button>`).join('')}
              </div>
              <div class="settings-choice" role="group" aria-label="${t('settings.players')}">
                ${([1, 2] as const).map((count) => `<button class="settings-pick" data-filter-players="${count}" data-dwell aria-pressed="${count === filterPlayers}">
                  <span class="settings-icon" aria-hidden="true">${PLAYER_BADGES[count].icon}</span>${playersText(count)}</button>`).join('')}
              </div>` : ''}
            <p class="settings-note">${filter ? t('settings.filterOn') : t('settings.filterOff')}</p>
            ${partyAvailable() ? `
              ${toggle('party', party, '🎉', t('settings.party'))}
              ${party ? `<p class="settings-note">${t('settings.partyOn')}</p>` : ''}` : ''}
          `)}
          ${section('access', t('settings.access'), `
            ${toggle('seated', seated, '🪑', t('settings.seated'))}
            <p class="settings-note">${seated ? t('settings.seatedOn') : t('settings.seatedOff')}</p>
            ${toggle('calm', calm || deviceCalm, '🌙', t('settings.calm'))}
            <p class="settings-note">${deviceCalm ? t('settings.calmDevice') : t('settings.calmNote')}</p>
            ${toggle('big-text', bigText, '🔠', t('settings.bigText'))}
            <p class="settings-note">${t('settings.bigTextNote')}</p>
            <button class="settings-pick settings-parents" data-action="parents" data-dwell><span class="settings-icon" aria-hidden="true">👪</span>${t('settings.parents')}</button>
          `)}
          ${section('players', t('settings.players'), `
            <button class="settings-pick settings-player" data-action="players" data-dwell style="--profile: ${player.color}">
              <span class="profile-dot" aria-hidden="true"></span><span>${t('settings.player', { name: player.name })}<small>${t('settings.changePlayer')}</small></span></button>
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
    if (data.lang) {
      // The whole page changes its text at once (Game listens to the change too)
      setLang(data.lang as Lang)
    } else if (data.display) {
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
    } else if (data.shirtColor) {
      settings.set({ shirtColor: data.shirtColor as ShirtColor })
      audio.playCatch()
    } else if (data.shirtPattern) {
      settings.set({ shirtPattern: data.shirtPattern as ShirtPattern })
      audio.playCatch()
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
        case 'parents':
          this.stop()
          this.actions.parents()
          return
        case 'seated':
          settings.set({ seated: !settings.get().seated })
          break
        case 'calm':
          // The device setting keeps calm effects on; the switch then cannot turn them off
          if (!deviceAsksCalm()) settings.set({ calm: !settings.get().calm })
          break
        case 'big-text':
          settings.set({ bigText: !settings.get().bigText })
          break
        case 'shirt':
          settings.set({ shirt: !settings.get().shirt })
          break
        case 'team-shirts':
          settings.set({ teamShirts: !settings.get().teamShirts })
          break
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
        case 'party':
          settings.set({ party: !settings.get().party })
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

  /**
   * A short bit of the music at the new volume. When the menu music plays, the new volume
   * applies to it, and it goes on.
   */
  private playMusicSample(): void {
    const { audio } = this.actions
    if (audio.muted || (audio.musicPlaying && !this.sampling)) return
    clearTimeout(this.musicTimer)
    this.sampling = true
    audio.startMusic()
    this.musicTimer = window.setTimeout(() => this.stop(), MUSIC_SAMPLE_MS)
  }

  /** Stops the music sample; the screen closes or opens another screen. */
  stop(): void {
    clearTimeout(this.musicTimer)
    if (!this.sampling) return
    this.sampling = false
    this.actions.audio.stopMusic()
  }
}

function currentCostume(): Costume {
  return COSTUMES.find((costume) => costumeInfo(costume) === costumeInfo()) ?? 'none'
}

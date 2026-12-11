import { AudioManager } from '../audio/AudioManager'
import { Voice } from '../audio/Voice'
import { CameraError } from '../camera/CameraManager'
import { loadMode, MODES } from '../modes'
import type { GameFrame, ModeInfo, ModeInstance, RoundResult } from '../modes/types'
import type { PoseFrame, TrackedPerson } from '../pose/PoseDetector'
import { PlayerSlots } from '../pose/players'
import { artUrl, cardArtUrl, preloadArt } from './art'
import { coverRect } from '../renderer/body'
import { fitCanvas, getGameContext, NO_INSETS, ResolutionGovernor, type Viewport } from '../renderer/canvas'
import { updateAvatars } from '../renderer/avatar'
import {
  costumeInfo, DISPLAY_MODES, displayInfo, displayMode, displayShowsCamera, nextCostume, nextDisplayMode, setCostume, setDisplayMode,
  type DisplayMode
} from '../renderer/player'
import { loadSprites, spriteUrl } from '../renderer/sprites'
import { checkForUpdate, startUpdates, swapIfIdle } from '../updates'
import { CameraVision } from '../vision/CameraVision'
import { SimVision } from '../vision/SimVision'
import type { VisionNeeds, VisionSource } from '../vision/VisionSource'
import { CalibrationWizard } from './CalibrationWizard'
import { challengeFor, challengeMet, challengeText, dayKey } from './daily'
import { ProfilePanel } from './ProfilePanel'
import { displayName, escapeHtml, Profiles, ShapeLook, welcomeLine } from './profiles'
import { MEDALS, quitStars, stickerBookHtml } from './stickers'
import { bestKey, LEVEL_INFO, loadLevel, saveLevel, type Level } from './level'
import { menuRows } from './menuGroups'
import {
  enterFullscreen, isPhone, isPortrait, isStandalone, loadSetting, platform, releaseOrientation, saveSetting, ScreenWake, type Platform
} from './device'
import { drawFindGuide } from './FindGuide'
import { HandsFree } from './HandsFree'
import { PersistenceManager } from './PersistenceManager'
import { RoomSetup } from './RoomSetup'
import type { GamePhase } from './types'

/** Before play: wait until the camera sees the players, calibrate them if the game reads
 *  body sizes, then count down 3-2-1. `paused`: the pause panel shows. */
type Stage = 'find' | 'calibrate' | 'countdown' | 'play' | 'paused' | 'over'

/**
 * Which buttons the bottom bar shows: `menu` Room, Voice and sound on a solid bar; `game`
 * Back and sound; `play` Back, Pause and sound; `plain` sound only; `none` no bar (Room
 * setup has its own buttons).
 */
type BarScreen = 'menu' | 'game' | 'play' | 'plain' | 'none'

const COUNT_MS = 800
const GO_MS = 700
/** Show the "come back" hint after the players have been out of view this long. */
const LOST_MS = 1500
/** The voice repeats the "find the players" and "come back" hints this often while they apply. */
const FIND_REPEAT_MS = 12000
const LOST_REPEAT_MS = 8000
/** The voice says the find hint once nobody has been seen for this long. */
const FIND_SPEAK_MS = 1000
/**
 * A camera that has not started after this time shows the error panel with "Try again".
 * While the browser still asks for the permission, the game waits longer.
 */
const CAMERA_WAIT_MS = 10000

const MUTE_KEY = 'camera-game-muted'
/** Set once the camera started: the camera card is not needed again. */
const CAMERA_KEY = 'camera-game-camera'
/** Set once the phone setup guide showed; it shows by itself only the first time. */
const GUIDE_KEY = 'camera-game-guide'
/** The games played last, newest first: the short list of the hands-free game picker. */
const RECENT_KEY = 'camera-game-recent'
const PICKER_GAMES = 4
/** `D` shows the debug boxes only in development or with `?debug` in the URL. */
const DEBUG_KEY = import.meta.env.DEV || new URLSearchParams(location.search).has('debug')
/** With nobody in the picture this long, the hint says so. */
const NOBODY_MS = 2500
/** The camera picture shows this faded behind the scene while the game looks for the players. */
const FIND_CAMERA_ALPHA = 0.35

const FIND_HINTS: Record<1 | 2, string> = {
  1: 'Step back until the camera can see you',
  2: 'Two players: stand side by side so the camera sees you both'
}
const COUNT_WORDS = ['Go!', 'One', 'Two', 'Three']
const SAY_ROTATE = 'Turn your phone sideways, so you both fit!'
const SAY_CAMERA = 'Ask a grown-up to tap the green button.'
const SAY_BLOCKED = 'The camera is blocked. Ask a grown-up for help.'
const SAY_HANDS_UP = 'Hands up to play again!'
const SAY_PAUSED = 'Paused. Hold your hand on a button.'
const SAY_PICK = 'Pick a game. Hold your hand on it.'
const SAY_DISPLAY = 'Do you want to see yourself, a shadow, or a robot?'
const SAY_MODE: Record<DisplayMode, string> = { camera: 'Camera mode!', shadow: 'Shadow mode!', avatar: 'Avatar mode!' }
const SAY_DAILY = 'You did today’s challenge!'
const SAY_STICKER = 'New sticker!'
const SAY_BOOK = 'Your sticker book!'
const SAY_WHO = 'Who is playing?'
/** The "Welcome back" banner shows this long. */
const TOAST_MS = 3000
/** The display mode key of renderer/player; unset until the player picked a mode once. */
const DISPLAY_KEY = 'camera-game-display'
const NOBODY_HINT = 'I can’t see you yet. Stand in front of the camera.'
/**
 * When a game could not load, the page reloads once to get the newest version. Another
 * failure within this time shows the error panel, so a page never reloads in a loop.
 */
const RELOAD_GUARD_MS = 60_000
const RELOAD_KEY = 'camera-game-load-reload'

/** How to allow the camera again after a "Block", per system. */
const ALLOW_STEPS: Record<Platform, string> = {
  ios: 'Tap <b>aA</b> in the address bar, then <b>Website Settings</b>, then <b>Camera</b>, then <b>Allow</b>.',
  android: 'Tap the icon left of the address, then <b>Permissions</b>, then <b>Camera</b>, then <b>Allow</b>.',
  other: 'Click the camera icon in the address bar, then <b>Allow</b>.'
}

/** A phone that turns from portrait to landscape. */
const ROTATE_ART = `
  <svg class="rotate-art" viewBox="0 0 120 120" aria-hidden="true">
    <g class="rotate-phone">
      <rect x="38" y="18" width="44" height="84" rx="9" fill="white" stroke="currentColor" stroke-width="6"/>
      <circle cx="60" cy="92" r="4" fill="currentColor"/>
    </g>
    <path d="M100 44a44 44 0 0 0-26-30" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>
    <path d="M70 8l6 8-9 4" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
`

/** True at most once per RELOAD_GUARD_MS in this tab; it notes the reload. */
function mayReload(): boolean {
  try {
    if (Date.now() - (Number(sessionStorage.getItem(RELOAD_KEY)) || 0) < RELOAD_GUARD_MS) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
    return true
  } catch {
    // No sessionStorage: never reload, so the page cannot reload in a loop
    return false
  }
}

/** A score as the menu and the game-over panel show it: race times as "38.4 s". */
function showScore(mode: ModeInfo, score: number): string {
  return mode.scoreIsTime ? `${score.toFixed(1)} s` : String(score)
}

/** Pictures of the error, update and win screens (public/art/screens). */
const SCREEN_ART = {
  cameraBlocked: 'screens/state-camera-blocked.webp',
  offline: 'screens/state-offline.webp',
  newVersion: 'screens/state-new-version.webp',
  winBurst: 'screens/win-burst.webp',
  /** A phone upright at waist height and footprints two steps away: the phone setup guide. */
  onboarding: 'screens/onboarding-phone.webp'
}
/** Joins short texts into sentences for the voice: "Game over" + "Great try!" -> "Game over. Great try!" */
function sentences(...parts: string[]): string {
  return parts.map((s) => (/[.!?]$/.test(s) ? s : `${s}.`)).join(' ')
}

export class Game {
  private canvas!: HTMLCanvasElement
  private vision!: VisionSource
  private sim = false
  private audio = new AudioManager()
  private voice = new Voice(this.audio)
  private readonly profiles = new Profiles()
  /** Best scores and stickers of the profile who plays. */
  private readonly persistence = new PersistenceManager(this.profiles.statsKey())
  /** Learns the body shape of a single player while a game waits for the start, see profiles.ts. */
  private look: ShapeLook | null = null
  /** Profiles that the voice welcomed in this visit: once each. */
  private readonly welcomed = new Set<string>()
  /** The lines before the first countdown (how to play, welcome back); see speakFirst. */
  private introDone: Promise<void> = Promise.resolve()
  private toast!: HTMLDivElement
  private toastTimer = 0
  /** Age preset, see level.ts. */
  private level: Level = loadLevel()
  private readonly wake = new ScreenWake()
  private handsFree!: HandsFree
  /** The models load in the background while the menu shows; a game start waits for them. */
  private visionReady: Promise<void> = Promise.resolve()
  /** Part of the models loaded, 0-1; 1 when they are ready. */
  private loaded = 0
  private loadFailed = false
  /** What the camera looks for in the running game, to start it again after a turn of the phone. */
  private needs: VisionNeeds = { people: 0, hands: 0 }
  /** The camera started in a landscape shape. */
  private cameraWide = true
  private reopening = false
  private lastFrame: PoseFrame | null = null
  private lastPersonAt = -Infinity
  /** The voice reads the how-to line before the first countdown; the countdown waits for it. */
  private introPending = false
  /**
   * Counts game starts and the ways out of them (Back, an error). A start that awaits the camera
   * or a card checks it afterwards, and stops when the player has gone elsewhere meanwhile.
   */
  private run = 0
  /** Ends the wait for a card (turn the phone, allow the camera) when the player goes back. */
  private endCardWait: (() => void) | null = null

  /** One instance per game, made at its first start, once its code and sprites have loaded. */
  private readonly instances = new Map<string, Promise<ModeInstance>>()
  private mode: ModeInfo = MODES[0]
  private game: ModeInstance | null = null

  private phase: GamePhase = 'LOADING'
  private stage: Stage = 'find'
  private countdownStart = 0
  private lastCount = 0
  private playStart = 0
  private lastPoseAt = -Infinity
  private animationId: number | null = null
  private lastFrameTime = 0
  private showDebug = false
  private readonly resolution = new ResolutionGovernor()
  private view: Viewport = { width: 0, height: 0, dpr: 1, safe: NO_INSETS }
  /** The view each game last sized its layers for; a game is sized only when it is played. */
  private readonly sizedFor = new Map<ModeInstance, Viewport>()
  private isPaused = false
  private setup: RoomSetup | null = null
  private wizard: CalibrationWizard | null = null
  /** The game reads body sizes and has not had them since it was started from the menu. */
  private needCalibration = false
  /** Which person is which player, see pose/players. */
  private readonly slots = new PlayerSlots()

  private app!: HTMLElement
  private overlay!: HTMLDivElement
  private hint!: HTMLDivElement
  private hintText = ''
  private bar!: HTMLDivElement
  private soundButton!: HTMLButtonElement
  private backButton!: HTMLButtonElement
  private voiceButton: HTMLButtonElement | null = null
  private displayButton!: HTMLButtonElement
  private costumeButton!: HTMLButtonElement
  /** Big buttons in the top corners that switch the display mode, by hand or by touch. */
  private modeTargets!: HTMLDivElement

  async init(): Promise<void> {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement
    const video = document.getElementById('camera-video') as HTMLVideoElement
    if (!this.canvas || !video) {
      throw new Error('Required elements not found')
    }

    if (loadSetting(MUTE_KEY) === 'on') this.audio.setMuted(true)
    this.createDom()
    this.sim = new URLSearchParams(location.search).has('sim')
    this.vision = this.sim ? new SimVision() : new CameraVision(video)
    // A new version reloads the page only on the menu, never during a game
    startUpdates({
      canSwap: () => this.phase === 'READY' && !this.setup,
      beforeSwap: () => this.showUpdating()
    })

    window.addEventListener('keydown', (e) => this.handleKey(e))

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause()
      } else {
        this.resume()
      }
    })

    this.showLoading()

    // The menu needs no game code. The models (about 8 MB on the first start) load
    // meanwhile; the menu shows their progress, and a game start waits for them.
    this.visionReady = this.vision.init((part) => this.showProgress(part * 0.95))
    this.visionReady.then(() => this.showProgress(1), (error) => {
      console.error('Model load error:', error)
      this.loadFailed = true
      this.showProgress(this.loaded)
    })

    window.addEventListener('resize', () => this.handleResize())
    this.handleResize()
    this.showModeSelect()
    // First start on a phone: how to set it up
    if (isPhone() && loadSetting(GUIDE_KEY) === null) this.showSetupGuide()
  }

  private showLoadError(): void {
    this.showError('The games could not load. Check the internet connection, then reload the page.', () => location.reload(), true)
  }

  /**
   * The code and the sprites of a game; its instance is made at its first start. A failed
   * load is forgotten, so the next start tries again.
   */
  private loadGame(mode: ModeInfo): Promise<ModeInstance> {
    let game = this.instances.get(mode.id)
    if (game) return game
    const ctx = getGameContext(this.canvas)
    const shell = this
    game = Promise.all([loadMode(mode), loadSprites(mode.sprites)]).then(([definition]) => definition.create({
      ctx,
      audio: this.audio,
      voice: this.voice,
      body: this.vision.layers,
      cameraAspect: () => this.vision.aspect,
      get level() { return shell.level },
      best: () => this.persistence.getBest(this.bestKey(mode))
    }))
    this.instances.set(mode.id, game)
    game.catch(() => this.instances.delete(mode.id))
    return game
  }

  /**
   * A game could not load. After a deploy, a tab that still runs the old version asks for
   * old files that the new version removed: a reload on the menu gets the new version. It
   * reloads once only; offline without the service worker it shows the error panel.
   */
  private gameLoadFailed(error: unknown, again: () => void): void {
    console.error('Game load error:', error)
    // Offline, the service worker still has the new version
    const controlled = 'serviceWorker' in navigator && navigator.serviceWorker.controller !== null
    if ((navigator.onLine || controlled) && mayReload()) {
      this.goToModeSelect()
      this.showUpdating()
      setTimeout(() => location.reload(), 1000)
      return
    }
    this.showError('This game could not load. Check the internet connection, then try again.', again)
  }

  /** Updates the model progress on the menu and on the start screen. */
  private showProgress(part: number): void {
    this.loaded = part
    const percent = Math.round(part * 100)
    const pill = this.overlay.querySelector<HTMLElement>('.ready-pill')
    if (pill) {
      pill.textContent = this.loadFailed ? 'The games could not load. Check the internet.' : `Getting the games ready… ${percent} %`
      pill.classList.toggle('hidden', part >= 1 && !this.loadFailed)
    }
    this.overlay.querySelector<HTMLElement>('.progress i')?.style.setProperty('width', `${percent}%`)
    const text = this.overlay.querySelector('.progress-text')
    if (text) text.textContent = `Getting ready… ${percent} %`
  }

  /** Waits for the models, with a progress bar on the start screen. False when they failed. */
  private async modelsReady(run: number): Promise<boolean> {
    if (this.loaded < 1 && !this.loadFailed) {
      this.overlay.querySelector('.loading-text')?.insertAdjacentHTML('beforebegin', `
        <div class="progress" role="progressbar" aria-label="Loading the games"><i></i></div>
        <p class="progress-text"></p>
      `)
      this.showProgress(this.loaded)
    }
    try {
      await this.visionReady
    } catch {
      if (run === this.run) this.showLoadError()
      return false
    }
    this.overlay.querySelector('.progress')?.remove()
    this.overlay.querySelector('.progress-text')?.remove()
    return run === this.run
  }

  /** M mutes, Escape goes back, Enter plays again; D shows the debug boxes in development. */
  private handleKey(e: KeyboardEvent): void {
    // A grown-up types a player name: its letters are no shortcuts
    if (e.target instanceof HTMLInputElement) {
      if (e.key === 'Enter') this.overlay.querySelector<HTMLButtonElement>('.play-again-button')?.click()
      return
    }
    if (DEBUG_KEY && (e.key === 'd' || e.key === 'D')) this.showDebug = !this.showDebug
    if (e.key === 'm' || e.key === 'M') this.toggleSound()
    if (e.key === 'Escape' && (this.bar.dataset.screen === 'game' || this.bar.dataset.screen === 'play')) this.goToModeSelect()
    if ((e.key === 'p' || e.key === 'P') && this.bar.dataset.screen === 'play') this.pauseGame()
    // A focused button already takes Enter itself
    if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) {
      this.overlay.querySelector<HTMLButtonElement>('.play-again-button')?.click()
    }
  }

  private createDom(): void {
    const app = this.app = document.getElementById('app')!

    this.hint = document.createElement('div')
    this.hint.className = 'hint'
    app.appendChild(this.hint)

    this.overlay = document.createElement('div')
    this.overlay.className = 'overlay'
    app.appendChild(this.overlay)

    // "Welcome back, Mia!" when the camera knows the player again
    this.toast = document.createElement('div')
    this.toast.className = 'toast'
    this.toast.setAttribute('role', 'status')
    app.appendChild(this.toast)

    // One bar at the bottom for the small buttons, inside the safe area of the screen
    this.bar = document.createElement('div')
    this.bar.className = 'bar'
    this.bar.innerHTML = `
      <button class="corner-button back-button">← Back</button>
      <button class="corner-button pause-button" aria-label="Pause">⏸</button>
      <button class="corner-button camera-button" aria-label="Room setup: camera zoom">📷<span class="tool-label"> Room</span></button>
      <button class="corner-button display-button"></button>
      <button class="corner-button costume-button"></button>
      <span class="bar-gap"></span>
      ${this.voice.available ? '<button class="corner-button voice-button"></button>' : ''}
      <button class="corner-button sound-toggle"></button>
    `
    app.appendChild(this.bar)
    this.backButton = this.bar.querySelector('.back-button')!
    this.backButton.addEventListener('click', () => this.goToModeSelect())
    this.bar.querySelector('.pause-button')!.addEventListener('click', () => this.pauseGame())
    this.bar.querySelector('.camera-button')!.addEventListener('click', () => this.showRoomSetup())
    this.displayButton = this.bar.querySelector('.display-button')!
    this.displayButton.addEventListener('click', () => {
      setDisplayMode(nextDisplayMode())
      this.updateDisplayButton()
    })
    this.costumeButton = this.bar.querySelector('.costume-button')!
    this.costumeButton.addEventListener('click', () => {
      setCostume(nextCostume())
      this.updateDisplayButton()
    })
    this.updateDisplayButton()
    this.soundButton = this.bar.querySelector('.sound-toggle')!
    this.soundButton.addEventListener('click', () => this.toggleSound())
    this.updateSoundButton(this.audio.muted)
    this.voiceButton = this.bar.querySelector('.voice-button')
    this.voiceButton?.addEventListener('click', () => {
      this.voice.unlock()
      this.voice.setEnabled(!this.voice.enabled)
      this.updateVoiceButton()
      void this.voice.say('Voice on!', { interrupt: true })
    })
    this.updateVoiceButton()
    this.setBar('plain')
    // One target per display mode: the first in the top left corner, the next in the top right
    this.modeTargets = document.createElement('div')
    this.modeTargets.className = 'mode-targets hidden'
    this.modeTargets.innerHTML = DISPLAY_MODES.map((mode) => {
      const { icon, label } = displayInfo(mode)
      return `<button class="mode-target" data-display="${mode}" data-dwell aria-label="Show players as ${label}">
        <span class="mode-target-icon">${icon}</span><span>${label}</span></button>`
    }).join('')
    app.appendChild(this.modeTargets)
    for (const target of this.modeTargets.querySelectorAll<HTMLButtonElement>('.mode-target')) {
      target.addEventListener('click', () => this.chooseDisplay(target.dataset.display as DisplayMode))
    }
    this.handsFree = new HandsFree(app, (quarter) => {
      this.audio.tone(quarter === 4 ? 1320 : 660 + quarter * 110, { duration: 0.07, volume: 0.12, type: 'triangle' })
    })
  }

  private setBar(screen: BarScreen): void {
    this.bar.dataset.screen = screen
  }

  /** Where the best score of a game is saved: one best per level. */
  private bestKey(mode: ModeInfo): string {
    return bestKey(mode.id, this.level)
  }

  private toggleSound(): void {
    this.voice.unlock()
    const muted = this.audio.toggleMute()
    if (muted) this.voice.stop()
    saveSetting(MUTE_KEY, muted ? 'on' : 'off')
    this.updateSoundButton(muted)
  }

  private updateSoundButton(muted: boolean): void {
    this.soundButton.textContent = muted ? '🔇' : '🔊'
    this.soundButton.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off')
  }

  /**
   * Shows the current display mode; a press switches to the next one. The costume button
   * shows only in Avatar mode, the costume the robot wears; a press puts on the next one.
   */
  private updateDisplayButton(): void {
    const { icon, label } = displayInfo()
    this.displayButton.innerHTML = `${icon}<span class="tool-label"> ${label}</span>`
    this.displayButton.setAttribute('aria-label', `Players show as: ${label}. Switch to ${displayInfo(nextDisplayMode()).label}`)
    const costume = costumeInfo()
    this.costumeButton.hidden = displayMode() !== 'avatar'
    this.costumeButton.innerHTML = `${costume.icon}<span class="tool-label"> ${costume.label}</span>`
    this.costumeButton.setAttribute('aria-label', `Robot costume: ${costume.label}. Switch to ${costumeInfo(nextCostume()).label}`)
  }

  private updateVoiceButton(): void {
    const button = this.voiceButton
    if (!button) return
    const on = this.voice.enabled
    button.innerHTML = on ? '🗣️<span class="tool-label"> Voice on</span>' : '🤫<span class="tool-label"> Voice off</span>'
    button.setAttribute('aria-pressed', String(on))
    button.setAttribute('aria-label', on ? 'Voice coach is on. Turn it off' : 'Voice coach is off. Turn it on')
  }

  private showLoading(): void {
    this.phase = 'LOADING'
    this.setOverlay(`
      <img class="loading-art" src="${spriteUrl('star')}" alt="">
      <h1 class="title">Camera Games</h1>
      <p class="loading-text">Loading the games…</p>
    `)
  }

  /** Shown for a moment before the reload to a new version; LOADING keeps the menu from starting a game. */
  private showUpdating(): void {
    this.phase = 'LOADING'
    this.setOverlay(`
      <img class="state-art" src="${artUrl(SCREEN_ART.newVersion)}" data-fallback="${spriteUrl('star')}" alt="">
      <h1 class="title">New games!</h1>
      <p class="loading-text">Getting the newest version…</p>
    `)
  }

  private showModeSelect(): void {
    this.phase = 'READY'
    // A poster on the stage per game; 2-player games say so on the poster
    const card = (mode: ModeInfo): string => {
      const best = this.persistence.getBest(this.bestKey(mode))
      return `
        <button class="mode-card poster" data-mode="${mode.id}" data-dwell
          style="--card: ${mode.card.color}; --card-deep: ${mode.card.deep}; --card-ink: ${mode.card.ink ?? 'white'}">
          <span class="poster-art">${this.modeArt(mode, 'mode-art')}</span>
          <span class="mode-text">
            <span class="mode-name">${mode.title}</span>
            <span class="mode-desc">${mode.description}</span>
            ${best > 0 ? `<span class="mode-best">Best ${showScore(mode, best)}</span>` : ''}
          </span>
          ${mode.players === 2 ? '<span class="poster-badge">2 players</span>' : ''}
        </button>
      `
    }
    // One row per kind of game (menuGroups.ts). A row scrolls sideways when it is wider than the screen.
    const shelves = menuRows(MODES, this.level).map(({ group, games }) => `
      <section class="shelf" aria-labelledby="shelf-${group.id}">
        <h2 class="shelf-label" id="shelf-${group.id}"><span class="shelf-icon" aria-hidden="true">${group.icon}</span>${group.label}</h2>
        <div class="shelf-row">${games.map(card).join('')}</div>
      </section>
    `).join('')
    // Age preset: three pictures, so it needs no reading
    const levels = LEVEL_INFO.map(({ icon, name, ages }, i) => `
      <button class="level-button" data-level="${i}" data-dwell aria-pressed="${i === this.level}"
        aria-label="${name}, ages ${ages}" title="${name} (${ages})">
        <span class="level-icon">${icon}</span><span class="level-name">${name}</span>
      </button>`).join('')
    const profile = this.profiles.active
    this.setOverlay(`
      <div class="spotlights" aria-hidden="true"></div>
      <header class="marquee"><h1 class="title">Choose a game</h1></header>
      <div class="level-picker" role="group" aria-label="Who is playing?">${levels}</div>
      <div class="menu-extras">
        <button class="menu-pill profile-pill" data-dwell style="--profile: ${profile.color}" aria-label="Player: ${escapeHtml(displayName(profile))}. Change player">
          <span class="profile-dot"></span>${escapeHtml(displayName(profile))}
        </button>
        <button class="menu-pill stickers-button" data-dwell>⭐ Stickers</button>
        ${this.dailyCard()}
      </div>
      <p class="ready-pill hidden" role="status"></p>
      <div class="shelves">${shelves}</div>
      <p class="tip">Stand about two big steps back from the screen.</p>
      <button class="tip-button">📱 How to set up the phone</button>
    `, 'menu')
    this.setBar('menu')
    this.showProgress(this.loaded)

    for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('.level-button')) {
      button.addEventListener('click', () => {
        this.level = Number(button.dataset.level) as Level
        saveLevel(this.level)
        // The cards show the best of the new level
        this.showModeSelect()
      })
    }
    this.overlay.querySelector('.tip-button')!.addEventListener('click', () => this.showSetupGuide())
    this.overlay.querySelector('.profile-pill')!.addEventListener('click', () => this.showProfiles())
    this.overlay.querySelector('.stickers-button')!.addEventListener('click', () => this.openStickerBook())
    for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('.mode-card, .daily-card')) {
      button.addEventListener('click', () => {
        // Sound, the screen lock and fullscreen may only start in a user gesture (iOS,
        // Android): ask for them in the tap, before any await
        this.voice.unlock()
        this.wake.hold()
        const mode = MODES.find(m => m.id === button.dataset.mode)!
        if (isPhone()) enterFullscreen(mode.players === 2)
        void this.startGame(mode.id)
      })
    }
    // The error, update and win pictures go into the art cache now, so they also show offline later
    preloadArt(...Object.values(SCREEN_ART), ...MEDALS.filter(Boolean))
    swapIfIdle()
  }

  /** Today's challenge on the menu: a tap starts its game; a gold sticker once it is done. */
  private dailyCard(): string {
    const day = dayKey()
    const challenge = challengeFor(day, MODES.map((m) => m.id))
    const mode = challenge && MODES.find((m) => m.id === challenge.game)
    if (!challenge || !mode) return ''
    const done = this.persistence.dailyDone(day)
    return `
      <button class="daily-card${done ? ' done' : ''}" data-mode="${mode.id}" data-dwell
        style="--card: ${mode.card.color}; --card-deep: ${mode.card.deep}; --card-ink: ${mode.card.ink ?? 'white'}">
        ${this.modeArt(mode, 'daily-art')}
        <span class="daily-text">
          <span class="daily-label">${done ? 'Challenge done!' : 'Today’s challenge'}</span>
          <span class="daily-goal">${challengeText(challenge, this.level)}</span>
        </span>
        ${done ? `<img class="daily-medal" src="${artUrl(MEDALS[3])}" alt="Done">` : '<span class="daily-go" aria-hidden="true">▶</span>'}
      </button>
    `
  }

  /**
   * Today's challenge is for this game and the round meets it: it is marked done for the
   * profile who plays. True only the first time on a day.
   */
  private checkDaily(score: number, stars: number, detail: string): boolean {
    const day = dayKey()
    const challenge = challengeFor(day, MODES.map((m) => m.id))
    if (!challenge || challenge.game !== this.mode.id || this.persistence.dailyDone(day)) return false
    if (!challengeMet(challenge, this.level, score, stars, detail)) return false
    this.persistence.markDaily(day)
    return true
  }

  /** "Who is playing?" on the menu: pick a player, or a grown-up adds one. */
  private showProfiles(): void {
    if (this.phase !== 'READY') return
    this.voice.unlock()
    void this.voice.say(SAY_WHO, { interrupt: true })
    this.setOverlay('')
    new ProfilePanel(this.overlay, this.profiles, () => this.persistence.use(this.profiles.statsKey()), () => this.showModeSelect()).showList()
  }

  /**
   * The sticker book of the player who plays, for the current level. In a game (game-over
   * panel, game picker) a held hand or both hands up close it, and the panel from before
   * comes back as it was.
   */
  private openStickerBook(): void {
    const inGame = this.phase === 'PLAYING'
    if (!inGame && this.phase !== 'READY') return
    const saved = [...this.overlay.childNodes]
    const savedClass = this.overlay.className
    const savedBar = this.bar.dataset.screen as BarScreen
    const upButton = this.handsFree.handsUp
    const targets = !this.modeTargets.classList.contains('hidden')
    this.voice.unlock()
    void this.voice.say(SAY_BOOK, { interrupt: true })
    const modes = new Map(MODES.map((m) => [m.id, m]))
    this.setOverlay(stickerBookHtml({
      games: MODES,
      profile: this.profiles.active,
      level: this.level,
      medal: (id) => this.persistence.getMedal(bestKey(id, this.level)),
      art: (id) => this.modeArt(modes.get(id)!, 'book-art'),
      dailyCount: this.persistence.dailyCount
    }), 'book')
    this.overlay.classList.toggle('scrim', inGame)
    this.setBar(inGame ? 'game' : 'plain')
    this.showModeTargets(false)
    const close = this.overlay.querySelector<HTMLButtonElement>('.book-close')!
    close.addEventListener('click', () => {
      if (!inGame) {
        this.showModeSelect()
        return
      }
      this.overlay.replaceChildren(...saved)
      this.overlay.className = savedClass
      this.overlay.scrollTop = 0
      this.setBar(savedBar)
      this.handsFree.handsUp = upButton
      this.showModeTargets(targets)
    })
    if (inGame) this.handsFree.handsUp = close
  }

  /**
   * The camera knows the player by body shape: that profile plays now, and the first time in
   * this visit the voice welcomes them, by name when the name has a recording.
   */
  private recognize(shape: [number, number]): void {
    const before = this.profiles.active.id
    const profile = this.profiles.recognize(shape)
    if (!profile) return
    this.persistence.use(this.profiles.statsKey())
    if (profile.id === before && this.welcomed.has(profile.id)) return
    this.welcomed.add(profile.id)
    this.showToast(profile.name.trim() ? `Welcome back, ${profile.name.trim()}!` : 'Welcome back!', profile.color)
    this.speakFirst(this.run, () => this.voice.say(welcomeLine(profile)))
  }

  private showToast(text: string, color: string): void {
    this.toast.textContent = text
    this.toast.style.setProperty('--profile', color)
    this.toast.classList.add('visible')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('visible'), TOAST_MS)
  }

  /**
   * Speaks a line before the first countdown, after the lines already waiting: the countdown
   * starts only once all of them are said.
   */
  private speakFirst(run: number, line: () => Promise<void>): void {
    this.introPending = true
    const done = this.introDone.then(() => (run === this.run ? line() : undefined))
    this.introDone = done
    void done.then(() => {
      if (run === this.run && this.introDone === done) this.introPending = false
    })
  }

  /** The card picture of a game; the Blender sprite for a game without one, or when it cannot load. */
  private modeArt(mode: ModeInfo, className: string): string {
    const sprite = spriteUrl(mode.art)
    const card = cardArtUrl(mode.id)
    return card
      ? `<img class="${className} card-art" src="${card}" data-fallback="${sprite}" alt="">`
      : `<img class="${className}" src="${sprite}" alt="">`
  }

  /**
   * How to set up the phone: shown by itself on the first start on a phone, and from the
   * menu. An iPhone in Safari also gets the tip to add the game to the home screen, where it
   * runs without the browser bars (iPhone Safari has no fullscreen for pages).
   */
  private showSetupGuide(): void {
    if (this.phase !== 'READY') return
    saveSetting(GUIDE_KEY, 'seen')
    const homeTip = platform() === 'ios' && !isStandalone()
      ? '<p class="card-note">Tip: tap Share, then <b>Add to Home Screen</b>. The game then fills the whole screen.</p>'
      : ''
    this.setOverlay(`
      <div class="panel card guide">
        <img class="state-art guide-art" src="${artUrl(SCREEN_ART.onboarding)}" alt="">
        <h1 class="title card-title">Set up your phone</h1>
        <ol class="guide-steps">
          <li>Stand the phone up, sideways, at about waist height.</li>
          <li>Take two big steps back, so it sees you from head to feet.</li>
          <li>Turn on a light in the room, so it sees you well.</li>
        </ol>
        ${homeTip}
        <div class="game-over-buttons">
          <button class="game-over-button play-again-button guide-done">Got it</button>
          <button class="game-over-button change-game-button guide-room">📷 Room setup</button>
        </div>
      </div>
    `)
    this.overlay.querySelector('.guide-done')!.addEventListener('click', () => this.showModeSelect())
    this.overlay.querySelector('.guide-room')!.addEventListener('click', () => void this.showRoomSetup())
  }

  /** Zoom and pan the camera view to fit the room, with a live picture. */
  private async showRoomSetup(): Promise<void> {
    if (this.phase !== 'READY') return
    this.phase = 'STARTING'
    const run = ++this.run
    this.wake.hold()
    this.setOverlay('<p class="loading-text">Starting the camera…</p>')
    this.setBar('game')
    const again = (): void => {
      this.phase = 'READY'
      void this.showRoomSetup()
    }
    if (!await this.modelsReady(run)) return
    if (!await this.openCamera(run, { people: 2, hands: 0 }, (frame) => updateAvatars(frame, this.vision.aspect), again)) return
    this.phase = 'READY'
    // Frame whoever stands there: one player or two
    this.vision.framing.need = 1
    this.vision.framing.unlock()
    this.setOverlay('', 'setup')
    this.setBar('none')
    this.setup = new RoomSetup(this.overlay, this.vision, () => {
      this.setup?.stop()
      this.setup = null
      this.vision.close()
      this.wake.release()
      this.showModeSelect()
    })
  }

  /**
   * Starts the camera with a time limit and the error panels, whose "Try again" calls `again`.
   * False when it did not start or the player went elsewhere meanwhile (`run` changed); the
   * camera is then off.
   */
  private async openCamera(
    run: number, needs: VisionNeeds, onFrame: (frame: PoseFrame) => void, again: () => void
  ): Promise<boolean> {
    let timer = 0
    const tooSlow = new Promise<'slow'>((resolve) => {
      const check = (): void => {
        // The browser still shows its permission question: give the grown-up time to answer
        void this.cameraPermission().then((state) => {
          if (state === 'prompt') timer = window.setTimeout(check, CAMERA_WAIT_MS)
          else resolve('slow')
        })
      }
      timer = window.setTimeout(check, CAMERA_WAIT_MS)
    })
    try {
      const result = await Promise.race([this.vision.open(needs, onFrame), tooSlow])
      if (run !== this.run) {
        // The player went back while the camera started
        if (this.phase !== 'PLAYING' && this.phase !== 'STARTING') this.vision.close()
        return false
      }
      if (result === 'slow') {
        // Turns off the camera if it starts later after all
        this.vision.close()
        this.showError('The camera did not start. Close other apps that use the camera, then try again.', again)
        return false
      }
      if (!this.sim) saveSetting(CAMERA_KEY, 'ok')
      // The camera picks a landscape or portrait shape from the screen when it starts
      this.cameraWide = innerWidth > innerHeight
      return true
    } catch (error) {
      if (run !== this.run) return false
      if (error instanceof CameraError && error.problem === 'blocked') {
        void this.voice.say(SAY_BLOCKED, { interrupt: true })
        this.showError(`The camera is blocked. ${ALLOW_STEPS[platform()]} Then try again.`, again)
      } else {
        this.showError(error instanceof Error ? error.message : 'The camera could not start. Try again.', again)
      }
      return false
    } finally {
      clearTimeout(timer)
    }
  }

  /** 'granted', 'denied' or 'prompt'; null when the browser cannot tell. */
  private async cameraPermission(): Promise<PermissionState | null> {
    try {
      return (await navigator.permissions.query({ name: 'camera' as PermissionName })).state
    } catch {
      return null
    }
  }

  /**
   * The error panel. Its main button calls `again`: a camera error can be fixed by the player
   * and tried again, and it also offers the way back to the games; a load error needs a page
   * reload. `message` may hold simple HTML (the steps to allow the camera).
   */
  private showError(message: string, again: () => void, reload = false): void {
    this.phase = 'ERROR'
    this.run++
    this.endCardWait?.()
    this.stopWizard()
    this.voice.stop()
    this.wake.release()
    this.handsFree.setEnabled(false)
    this.showModeTargets(false)
    // A picture for kids who cannot read: no internet, or the camera does not start
    const art = reload || !navigator.onLine ? SCREEN_ART.offline : SCREEN_ART.cameraBlocked
    this.setOverlay(`
      <div class="panel">
        <img class="state-art" src="${artUrl(art)}" alt="">
        <h1 class="title">Oh no!</h1>
        <p class="error-message">${message}</p>
        <div class="game-over-buttons">
          <button class="game-over-button play-again-button error-button">${reload ? 'Reload' : 'Try again'}</button>
          ${reload ? '' : '<button class="game-over-button change-game-button error-menu">Back to the games</button>'}
        </div>
      </div>
    `)
    this.overlay.querySelector('.error-menu')?.addEventListener('click', () => this.showModeSelect())
    this.overlay.querySelector('.error-button')!.addEventListener('click', again)
  }

  /**
   * `menu` lays out the game cards; `scrim` keeps the frozen game visible behind a veil; `book`
   * centers the tall sticker book.
   */
  private setOverlay(html: string, kind: 'plain' | 'menu' | 'scrim' | 'setup' | 'book' = 'plain'): void {
    this.overlay.innerHTML = html
    this.overlay.classList.toggle('menu', kind === 'menu')
    this.overlay.classList.toggle('setup-screen', kind === 'setup')
    this.overlay.classList.toggle('scrim', kind === 'scrim')
    this.overlay.classList.toggle('book-screen', kind === 'book')
    this.overlay.classList.remove('hidden')
    this.overlay.scrollTop = 0
    // Art that cannot load (offline, not cached yet): the fallback sprite, or no picture
    for (const img of this.overlay.querySelectorAll<HTMLImageElement>('img.card-art, img.state-art, img.win-burst, img.medal, img.book-medal, img.book-daily-medal, img.daily-medal, img.reward-medal')) {
      img.addEventListener('error', () => {
        const fallback = img.dataset.fallback
        if (fallback && img.src !== new URL(fallback, location.href).href) img.src = fallback
        else img.remove()
      })
    }
    if (kind !== 'menu') this.setBar('plain')
  }

  /**
   * Shows a card and waits until `done` is called, or until the player leaves the start
   * (Back, an error). Returns false in the second case.
   */
  private async showCard(run: number, html: string, wire: (done: () => void) => (() => void) | void): Promise<boolean> {
    this.setOverlay(`<div class="panel card">${html}</div>`)
    this.setBar('game')
    let done!: () => void
    const answered = new Promise<void>((resolve) => { done = resolve })
    this.endCardWait = done
    const cleanup = wire(done)
    await answered
    this.endCardWait = null
    cleanup?.()
    return run === this.run
  }

  /** Two players do not fit side by side in a phone held upright: ask to turn it first. */
  private askToRotate(run: number): Promise<boolean> {
    void this.voice.say(SAY_ROTATE, { interrupt: true })
    return this.showCard(run, `
      ${ROTATE_ART}
      <h1 class="title card-title">Turn your phone sideways</h1>
      <p class="card-text">Then both players fit in the picture.</p>
      <button class="game-over-button change-game-button card-skip">Play upright</button>
    `, (done) => {
      const onResize = (): void => {
        if (!isPortrait()) done()
      }
      window.addEventListener('resize', onResize)
      this.overlay.querySelector('.card-skip')!.addEventListener('click', done)
      return () => window.removeEventListener('resize', onResize)
    })
  }

  /** Before the first camera start: say why the game needs the camera, then the browser asks. */
  private askForCamera(run: number): Promise<boolean> {
    void this.voice.say(SAY_CAMERA, { interrupt: true })
    return this.showCard(run, `
      <img class="mode-art card-art" src="${spriteUrl(this.mode.art)}" alt="">
      <h1 class="title card-title">Camera, please!</h1>
      <p class="card-text">The game needs the camera to see you move. The picture stays on this device.</p>
      <button class="game-over-button play-again-button card-allow">📷 Turn on the camera</button>
      <p class="card-note">Then tap <b>Allow</b> when the browser asks.</p>
    `, (done) => {
      this.overlay.querySelector('.card-allow')!.addEventListener('click', () => {
        // A tap again: sound and the screen lock may start here too
        this.voice.unlock()
        this.wake.hold()
        done()
      })
    })
  }

  private async startGame(id: string): Promise<void> {
    if (this.phase !== 'READY') return
    this.mode = MODES.find(m => m.id === id)!
    this.phase = 'STARTING'
    const run = ++this.run
    // The game code and its sprites load while the cards show and the models get ready
    const loading = this.loadGame(this.mode)

    if (this.mode.players === 2 && isPhone() && isPortrait() && !await this.askToRotate(run)) return
    if (!this.sim && loadSetting(CAMERA_KEY) !== 'ok' && await this.cameraPermission() !== 'granted') {
      if (run !== this.run || !await this.askForCamera(run)) return
    }
    // First start: pick how the players show. Camera is first, so a tap goes on as before
    if (!this.sim && loadSetting(DISPLAY_KEY) === null && !await this.askForDisplay(run)) return

    // The camera takes a moment to start: show the game and how to play it meanwhile
    this.setOverlay(`
      ${this.modeArt(this.mode, 'mode-art start-art')}
      <h1 class="title">${this.mode.title}</h1>
      <p class="how-to">${this.mode.description}</p>
      <p class="loading-text">Starting the camera…</p>
    `)
    this.setBar('game')
    // ...and say it, for kids who cannot read yet
    this.introDone = Promise.resolve()
    this.speakFirst(run, () => this.voice.say(sentences(this.mode.title, this.mode.description), { interrupt: true }))
    this.rememberGame(id)

    const people = this.mode.needs === 'hands' ? 0 : this.mode.maxPeople ?? this.mode.players
    this.slots.reset(people)
    // A game for one body: the camera may know the player and pick the profile
    this.look = people > 0 && this.mode.players === 1 ? new ShapeLook() : null
    const again = (): void => {
      this.phase = 'READY'
      // A tap: sound and the screen lock may start here
      this.voice.unlock()
      this.wake.hold()
      void this.startGame(id)
    }
    if (!await this.modelsReady(run)) return
    let game: ModeInstance
    try {
      game = await loading
    } catch (error) {
      if (run === this.run) this.gameLoadFailed(error, again)
      return
    }
    if (run !== this.run) return
    this.game = game
    this.sizeGame(game)
    this.needs = { people, hands: this.mode.hands ?? 0 }
    this.lastFrame = null
    this.lastPersonAt = performance.now()
    if (!await this.openCamera(run, this.needs, (frame) => this.handlePose(frame), again)) return
    // Look for everyone who joins, but auto fit and the start wait only for the players needed
    if (people > 0) this.vision.framing.need = this.mode.players

    this.overlay.classList.add('hidden')
    this.setBar('game')

    game.reset()
    this.needCalibration = (this.mode.calibration?.length ?? 0) > 0
    this.vision.framing.unlock()
    this.stage = 'find'
    // While the game looks for the players, a raised hand can switch the display mode
    this.showModeTargets(true)
    this.handsFree.setEnabled(true)
    this.lastPoseAt = -Infinity
    this.phase = 'PLAYING'
    this.lastFrameTime = performance.now()
    this.gameLoop()
  }

  /** First start: "See me" (Camera) or Shadow, as two big buttons. */
  private askForDisplay(run: number): Promise<boolean> {
    void this.voice.say(SAY_DISPLAY, { interrupt: true })
    return this.showCard(run, `
      <h1 class="title card-title">How do you want to look?</h1>
      <div class="display-choices">
        ${DISPLAY_MODES.map((mode) => {
          const { icon, label } = displayInfo(mode)
          return `<button class="game-over-button display-choice" data-display="${mode}">
            <span class="display-choice-icon">${icon}</span>${mode === 'camera' ? 'See me' : label}</button>`
        }).join('')}
      </div>
      <p class="card-note">The camera still watches your moves. In Shadow and Avatar mode, the camera picture never shows on the screen. You can change it later on the menu.</p>
    `, (done) => {
      for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('.display-choice')) {
        button.addEventListener('click', () => {
          setDisplayMode(button.dataset.display as DisplayMode)
          this.updateDisplayButton()
          done()
        })
      }
    })
  }

  /** A display mode target was pressed: the view changes at once, and the voice says the mode. */
  private chooseDisplay(mode: DisplayMode): void {
    setDisplayMode(mode)
    // Avatar mode needs no silhouettes; the other modes need them at once
    void this.vision.applyDisplayMode()
    this.updateDisplayButton()
    this.showModeTargets(!this.modeTargets.classList.contains('hidden'))
    this.audio.playCatch()
    void this.voice.say(SAY_MODE[mode], { interrupt: true })
  }

  /** Shows or hides the display mode targets, with the current mode marked. */
  private showModeTargets(on: boolean): void {
    this.modeTargets.classList.toggle('hidden', !on)
    for (const target of this.modeTargets.querySelectorAll<HTMLButtonElement>('.mode-target')) {
      const current = displayInfo(target.dataset.display as DisplayMode) === displayInfo()
      target.classList.toggle('current', current)
      target.setAttribute('aria-pressed', String(current))
    }
  }

  /** Puts the game first in the short list of the hands-free game picker. */
  private rememberGame(id: string): void {
    const recent = [id, ...this.recentGames().filter((other) => other !== id)].slice(0, PICKER_GAMES)
    saveSetting(RECENT_KEY, JSON.stringify(recent))
  }

  private recentGames(): string[] {
    try {
      const stored: unknown = JSON.parse(loadSetting(RECENT_KEY) ?? '[]')
      return Array.isArray(stored) ? stored.filter((id): id is string => MODES.some((m) => m.id === id)) : []
    } catch {
      return []
    }
  }

  private handlePose(frame: PoseFrame): void {
    updateAvatars(frame, this.vision.aspect)
    if (!this.game) return
    const handsOnly = this.mode.needs === 'hands'
    const now = performance.now()
    this.lastFrame = frame
    if (frame.people.length > 0 || (frame.hands?.length ?? 0) > 0) this.lastPersonAt = now
    this.handsFree.update(frame, coverRect(this.view.width, this.view.height, this.vision.aspect), now)
    // The pause panel: the hands point at its buttons, the game gets no poses
    if (this.stage === 'paused') return
    const players = this.slots.update(frame.people, now)
    const seen = handsOnly ? (frame.hands?.length ?? 0) > 0 : this.playersInView(players)
    if (seen) this.lastPoseAt = now
    // Auto fit frames the players first; the view then stays put for the round
    if (this.stage === 'find') {
      const look = this.look
      if (look && players[0] && this.slots.filled === 1) {
        look.add(players[0].landmarks, this.vision.aspect, now)
        if (look.ready) {
          this.look = null
          this.recognize(look.shape)
        }
      }
      if (!seen || !this.vision.framing.settled || this.introPending || this.look?.waiting(now)) return
      if (this.needCalibration) this.startCalibration()
      else this.startCountdown(now)
    }
    // The calibration moves would play the game: it gets no poses until the countdown
    if (this.stage === 'calibrate') {
      this.wizard?.update(players, this.vision.aspect, now)
      return
    }
    // A hands game also hears when all hands are gone, so its puppets can leave
    if (seen || handsOnly) this.game.onPose(Object.assign(frame, { players }) satisfies GameFrame, now)
  }

  /**
   * The players the round needs are in view: once the round is set up, the game's active
   * players (turn-based games), else at least `players` of them.
   */
  private playersInView(players: readonly (TrackedPerson | null)[]): boolean {
    const active = this.stage === 'countdown' || this.stage === 'play' ? this.game?.activePlayers?.() : undefined
    if (active) return active.every((i) => players[i])
    return this.slots.filled >= this.mode.players
  }

  /** In a turn-based 2-player game: the player whose turn it is and who is out of view, else -1. */
  private waitingFor(): number {
    if (this.mode.players < 2) return -1
    const active = this.game?.activePlayers?.()
    return active?.find((i) => !this.slots.players[i]) ?? -1
  }

  private startCalibration(): void {
    this.stage = 'calibrate'
    this.handsFree.setEnabled(false)
    this.showModeTargets(false)
    // From now on each player number stays with its kid, so the sizes stay with the right player
    this.slots.lock()
    // The arms go wide: keep the view as auto fit left it
    this.vision.framing.lock()
    this.wizard = new CalibrationWizard(this.app, this.voice, this.mode.calibration ?? [], this.mode.players, (bodies) => {
      this.wizard = null
      this.needCalibration = false
      this.game?.calibrated?.(bodies)
      this.startCountdown(performance.now())
    })
  }

  private stopWizard(): void {
    this.wizard?.stop()
    this.wizard = null
  }

  private startCountdown(now: number): void {
    this.stage = 'countdown'
    this.setBar('play')
    this.handsFree.setEnabled(false)
    this.showModeTargets(false)
    this.slots.lock()
    this.vision.framing.lock()
    this.countdownStart = now
    this.lastCount = 0
  }

  private updateStage(now: number): void {
    if (this.stage === 'calibrate') {
      this.wizard?.tick(now)
      return
    }
    if (this.stage === 'find') {
      if (!this.introPending && now - this.lastPoseAt > FIND_SPEAK_MS) {
        void this.voice.say(this.findHint(), { repeatAfter: FIND_REPEAT_MS })
      }
      return
    }
    if (this.stage !== 'countdown') return
    const count = 3 - Math.floor((now - this.countdownStart) / COUNT_MS)
    if (count <= 0) {
      this.stage = 'play'
      this.playStart = now
      this.audio.playCountdown(true)
      void this.voice.say(COUNT_WORDS[0], { interrupt: true })
      this.audio.startMusic()
      return
    }
    if (count !== this.lastCount) {
      this.lastCount = count
      this.audio.playCountdown(false)
      void this.voice.say(COUNT_WORDS[count], { interrupt: true })
    }
  }

  /** Shown and spoken while the shell waits for the players. */
  private findHint(): string {
    return this.mode.findHint ?? FIND_HINTS[this.mode.players]
  }

  private updateHint(now: number): void {
    let text = ''
    let big = false
    if (this.stage === 'find') {
      // Nobody at all in the picture: maybe the camera points the wrong way, or the room is dark
      const nobody = now - this.lastPersonAt > NOBODY_MS
      text = nobody ? NOBODY_HINT : this.findHint()
      if (nobody && !this.introPending) void this.voice.say(NOBODY_HINT, { repeatAfter: FIND_REPEAT_MS })
    } else if (this.stage === 'countdown') {
      text = String(this.lastCount)
      big = true
    } else if (this.stage === 'play' && now - this.playStart < GO_MS) {
      text = 'Go!'
      big = true
    } else if (this.stage === 'play' && now - this.lastPoseAt > LOST_MS) {
      const waiting = this.waitingFor()
      const comeBack = this.mode.needs === 'hands' ? 'Come back! Hold up your hands'
        : this.mode.players === 2 ? 'Come back! The camera can’t see you both' : 'Come back! The camera can’t see you'
      text = waiting >= 0 && this.mode.needs !== 'hands' ? `Waiting for player ${waiting + 1}` : comeBack
      void this.voice.say(waiting >= 0 ? `Player ${waiting + 1}, it’s your turn!` : comeBack, { repeatAfter: LOST_REPEAT_MS })
    }

    if (text === this.hintText) return
    this.hintText = text
    this.hint.textContent = text
    this.hint.classList.toggle('visible', text !== '')
    // Re-adding the class restarts the pop animation for each new number
    this.hint.classList.remove('big')
    if (big) {
      void this.hint.offsetWidth
      this.hint.classList.add('big')
    }
  }

  private gameLoop = (): void => {
    if (this.phase !== 'PLAYING' || !this.game) return

    const now = performance.now()
    // Cap the step so a stalled frame does not teleport objects
    const deltaTime = Math.min(now - this.lastFrameTime, 50)
    this.lastFrameTime = now

    this.updateStage(now)
    if (this.stage === 'play') {
      const result = this.game.update(deltaTime, now)
      if (result) this.endRound(result)
    }
    // Slow frames during play: draw fewer pixels from now on. Before render, since a resize clears the canvas
    if (this.stage === 'play' && this.resolution.tick(now, this.view.dpr)) this.handleResize()
    this.game.render(now, this.showDebug)
    if (this.stage === 'find' && this.mode.needs !== 'hands') this.drawFindGuide()
    this.updateHint(now)

    this.animationId = requestAnimationFrame(this.gameLoop)
  }

  /**
   * While the game looks for the players: the camera picture, faded, so the kids see where the
   * camera points and if the room is too dark, and a body outline per player.
   */
  private drawFindGuide(): void {
    const ctx = getGameContext(this.canvas)
    const { width, height } = this.view
    const rect = coverRect(width, height, this.vision.aspect)
    // Shadow mode keeps every camera pixel off the screen
    if (displayShowsCamera()) {
      ctx.save()
      ctx.globalAlpha = FIND_CAMERA_ALPHA
      this.vision.drawWide(ctx, rect.x, rect.y, rect.width, rect.height)
      ctx.restore()
    }
    drawFindGuide(ctx, width, height, rect, this.mode.players, this.lastFrame?.people ?? [])
  }

  /** The pause panel: the game stands still, and the hands can press its buttons. */
  private pauseGame(): void {
    if (this.phase !== 'PLAYING' || (this.stage !== 'play' && this.stage !== 'countdown')) return
    this.stage = 'paused'
    this.audio.stopMusic(true)
    void this.voice.say(SAY_PAUSED, { interrupt: true })
    this.setOverlay(`
      <div class="panel">
        <h1 class="title">Paused</h1>
        <div class="game-over-buttons">
          <button class="game-over-button play-again-button go-on-button" data-dwell>▶ Go on</button>
          <button class="game-over-button change-game-button more-games-button" data-dwell>More games</button>
        </div>
        <p class="hands-hint">✋ Hold a hand on a button, or 🙌 both hands up to go on</p>
      </div>
    `, 'scrim')
    this.setBar('game')
    const goOn = this.overlay.querySelector<HTMLButtonElement>('.go-on-button')!
    goOn.addEventListener('click', () => this.resumeGame())
    this.overlay.querySelector('.more-games-button')!.addEventListener('click', () => this.showPicker())
    this.handsFree.setEnabled(true)
    this.handsFree.handsUp = goOn
    this.showModeTargets(true)
  }

  /** Back from the pause panel: 3-2-1, then play goes on. */
  private resumeGame(): void {
    if (this.stage !== 'paused') return
    this.overlay.classList.add('hidden')
    this.startCountdown(performance.now())
  }

  /**
   * The short game list for hands-free play: the games played last, as big buttons that a
   * held hand presses. "All games" opens the full menu, where the camera is off.
   */
  private showPicker(): void {
    const recent = this.recentGames()
    const ids = [...recent, ...MODES.map((m) => m.id).filter((id) => !recent.includes(id))].slice(0, PICKER_GAMES)
    void this.voice.say(SAY_PICK, { interrupt: true })
    this.setOverlay(`
      <div class="panel picker">
        <h1 class="title">Pick a game</h1>
        <div class="picker-games">
          ${ids.map((id) => {
            const mode = MODES.find((m) => m.id === id)!
            return `
              <button class="mode-card picker-card" data-game="${id}" data-dwell
                style="--card: ${mode.card.color}; --card-deep: ${mode.card.deep}; --card-ink: ${mode.card.ink ?? 'white'}">
                <img class="mode-art" src="${spriteUrl(mode.art)}" alt="">
                <span class="mode-name">${mode.title}</span>
              </button>
            `
          }).join('')}
        </div>
        <div class="game-over-buttons">
          <button class="game-over-button change-game-button all-games-button" data-dwell>All games</button>
          <button class="game-over-button stickers-panel-button" data-dwell>⭐ Stickers</button>
        </div>
        <p class="hands-hint">✋ Hold a hand on a game</p>
      </div>
    `, 'scrim')
    this.setBar('game')
    for (const card of this.overlay.querySelectorAll<HTMLButtonElement>('.picker-card')) {
      card.addEventListener('click', () => this.switchGame(card.dataset.game!))
    }
    this.overlay.querySelector('.all-games-button')!.addEventListener('click', () => this.goToModeSelect())
    this.overlay.querySelector('.stickers-panel-button')!.addEventListener('click', () => this.openStickerBook())
    this.handsFree.setEnabled(true)
    this.showModeTargets(false)
  }

  /** Starts another game from the picker: the camera starts again with what that game needs. */
  private switchGame(id: string): void {
    this.goToModeSelect()
    this.wake.hold()
    void this.startGame(id)
  }

  private endRound(result: RoundResult): void {
    this.stage = 'over'
    this.audio.stopMusic()
    const record = result.record ?? true
    const key = this.bestKey(this.mode)
    const isBest = this.persistence.submit(key, result.score, record, this.mode.scoreIsTime)
    const best = this.persistence.getBest(key)
    const sticker = record && this.persistence.addMedal(key, result.rating)
    const daily = record && this.checkDaily(result.score, result.rating, result.detail)
    // A fanfare and a confetti burst for a winner, a new best or a good round; a soft "aww" otherwise
    const celebrate = isBest || this.mode.players === 2 || result.rating >= 2
    if (celebrate) {
      this.audio.playLevelUp()
    } else {
      this.audio.playGameOver()
    }

    let stars = ''
    for (let i = 0; i < 3; i++) {
      // Earned stars pop in one after the other
      const earned = i < result.rating
      stars += `<img class="rating-star${earned ? ' earned' : ' empty'}" style="--i: ${i}" src="${spriteUrl('star')}" alt="">`
    }

    const headline = result.headline ?? 'Game over'
    const cheer = result.cheer ?? (isBest ? 'New high score!' : 'Great try!')
    void this.voice.say(sentences(headline, cheer), { interrupt: true })
    // Waits for the line above, so the kid hears it right after the cheer
    void this.voice.say(daily ? sentences(SAY_DAILY, SAY_HANDS_UP) : sticker ? sentences(SAY_STICKER, SAY_HANDS_UP) : SAY_HANDS_UP)
    const reward = daily ? { medal: 3, text: 'Daily challenge done!' } : sticker ? { medal: result.rating, text: 'New sticker!' } : null
    this.setOverlay(`
      <div class="panel${isBest ? ' new-best' : ''}">
        ${celebrate ? `<img class="win-burst" src="${artUrl(SCREEN_ART.winBurst)}" alt="">` : ''}
        ${result.rating > 0 ? `<img class="medal" src="${artUrl(MEDALS[result.rating])}" alt="">` : ''}
        <h1 class="title"${result.headlineColor ? ` style="--headline: ${result.headlineColor}"` : ''}>${headline}</h1>
        <p class="final-score">${showScore(this.mode, result.score)}</p>
        <p class="final-level">${result.detail}</p>
        <div class="rating" role="img" aria-label="${result.rating} of 3 stars">${stars}</div>
        <p class="cheer">${cheer}</p>
        ${record && !isBest && best > 0 ? `<p class="final-best">Best ${showScore(this.mode, best)}</p>` : ''}
        ${reward ? `<p class="reward"><img class="reward-medal" src="${artUrl(MEDALS[reward.medal])}" alt="">${reward.text}</p>` : ''}
        <div class="game-over-buttons">
          <button class="game-over-button play-again-button" data-dwell>Play again</button>
          <button class="game-over-button change-game-button" data-dwell>More games</button>
          <button class="game-over-button stickers-panel-button" data-dwell>⭐ Stickers</button>
        </div>
        <p class="hands-hint">🙌 Hands up to play again</p>
      </div>
    `, 'scrim')

    const playAgain = this.overlay.querySelector<HTMLButtonElement>('.play-again-button')!
    playAgain.addEventListener('click', () => this.restartGame())
    this.overlay.querySelector('.change-game-button')!.addEventListener('click', () => this.showPicker())
    this.overlay.querySelector('.stickers-panel-button')!.addEventListener('click', () => this.openStickerBook())
    this.handsFree.setEnabled(true)
    this.handsFree.handsUp = playAgain
    this.showModeTargets(true)
  }

  private restartGame(): void {
    this.overlay.classList.add('hidden')
    this.game?.reset()
    // The players are already in view, so go straight to the countdown
    this.startCountdown(performance.now())
  }

  private goToModeSelect(): void {
    let daily = false
    if (this.phase === 'PLAYING' && this.stage === 'play' && this.game?.quitScore) {
      // A game without an end gives its stars from the score at Back
      const score = this.game.quitScore()
      const key = this.bestKey(this.mode)
      const stars = quitStars(this.mode.id, this.level, score)
      this.persistence.submit(key, score)
      this.persistence.addMedal(key, stars)
      daily = this.checkDaily(score, stars, '')
    }

    this.phase = 'READY'
    this.game = null
    this.run++
    this.endCardWait?.()
    this.stopWizard()
    this.introPending = false
    this.voice.stop()
    this.wake.release()
    this.handsFree.setEnabled(false)
    this.showModeTargets(false)
    releaseOrientation()
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
      this.animationId = null
    }
    this.audio.stopMusic()
    // Stop the camera and models while in the menu; startGame turns them back on.
    // This also turns off a camera that is still starting.
    this.vision.close()
    this.vision.framing.unlock()
    this.hintText = ''
    this.hint.classList.remove('visible')
    this.look = null
    this.showModeSelect()
    if (daily) void this.voice.say(SAY_DAILY)
    checkForUpdate()
  }

  private handleResize(): void {
    this.view = fitCanvas(this.canvas, getGameContext(this.canvas), this.resolution.maxDpr)
    if (this.game) this.sizeGame(this.game)
    // The phone turned while the game looks for the players: the camera picks its shape when
    // it starts, so start it again for the new shape. Never during play.
    if (this.phase === 'PLAYING' && this.stage === 'find' && !this.sim && this.cameraWide !== innerWidth > innerHeight) {
      void this.reopenCamera()
    }
  }

  private async reopenCamera(): Promise<void> {
    if (this.reopening) return
    this.reopening = true
    const run = this.run
    const id = this.mode.id
    this.vision.close()
    const again = (): void => {
      this.phase = 'READY'
      void this.startGame(id)
    }
    const ok = await this.openCamera(run, this.needs, (frame) => this.handlePose(frame), again)
    this.reopening = false
    if (!ok || this.stage !== 'find') return
    if (this.needs.people > 0) this.vision.framing.need = this.mode.players
    this.vision.framing.unlock()
  }

  private sizeGame(game: ModeInstance): void {
    if (this.sizedFor.get(game) === this.view) return
    game.resize(this.view)
    this.sizedFor.set(game, this.view)
  }

  private pause(): void {
    if (this.isPaused || this.phase !== 'PLAYING') return
    this.isPaused = true
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
      this.animationId = null
    }
    this.vision.pause()
    this.audio.setSuspended(true)
    this.voice.stop()
  }

  private resume(): void {
    if (!this.isPaused) return
    this.isPaused = false
    if (this.phase !== 'PLAYING') return
    this.vision.resume()
    this.audio.setSuspended(false)
    // After a call or another app the kid needs a moment: count 3-2-1 again before play goes on
    if (this.stage === 'play' || this.stage === 'countdown') {
      this.audio.stopMusic(true)
      this.startCountdown(performance.now())
    }
    // Fresh timestamp so the first frame after the pause has a normal step
    this.lastFrameTime = performance.now()
    this.gameLoop()
  }

  destroy(): void {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
    }
    this.vision.destroy()
  }
}

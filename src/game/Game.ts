import { AudioManager } from '../audio/AudioManager'
import { gameTrack, MENU_TRACK } from '../audio/music'
import { Voice } from '../audio/Voice'
import { CameraError } from '../camera/CameraManager'
import { loadMode, MODES } from '../modes'
import type { GameFrame, ModeInfo, ModeInstance, RoundResult } from '../modes/types'
import { HAND } from '../pose/HandDetector'
import { LM, type PoseFrame, type TrackedPerson } from '../pose/PoseDetector'
import { PlayerSlots } from '../pose/players'
import { artUrl, cardArtUrl, preloadArt, SMALL_CARDS, whenIdle } from './art'
import { coverRect } from '../renderer/body'
import { fitCanvas, getGameContext, NO_INSETS, releaseLayers, ResolutionGovernor, screenDpr, type Viewport } from '../renderer/canvas'
import { updateAvatars } from '../renderer/avatar'
import { drawEdgeMarkers } from '../renderer/edgeMarkers'
import { DISPLAY_MODES, displayInfo, setDisplayMode, type DisplayMode } from '../renderer/player'
import { loadSprites, spriteUrl } from '../renderer/sprites'
import { cacheLoadedFiles, checkForUpdate, startUpdates, swapIfIdle } from '../updates'
import { CameraVision } from '../vision/CameraVision'
import type { VisionNeeds, VisionSource } from '../vision/VisionSource'
import { MAX_ZOOM } from '../vision/Framing'
import { screenPart, screenX, screenY, WHOLE_VIEW, type ViewPart } from '../vision/screenRect'
import type { CalibrationWizard } from './CalibrationWizard'
import { challengeFor, challengeMet, challengeText, dayKey } from './daily'
import { ProfilePanel } from './ProfilePanel'
import { displayName, escapeHtml, Profiles, ShapeLook, welcomeLine } from './profiles'
import { MEDALS, quitStars, stickerBookHtml } from './stickers'
import { bestKey, loadLevel, saveLevel, type Level } from './level'
import { ageBadge, BODY_BADGES, filterText, menuRows, PLAYER_BADGES, STANDING_BADGE, type Badge } from './menuGroups'
import { nav, type Screen } from './nav'
import {
  enterFullscreen, isPhone, isPortrait, isStandalone, loadSetting, platform, releaseOrientation, saveSetting, ScreenWake, type Platform
} from './device'
import { edgeHint, HintTimer, type EdgeHint, type ShownHint } from './edgeHints'
import { drawFindGuide } from './FindGuide'
import { fitPanel } from './fitPanel'
import { kidsFound, outlineCount, StartWait } from './friends'
import { HandsFree } from './HandsFree'
import { drawHintArrow } from './hintArrow'
import { PersistenceManager } from './PersistenceManager'
import { quickPanelHtml, wireQuickPanel } from './QuickPanel'
import type { RoomSetup } from './RoomSetup'
import { rotateReason, type RotateReason } from './rotate'
import { hintBody, needsStanding, SEATED_HINTS, seatedTour } from './seated'
import { menuFilter, settings, shirtPaint } from './settings'
import { PLAYER_COLORS, PLAYER_SYMBOLS } from '../renderer/playerMarks'
import { startAccess } from './access'
import { SAY_MODE, SettingsScreen } from './SettingsScreen'
import { APP_TOUR } from './appTour'
import { firstVisit, type Tour } from './tour'
import { openTour } from './TourView'
import { loadTutorial } from './tutorials'
import { playClock } from './playClock'
import { LOST_MS, type GamePhase } from './types'
import { formatNumber, lang, onLangChange, playerName, t, type ShellKey } from '../i18n'
import { modeDescription, modeFindHint, modePoster, modeTitle } from '../i18n/modes'
import type { TutorialKey } from '../i18n/tutorials'
import { forgetOnLeave, toyBox } from './toyBox'

/** Before play: wait until the camera sees the players, calibrate them if the game reads
 *  body sizes, then count down 3-2-1. `away`: nobody is in view, and the round stands still;
 *  `ready`: the short cue before it goes on. `paused`: the pause panel shows. */
type Stage = 'find' | 'calibrate' | 'countdown' | 'play' | 'away' | 'ready' | 'paused' | 'over'

/**
 * Which buttons the bottom bar shows: `menu` Settings on a solid bar; `play` the quick
 * settings gear and sound; `plain` sound only; `find` the "?" of the game tutorial and sound,
 * while a game looks for the players; `none` no bar (Room setup and Settings have their own
 * buttons). The Back button is not in the bar: it is in the top left corner on every screen
 * but the menu.
 */
type BarScreen = 'menu' | 'play' | 'plain' | 'find' | 'none'

const COUNT_MS = 800
const GO_MS = 700
/** "Ready..." shows this long before a round goes on that stood still because a kid was away. */
const READY_MS = 1000
/** Nobody in view for this long before a round starts or goes on: no "Go!". */
const GONE_MS = 500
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

/** The default find hints on the screen. The voice has a recording that fits for two players only. */
const FIND_TEXT: Record<1 | 2, ShellKey> = { 1: 'find.one', 2: 'find.two' }
const FIND_TWO = 'Two players: stand side by side so the camera sees you both'
/** The find hints of every game (except hands-only ones) with "I play sitting down" on (game/seated). */
const SEATED_FIND_TEXT: Record<1 | 2, ShellKey> = { 1: 'find.seated.one', 2: 'find.seated.two' }
const SEATED_FIND_HINTS: Record<1 | 2, string> = {
  1: 'Sit where the camera can see your head, arms and hands',
  2: 'Two players: sit side by side, Blue on the left, Pink on the right'
}
const COUNT_WORDS = ['Go!', 'One', 'Two', 'Three']
/** The "Turn your phone sideways" card, by the reason to turn (game/rotate): spoken line and text. */
const SAY_ROTATE: Record<RotateReason, string> = {
  two: 'Turn your phone sideways, so you both fit!',
  friends: 'Turn your phone sideways, so your friends fit too!',
  arms: 'Turn your phone sideways, so your arms fit!'
}
const ROTATE_TEXT: Record<RotateReason, ShellKey> = { two: 'rotate.text', friends: 'rotate.textFriends', arms: 'rotate.textArms' }
/** The edge and distance hints during play (game/edgeHints): spoken line and text. */
const HINT_SAY: Record<EdgeHint, string> = {
  stepLeft: 'Step left',
  stepRight: 'Step right',
  stepBack: 'Step back',
  comeCloser: 'Come closer',
  handsIn: 'Hands in the picture',
  moveApart: 'Move apart'
}
const HINT_TEXT: Record<EdgeHint, ShellKey> = {
  stepLeft: 'hint.stepLeft',
  stepRight: 'hint.stepRight',
  stepBack: 'hint.stepBack',
  comeCloser: 'hint.comeCloser',
  handsIn: 'hint.handsIn',
  moveApart: 'hint.moveApart'
}
const SAY_CAMERA = 'Ask a grown-up to tap the green button.'
const SAY_BLOCKED = 'The camera is blocked. Ask a grown-up for help.'
const SAY_HANDS_UP = 'Hands up to play again!'
/** Games that run the hand model teach the thumbs up (HandsFree.thumbsUp) instead. */
const SAY_THUMBS_UP = 'Thumbs up to play again!'
const SAY_PAUSED = 'Paused. Hold your hand on a button.'
const SAY_PICK = 'Pick a game. Hold your hand on it.'
const SAY_DISPLAY = 'Do you want to see yourself, a shadow, or a robot?'
const SAY_SOUND_ON = 'Sound on!'
/** The toy gear of the quick settings (public/art/settings, see ART.md). */
const GEAR_ART = 'settings/quick-button.webp'
const SAY_DAILY = 'You did today’s challenge!'
const SAY_STICKER = 'New sticker!'
const SAY_BOOK = 'Your sticker book!'
const SAY_WHO = 'Who is playing?'
const SAY_KEEP_TOY = 'Do you want to keep your toy? Both hands up to keep it!'
/** The "Welcome back" banner shows this long. */
const TOAST_MS = 3000
/** The display mode key of renderer/player; unset until the player picked a mode once. */
const DISPLAY_KEY = 'camera-game-display'
const NOBODY_HINT = 'I can’t see you yet. Stand in front of the camera.'
const SEATED_NOBODY_HINT = 'I can’t see you yet. Sit in front of the camera.'
/**
 * When a game could not load, the page reloads once to get the newest version. Another
 * failure within this time shows the error panel, so a page never reloads in a loop.
 */
const RELOAD_GUARD_MS = 60_000
const RELOAD_KEY = 'camera-game-load-reload'

/** How to allow the camera again after a "Block", per system. */
const ALLOW_STEPS: Record<Platform, ShellKey> = {
  ios: 'camera.steps.ios',
  android: 'camera.steps.android',
  other: 'camera.steps.other'
}
/** The error panel text for a camera that does not start, by CameraError problem. */
const CAMERA_PROBLEMS: Partial<Record<string, ShellKey>> = { missing: 'camera.missing', busy: 'camera.busy' }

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
  // A score in tenths (Sports Day meters) gets the decimal comma in Serbian too
  return mode.scoreIsTime ? t('menu.seconds', { n: formatNumber(score, 1) }) : formatNumber(score, Number.isInteger(score) ? 0 : 1)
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
  /** Difficulty, see level.ts. */
  private level: Level = loadLevel()
  private readonly wake = new ScreenWake()
  private handsFree!: HandsFree
  /**
   * The load of the shared model code (the MediaPipe WASM, about 3 MB compressed), null until it
   * starts: at the first touch or key, or when a game or Room setup needs it (loadVision). A
   * game start waits for it; the models of the game load with the game (VisionSource.preload, open).
   */
  private visionReady: Promise<void> | null = null
  /** Part of the shared model code loaded, 0-1; 1 when it is ready. */
  private loaded = 0
  private loadFailed = false
  /** What the camera looks for in the running game, to start it again after a turn of the phone. */
  private needs: VisionNeeds = { people: 0, hands: 0, faces: false, objects: false }
  /** The camera started in a landscape shape. */
  private cameraWide = true
  private reopening = false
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
  /** The tutorial of the running game (src/modes/<id>/tutorial.ts), and whether it shows. */
  private tutorial: Tour<TutorialKey> | null = null
  private tutorialOpen = false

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
  /**
   * The game on screen and the view it sized its layers for. Only that game has layers: they
   * go when it leaves (stopGame), so its next start sizes it again.
   */
  private sized: { game: ModeInstance; view: Viewport } | null = null
  private isPaused = false
  /**
   * The round stands still (stage 'paused'): the canvas keeps its picture, drawn again only
   * when it is lost (resize, back from the background) or changes (a new look, new layers).
   */
  private stillDrawn = false
  private stillRevision = -1
  /** The stage that the round was in when it stood still: Back saves the score only from play. */
  private pausedStage: Stage = 'play'
  /** The first "Go!" of the round was said: from now on playClock stands still outside of play. */
  private begun = false
  /** When the camera last saw any player (or hand) of the round, and each player. */
  private anyoneAt = 0
  private readonly seenAt: number[] = []
  /** When `away` or `ready` began. */
  private stageAt = 0
  /** The side of the missing kid that the shell calls, else -1: when they are back, the round goes on with "Ready, go!". */
  private called = -1
  private setup: RoomSetup | null = null
  private wizard: CalibrationWizard | null = null
  /**
   * The calibration code, loaded with the code of a game that calibrates (ModeInfo.calibration),
   * so the menu does not download it (scripts/size-budget.json).
   */
  private Wizard: typeof CalibrationWizard | null = null
  /** The game reads body sizes and has not had them since it was started from the menu. */
  private needCalibration = false
  /** Which person is which player, see pose/players. */
  private readonly slots = new PlayerSlots()
  /** The part of the view that the screen shows (vision/screenRect), as of the last pose frame. */
  private part: ViewPart = WHOLE_VIEW
  private readonly hintTimer = new HintTimer()
  /** The edge or distance hint that shows now. */
  private edge: ShownHint | null = null
  /** The hint that the voice said last, so it says each one once. */
  private spoken: ShownHint | null = null
  /** When the round may start: a game that friends can join waits a moment for them. */
  private readonly startWait = new StartWait()

  private app!: HTMLElement
  private overlay!: HTMLDivElement
  private hint!: HTMLDivElement
  private hintText = ''
  private bar!: HTMLDivElement
  private soundButton!: HTMLButtonElement
  private backButton!: HTMLButtonElement
  /** The quick settings gear in the bar during play; a touch or a held hand opens the panel. */
  private quickButton!: HTMLButtonElement
  /** Big buttons in the top corners that switch the display mode, by hand or by touch. */
  private modeTargets!: HTMLDivElement

  /** The bottom screen of the stack (nav.ts): Back from any other screen ends here. */
  private readonly menuScreen: Screen = { name: 'menu', show: () => this.showModeSelect() }
  /**
   * A game, from its start screen to the game-over panel. Back in a round asks first; Back
   * before the round or on the game-over panel goes to the menu.
   */
  private readonly gameScreen: Screen = { name: 'game', back: () => this.askToLeave(), leave: () => this.stopGame() }
  /** The quick settings panel: Back, like Go on, closes it, and the game goes on. */
  private readonly quickScreen: Screen = { name: 'quick', back: () => this.resumeGame() }
  private readonly roomScreen: Screen = { name: 'room', leave: () => this.stopRoomSetup() }

  async init(): Promise<void> {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement
    const video = document.getElementById('camera-video') as HTMLVideoElement
    if (!this.canvas || !video) {
      throw new Error('Required elements not found')
    }

    // Seated play, calm effects and bigger text follow the settings (game/access)
    startAccess()
    if (loadSetting(MUTE_KEY) === 'on') this.audio.setMuted(true)
    // The first tap opens the sound: the menu music loads and starts, unless the tap starts a
    // game (startGame sets the phase before the microtask runs)
    this.audio.onFirstUnlock = () => queueMicrotask(() => {
      if (this.phase === 'READY') this.startMenuMusic()
    })
    this.createDom()
    // The toy of Toy Hero is a camera picture: it goes with the page (game/toyBox)
    forgetOnLeave(toyBox, window)
    this.sim = new URLSearchParams(location.search).has('sim')
    // The simulator is for development and the checks only: players never download it
    this.vision = this.sim ? new (await import('../vision/SimVision')).SimVision() : new CameraVision(video)
    // A new version reloads the page only on the menu, never during a game
    startUpdates({
      canSwap: () => this.phase === 'READY' && nav.depth === 0,
      beforeSwap: () => this.showUpdating()
    })

    window.addEventListener('keydown', (e) => this.handleKey(e))

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause()
        // Also the menu music
        this.audio.setSuspended(true)
      } else if (this.isPaused) {
        this.resume()
      } else {
        this.audio.setSuspended(false)
      }
    })

    this.showLoading()

    // The menu needs no game code and no models. The shared model code starts to load at the
    // first touch or key (a player who taps is likely to play), so it does not slow the menu on
    // a slow network and a visit that only looks does not download it. The menu shows its progress.
    for (const type of ['pointerdown', 'keydown']) {
      window.addEventListener(type, () => void this.loadVision(), { once: true, passive: true })
    }

    window.addEventListener('resize', () => this.handleResize())
    // A new screen size, or new padding (a game's own buttons at the bottom edge): the panel fits again
    new ResizeObserver(() => this.fitOverlay()).observe(this.overlay)
    this.handleResize()
    this.showModeSelect()
    nav.start(window, this.menuScreen, (screen) => {
      this.backButton.hidden = screen === this.menuScreen
    })
    // First visit: the tour of the app, which also says how to set up. Later, a first start
    // on a phone shows the phone setup guide
    if (firstVisit(APP_TOUR.id)) this.openHelp()
    else if (isPhone() && loadSetting(GUIDE_KEY) === null) this.openGuide()
  }

  private showLoadError(): void {
    this.showError(t('app.loadFailed'), () => location.reload(), true)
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
      get seated() { return settings.get().seated },
      best: () => this.persistence.getBest(this.bestKey(mode)),
      cutToy: (point) => this.vision.cutOut(point)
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
      nav.home()
      this.showUpdating()
      setTimeout(() => location.reload(), 1000)
      return
    }
    this.showError(t('app.gameLoadFailed'), again)
  }

  /** Starts the model load once; later calls get the same load. */
  private loadVision(): Promise<void> {
    if (this.visionReady) return this.visionReady
    this.visionReady = this.vision.init((part) => this.showProgress(part * 0.95))
    this.showProgress(this.loaded)
    this.visionReady.then(() => this.showProgress(1), (error) => {
      console.error('Model load error:', error)
      this.loadFailed = true
      this.showProgress(this.loaded)
    })
    return this.visionReady
  }

  /** Updates the progress of the shared model code on the menu and on the start screen. */
  private showProgress(part: number): void {
    this.loaded = part
    const percent = Math.round(part * 100)
    const pill = this.overlay.querySelector<HTMLElement>('.ready-pill')
    if (pill) {
      pill.textContent = this.loadFailed ? t('app.readyFailed') : t('app.readyProgress', { n: percent })
      pill.classList.toggle('hidden', !this.visionReady || (part >= 1 && !this.loadFailed))
    }
    if (this.overlay.querySelector('.progress')) this.loadBar(part)
  }

  /**
   * The progress bar of the start screen, above "Starting the camera": added when it is not
   * there, then set to `part` (0-1); null takes it away.
   */
  private loadBar(part: number | null): void {
    if (part === null) {
      this.overlay.querySelector('.progress')?.remove()
      this.overlay.querySelector('.progress-text')?.remove()
      return
    }
    if (!this.overlay.querySelector('.progress')) {
      this.overlay.querySelector('.loading-text')?.insertAdjacentHTML('beforebegin', `
        <div class="progress" role="progressbar" aria-label="${t('app.progressLabel')}"><i></i></div>
        <p class="progress-text"></p>
      `)
    }
    const percent = Math.round(part * 100)
    this.overlay.querySelector<HTMLElement>('.progress i')?.style.setProperty('width', `${percent}%`)
    const text = this.overlay.querySelector('.progress-text')
    if (text) text.textContent = t('app.progress', { n: percent })
  }

  /** Waits for the shared model code, with a progress bar on the start screen. False when it failed. */
  private async modelsReady(run: number): Promise<boolean> {
    if (this.loaded < 1 && !this.loadFailed) this.loadBar(this.loaded)
    try {
      await this.loadVision()
    } catch {
      if (run === this.run) this.showLoadError()
      return false
    }
    this.loadBar(null)
    return run === this.run
  }

  /**
   * M mutes, P pauses, Enter plays again; D shows the debug boxes in development. Escape is
   * Back, in nav.ts.
   */
  private handleKey(e: KeyboardEvent): void {
    // A grown-up types a player name: its letters are no shortcuts
    if (e.target instanceof HTMLInputElement) {
      if (e.key === 'Enter') this.overlay.querySelector<HTMLButtonElement>('.play-again-button')?.click()
      return
    }
    if (DEBUG_KEY && (e.key === 'd' || e.key === 'D')) this.showDebug = !this.showDebug
    if (e.key === 'm' || e.key === 'M') this.toggleSound()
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

    // Back, in the same place on every screen but the menu. The hand cursor presses it too,
    // except while the game looks for the players (see startGame)
    this.backButton = document.createElement('button')
    this.backButton.className = 'corner-button back-button'
    this.backButton.hidden = true
    this.backButton.toggleAttribute('data-dwell', true)
    this.backButton.addEventListener('click', () => nav.back())
    app.appendChild(this.backButton)

    // One bar at the bottom for the small buttons, inside the safe area of the screen
    this.bar = document.createElement('div')
    this.bar.className = 'bar'
    this.bar.innerHTML = `
      <button class="corner-button quick-button">
        <img class="quick-art" src="${artUrl(GEAR_ART)}" alt=""><span class="quick-fallback" aria-hidden="true">⚙️</span>
      </button>
      <button class="corner-button settings-button" data-dwell>
        <img class="quick-art" src="${artUrl(GEAR_ART)}" alt=""><span class="quick-fallback" aria-hidden="true">⚙️</span> <span class="bar-label settings-label"></span>
      </button>
      <button class="corner-button help-button" data-dwell><span class="help-icon" aria-hidden="true">?</span><span class="bar-label help-label"></span></button>
      <span class="bar-gap"></span>
      <button class="corner-button profile-button" data-dwell><span class="profile-dot" aria-hidden="true"></span><span class="bar-name"></span></button>
      <button class="corner-button stickers-button" data-dwell><span aria-hidden="true">⭐</span><span class="bar-label stickers-label"></span></button>
      <button class="corner-button sound-toggle"></button>
    `
    app.appendChild(this.bar)
    // Offline before the first visit: the gear emoji instead of the picture
    for (const img of this.bar.querySelectorAll<HTMLImageElement>('.quick-art')) {
      img.addEventListener('error', () => img.remove(), { once: true })
    }
    this.quickButton = this.bar.querySelector('.quick-button')!
    this.quickButton.addEventListener('click', () => this.pauseGame())
    this.bar.querySelector('.settings-button')!.addEventListener('click', () => this.openSettings())
    // On the menu the app tour; while a game looks for the players, the tutorial of the game
    this.bar.querySelector('.help-button')!.addEventListener('click', () => {
      this.voice.unlock()
      if (this.phase === 'PLAYING') this.openTutorial()
      else this.openHelp()
    })
    this.bar.querySelector('.profile-button')!.addEventListener('click', () => this.openProfiles())
    this.bar.querySelector('.stickers-button')!.addEventListener('click', () => this.openStickerBook())
    this.soundButton = this.bar.querySelector('.sound-toggle')!
    this.soundButton.addEventListener('click', () => this.toggleSound())
    this.updateSoundButton(this.audio.muted)
    this.setBar('plain')
    // The Settings screen saves music and voice volume; they apply at once
    settings.subscribe(({ music, voice }) => {
      this.audio.setMusicVolume(music)
      this.voice.setVolume(voice)
    })
    // One target per display mode, at the bottom edge, clear of the HUD at the top and of the middle panel (styles.css)
    this.modeTargets = document.createElement('div')
    this.modeTargets.className = 'mode-targets hidden'
    this.modeTargets.innerHTML = DISPLAY_MODES.map((mode) => `<button class="mode-target" data-display="${mode}" data-dwell>
        <img class="mode-target-art" src="${artUrl(displayInfo(mode).art)}" alt=""><span class="mode-target-label"></span></button>`).join('')
    // A picture that cannot load (offline before the first load): the label stays
    for (const img of this.modeTargets.querySelectorAll('img')) img.addEventListener('error', () => img.remove(), { once: true })
    app.appendChild(this.modeTargets)
    this.showLanguage()
    // A new language in Settings: the bar, the corner buttons and the page show it at once.
    // The Settings screen draws itself again, and the menu when Back shows it.
    onLangChange(() => this.showLanguage())
    for (const target of this.modeTargets.querySelectorAll<HTMLButtonElement>('.mode-target')) {
      target.addEventListener('click', () => this.chooseDisplay(target.dataset.display as DisplayMode))
    }
    this.handsFree = new HandsFree(app, (quarter) => {
      this.audio.tone(quarter === 4 ? 1320 : 660 + quarter * 110, { duration: 0.07, volume: 0.12, type: 'triangle' })
    })
  }

  /** The text of the parts that stay on the page: the page title, the bar, Back and the display targets. */
  private showLanguage(): void {
    document.documentElement.lang = lang()
    document.title = t('app.title')
    this.backButton.innerHTML = `<span aria-hidden="true">←</span> ${t('bar.back')}`
    this.quickButton.setAttribute('aria-label', t('bar.quick'))
    this.bar.querySelector('.settings-label')!.textContent = t('bar.settings')
    this.bar.querySelector('.settings-button')!.setAttribute('aria-label', t('bar.settings'))
    this.bar.querySelector('.stickers-label')!.textContent = t('bar.stickers')
    this.bar.querySelector('.stickers-button')!.setAttribute('aria-label', t('bar.stickers'))
    this.bar.querySelector('.help-label')!.textContent = t('bar.help')
    this.bar.querySelector('.help-button')!.setAttribute('aria-label', t('bar.help'))
    for (const target of this.modeTargets.querySelectorAll<HTMLButtonElement>('.mode-target')) {
      const { label } = displayInfo(target.dataset.display as DisplayMode)
      target.querySelector('.mode-target-label')!.textContent = label
      target.setAttribute('aria-label', t('look.showAs', { look: label }))
    }
    this.updateSoundButton(this.audio.muted)
    this.showProfileButton()
  }

  private setBar(screen: BarScreen): void {
    this.bar.dataset.screen = screen
  }

  /** Where the best score of a game is saved: one best per level. */
  private bestKey(mode: ModeInfo): string {
    return bestKey(mode.id, this.level)
  }

  /** Mutes or unmutes, saves it, and says "Sound on!" when it comes back. True when muted. */
  private toggleSound(): boolean {
    this.voice.unlock()
    const muted = this.audio.toggleMute()
    if (muted) this.voice.stop()
    else void this.voice.say(SAY_SOUND_ON, { interrupt: true })
    saveSetting(MUTE_KEY, muted ? 'on' : 'off')
    this.updateSoundButton(muted)
    return muted
  }

  private updateSoundButton(muted: boolean): void {
    this.soundButton.textContent = muted ? '🔇' : '🔊'
    this.soundButton.setAttribute('aria-label', muted ? t('bar.soundOn') : t('bar.soundOff'))
  }

  /**
   * The Settings screen (SettingsScreen.ts): Look, Sound, Camera and Players. It holds the
   * choices that were loose buttons on the menu; the menu keeps one Settings button.
   */
  private openSettings(): void {
    if (this.phase !== 'READY') return
    let screen = this.showSettings()
    nav.push({ name: 'settings', show: () => { screen = this.showSettings() }, leave: () => screen.stop() })
  }

  /**
   * The tour of the app (appTour.ts): from the Help button, and by itself on the first visit.
   * Without a tap the voice may stay silent until the first tap on Next (iOS, Chrome).
   */
  private openHelp(): void {
    if (this.phase !== 'READY') return
    openTour(APP_TOUR, { root: this.app, voice: this.voice, handsFree: this.handsFree })
  }

  private showSettings(): SettingsScreen {
    this.voice.unlock()
    this.setOverlay('<div class="settings-host"></div>', 'settings')
    this.setBar('none')
    return new SettingsScreen(this.overlay.querySelector<HTMLElement>('.settings-host')!, {
      audio: this.audio,
      voice: this.voice,
      level: () => this.level,
      setLevel: (level) => {
        this.level = level
        saveLevel(level)
      },
      player: () => ({ name: escapeHtml(displayName(this.profiles.active)), color: this.profiles.active.color }),
      players: () => this.openProfiles(),
      parents: () => this.openParents(),
      toggleSound: () => this.toggleSound(),
      roomSetup: () => this.openRoomSetup()
    })
  }

  /** The "My toy" screen of Toy Hero (ToyScreen.ts), from the menu while a toy is kept. */
  private openMyToy(): void {
    if (this.phase !== 'READY') return
    const show = async (): Promise<void> => {
      // A chunk of its own, so the menu does not download it (scripts/size-budget.json)
      const { myToyHtml, wireMyToy } = await import('./ToyScreen')
      if (nav.current.name !== 'toy') return
      this.setOverlay(myToyHtml(), 'settings')
      this.setBar('none')
      wireMyToy(this.overlay, { make: () => this.switchGame('toyhero'), forgotten: () => nav.back() })
    }
    nav.push({ name: 'toy', show })
    void show()
  }

  /** The "For parents" screen (ParentsScreen.ts), on top of Settings; Back goes to Settings. */
  private openParents(): void {
    const show = async (): Promise<void> => {
      // A chunk of its own with its long text, so the menu does not download it (scripts/size-budget.json)
      const { parentsHtml } = await import('./ParentsScreen')
      if (nav.current.name !== 'parents') return
      this.setOverlay(parentsHtml(), 'settings')
      this.setBar('none')
    }
    nav.push({ name: 'parents', show })
    void show()
  }

  private showLoading(): void {
    this.phase = 'LOADING'
    this.setOverlay(`
      <img class="loading-art" src="${spriteUrl('star')}" alt="">
      <h1 class="title">${t('app.title')}</h1>
      <p class="loading-text">${t('app.loading')}</p>
    `)
  }

  /** Shown for a moment before the reload to a new version; LOADING keeps the menu from starting a game. */
  private showUpdating(): void {
    this.phase = 'LOADING'
    this.setOverlay(`
      <img class="state-art" src="${artUrl(SCREEN_ART.newVersion)}" data-fallback="${spriteUrl('star')}" alt="">
      <h1 class="title">${t('app.newGames')}</h1>
      <p class="loading-text">${t('app.updating')}</p>
    `)
  }

  private showModeSelect(): void {
    this.phase = 'READY'
    // A poster on the stage per game, with badges for the age, the players and the body need
    const badge = ({ icon, text, label }: Badge, kind: string): string =>
      `<span class="poster-badge badge-${kind}" title="${label}"><span aria-hidden="true">${icon}</span>${text}</span>`
    const seatedOn = settings.get().seated
    const card = (mode: ModeInfo): string => {
      const best = this.persistence.getBest(this.bestKey(mode))
      const age = ageBadge(mode.age)
      const players = PLAYER_BADGES[mode.playerCount]
      const body = BODY_BADGES[mode.body]
      // "I play sitting down": a game made for standing says so; it still plays, with easier moves
      const standing = needsStanding(mode, seatedOn)
      return `
        <button class="mode-card poster" data-mode="${mode.id}" data-dwell
          style="--card: ${mode.card.color}; --card-deep: ${mode.card.deep}; --card-ink: ${mode.card.ink ?? 'white'}">
          <span class="poster-art">${this.modeArt(mode, 'mode-art', true)}</span>
          <span class="mode-text">
            <span class="mode-name">${modeTitle(mode)}</span>
            <span class="mode-desc">${modePoster(mode)}</span>
            ${best > 0 ? `<span class="mode-best">${t('menu.best', { score: showScore(mode, best) })}</span>` : ''}
          </span>
          <span class="poster-badges" role="img" aria-label="${age.label}, ${players.label}, ${body.label}${standing ? `, ${STANDING_BADGE.label}` : ''}">
            ${badge(age, 'age')}${badge(players, 'players')}${standing ? badge(STANDING_BADGE, 'standing') : badge(body, 'body')}
          </span>
        </button>
      `
    }
    // One row per kind of game (menuGroups.ts). A row scrolls sideways when it is wider than
    // the screen. The menu shows all games; the menu filter of Settings, when on, hides some.
    const filter = menuFilter(settings.get())
    const shelves = menuRows(MODES, filter).map(({ group, games }) => `
      <section class="shelf" aria-labelledby="shelf-${group.id}">
        <h2 class="shelf-label" id="shelf-${group.id}"><span class="shelf-icon" aria-hidden="true">${group.icon}</span>${group.label}</h2>
        <div class="shelf-row">${games.map(card).join('')}</div>
      </section>
    `).join('')
    this.setOverlay(`
      <div class="spotlights" aria-hidden="true"></div>
      <header class="marquee"><h1 class="title">${t('menu.title')}</h1></header>
      <div class="menu-extras">
        ${filter ? `<button class="filter-bar" data-dwell aria-label="${filterText(filter)}. ${t('menu.showAll')}">
          <span aria-hidden="true">🔎</span>${filterText(filter)} · <b>${t('menu.showAll')}</b></button>` : ''}
        ${this.dailyCard()}
        ${toyBox.picture ? `<button class="toy-chip" data-dwell><span aria-hidden="true">🧸</span>${t('menu.myToy')}</button>` : ''}
      </div>
      <p class="ready-pill hidden" role="status"></p>
      <div class="shelves">${shelves}</div>
      <p class="tip">${t(seatedOn ? 'menu.tip.seated' : 'menu.tip')}</p>
      <button class="tip-button">${t('menu.setupPhone')}</button>
    `, 'menu')
    this.setBar('menu')
    this.showProfileButton()
    this.showProgress(this.loaded)
    this.startMenuMusic()

    this.overlay.querySelector('.tip-button')!.addEventListener('click', () => this.openGuide())
    this.overlay.querySelector('.toy-chip')?.addEventListener('click', () => this.openMyToy())
    // "Show all" turns the filter off; the choices of age and players stay for the next time
    this.overlay.querySelector('.filter-bar')?.addEventListener('click', () => {
      settings.set({ filter: false })
      this.showModeSelect()
    })
    for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('.mode-card, .daily-card')) {
      button.addEventListener('click', () => {
        // Sound, the screen lock and fullscreen may only start in a user gesture (iOS,
        // Android): ask for them in the tap, before any await
        this.voice.unlock()
        this.wake.hold()
        const mode = MODES.find(m => m.id === button.dataset.mode)!
        if (isPhone()) enterFullscreen(rotateReason(mode) !== null)
        this.playGame(mode.id)
      })
    }
    // The error, update and win pictures and the cards out of view go into the art cache, so they
    // also show offline later. They wait until the menu is up, so the first screen loads first.
    whenIdle(() => preloadArt(...Object.values(SCREEN_ART), ...MEDALS.filter(Boolean), ...SMALL_CARDS))
    swapIfIdle()
  }

  /**
   * The menu music, from the first tap on: iOS and the autoplay rules of the browsers play
   * sound only after a tap. It goes on in Settings and the other screens of the menu.
   */
  private startMenuMusic(): void {
    if (!this.audio.unlocked) return
    this.audio.setTrack(MENU_TRACK)
    this.audio.startMusic()
  }

  /** The player button in the bottom bar of the menu: the color and the name of the player who plays. */
  private showProfileButton(): void {
    const button = this.bar.querySelector<HTMLButtonElement>('.profile-button')!
    const profile = this.profiles.active
    const name = displayName(profile)
    button.style.setProperty('--profile', profile.color)
    button.querySelector('.bar-name')!.textContent = name
    button.setAttribute('aria-label', t('bar.player', { name }))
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
        ${this.modeArt(mode, 'daily-art', true)}
        <span class="daily-text">
          <span class="daily-label">${done ? t('daily.done') : t('daily.today')}</span>
          <span class="daily-goal">${challengeText(challenge, this.level, modeTitle(mode))}</span>
        </span>
        ${done ? `<img class="daily-medal" src="${artUrl(MEDALS[3])}" alt="${t('daily.doneAlt')}">` : '<span class="daily-go" aria-hidden="true">▶</span>'}
      </button>
    `
  }

  /**
   * Today's challenge is for this game and the round meets it: it is marked done for the
   * profile who plays. True only the first time on a day.
   */
  private checkDaily(score: number, stars: number, strikes: number): boolean {
    const day = dayKey()
    const challenge = challengeFor(day, MODES.map((m) => m.id))
    if (!challenge || challenge.game !== this.mode.id || this.persistence.dailyDone(day)) return false
    if (!challengeMet(challenge, this.level, score, stars, strikes)) return false
    this.persistence.markDaily(day)
    return true
  }

  /**
   * "Who is playing?" on the menu and in Settings: pick a player, or a grown-up adds one.
   * Back goes to the screen before.
   */
  private openProfiles(): void {
    if (this.phase !== 'READY') return
    this.voice.unlock()
    void this.voice.say(SAY_WHO, { interrupt: true })
    this.setOverlay('')
    new ProfilePanel(this.overlay, this.profiles, () => this.persistence.use(this.profiles.statsKey())).open()
  }

  /**
   * The sticker book of the player who plays, for the current level. In a game (game-over
   * panel, game picker) a held hand or both hands up close it, and the panel from before
   * comes back as it was.
   */
  private openStickerBook(): void {
    const inGame = this.phase === 'PLAYING'
    if (!inGame && this.phase !== 'READY') return
    this.voice.unlock()
    void this.voice.say(SAY_BOOK, { interrupt: true })
    const modes = new Map(MODES.map((m) => [m.id, m]))
    const render = (): void => {
      this.setOverlay(stickerBookHtml({
        games: MODES,
        profile: this.profiles.active,
        level: this.level,
        medal: (id) => this.persistence.getMedal(bestKey(id, this.level)),
        art: (id) => this.modeArt(modes.get(id)!, 'book-art'),
        dailyCount: this.persistence.dailyCount
      }), 'book')
      this.overlay.classList.toggle('scrim', inGame)
      this.showModeTargets(false)
      const close = this.overlay.querySelector<HTMLButtonElement>('.book-close')!
      close.addEventListener('click', () => nav.back())
      if (inGame) this.handsFree.handsUp = close
    }
    if (inGame) {
      this.pushPanel('stickers', render)
    } else {
      nav.push({ name: 'stickers' })
      render()
    }
  }

  /**
   * Opens a panel over a game panel (quick settings, game-over, game list) as a screen of its
   * own. Back brings the panel from before back as it was, then runs `onBack`.
   */
  private pushPanel(name: string, render: () => void, onBack?: () => void): void {
    const saved = [...this.overlay.childNodes]
    const savedClass = this.overlay.className
    const savedBar = this.bar.dataset.screen as BarScreen
    const upButton = this.handsFree.handsUp
    const targets = !this.modeTargets.classList.contains('hidden')
    nav.push({
      name,
      back: () => {
        this.overlay.replaceChildren(...saved)
        this.overlay.className = savedClass
        this.overlay.scrollTop = 0
        this.fitOverlay()
        this.setBar(savedBar)
        this.handsFree.handsUp = upButton
        this.showModeTargets(targets)
        onBack?.()
      }
    })
    render()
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
    this.showToast(profile.name.trim() ? t('welcome.name', { name: profile.name.trim() }) : t('welcome.one'), profile.color)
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

  /**
   * The card picture of a game; the Blender sprite for a game without one, or when it cannot load.
   * `small`: a small menu card. Its picture is the 256 px version, and a card out of view
   * loads when it scrolls near, so the cards in view load first on a slow network.
   */
  private modeArt(mode: ModeInfo, className: string, small = false): string {
    const sprite = spriteUrl(mode.art)
    const card = cardArtUrl(mode.id, small)
    const load = small ? ' loading="lazy" width="256" height="256"' : ''
    return card
      ? `<img class="${className} card-art" src="${card}" data-fallback="${sprite}"${load} alt="">`
      : `<img class="${className}" src="${sprite}"${load} alt="">`
  }

  /** Opens the phone setup guide: by itself on the first start on a phone, and from the menu. */
  private openGuide(): void {
    if (this.phase !== 'READY') return
    saveSetting(GUIDE_KEY, 'seen')
    nav.push({ name: 'guide', show: () => this.showSetupGuide() })
    this.showSetupGuide()
  }

  /**
   * How to set up the phone. An iPhone in Safari also gets the tip to add the game to the home
   * screen, where it runs without the browser bars (iPhone Safari has no fullscreen for pages).
   */
  private showSetupGuide(): void {
    const homeTip = platform() === 'ios' && !isStandalone()
      ? `<p class="card-note">${t('guide.homeTip')}</p>`
      : ''
    this.setOverlay(`
      <div class="panel card guide">
        <img class="state-art guide-art" src="${artUrl(SCREEN_ART.onboarding)}" alt="">
        <h1 class="title card-title">${t('guide.title')}</h1>
        <ol class="guide-steps">
          <li>${t('guide.step1')}</li>
          <li>${t('guide.step2')}</li>
          <li>${t('guide.step3')}</li>
        </ol>
        ${homeTip}
        <div class="game-over-buttons">
          <button class="game-over-button play-again-button guide-done">${t('guide.done')}</button>
          <button class="game-over-button change-game-button guide-room">${t('guide.room')}</button>
        </div>
      </div>
    `)
    this.overlay.querySelector('.guide-done')!.addEventListener('click', () => nav.back())
    this.overlay.querySelector('.guide-room')!.addEventListener('click', () => this.openRoomSetup())
  }

  /**
   * Opens Room setup: zoom and pan the camera view to fit the room, with a live picture. Back
   * and Done go to the screen before (the menu, the guide or Settings).
   */
  private openRoomSetup(): void {
    if (this.phase !== 'READY') return
    nav.push(this.roomScreen)
    void this.startRoomSetup()
  }

  private async startRoomSetup(): Promise<void> {
    this.phase = 'STARTING'
    const run = ++this.run
    this.wake.hold()
    this.setOverlay(`<p class="loading-text">${t('app.startingCamera')}</p>`)
    const needs: VisionNeeds = { people: 2, hands: 0, faces: false, objects: false }
    this.vision.preload(needs, true)
    const again = (): void => {
      this.phase = 'READY'
      void this.startRoomSetup()
    }
    // Its own chunk, like the calibration code: the menu does not download it (scripts/size-budget.json)
    const code = import('./RoomSetup')
    if (!await this.modelsReady(run)) return
    let Setup: typeof RoomSetup
    try {
      Setup = (await code).RoomSetup
    } catch (error) {
      if (run === this.run) this.gameLoadFailed(error, again)
      return
    }
    const onFrame = (frame: PoseFrame): void => {
      updateAvatars(frame, this.vision.aspect)
      // Room setup does not know the players: auto fit frames everyone, for the shape of the game screen
      this.vision.framing.observe(frame.people, performance.now(), screenPart(this.vision.aspect, this.view.width / this.view.height))
    }
    if (!await this.openCamera(run, needs, onFrame, again)) return
    this.phase = 'READY'
    // Frame whoever stands there: one player or two
    this.vision.framing.need = 1
    this.vision.framing.unlock()
    this.setOverlay('', 'setup')
    this.setBar('none')
    this.setup = new Setup(this.overlay, this.vision, () => this.view.width / this.view.height, () => nav.back())
  }

  /** Room setup closed: also stops a camera that is still starting. */
  private stopRoomSetup(): void {
    this.run++
    this.phase = 'READY'
    this.setup?.stop()
    this.setup = null
    this.vision.close()
    this.wake.release()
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
    // A model that still downloads (the first start of a game) is no slow camera
    let lastProgress = 0
    const onProgress = (part: number): void => {
      lastProgress = performance.now()
      if (run === this.run) this.loadBar(part)
    }
    const tooSlow = new Promise<'slow'>((resolve) => {
      const check = (): void => {
        const downloading = CAMERA_WAIT_MS - (performance.now() - lastProgress)
        if (downloading > 0) {
          timer = window.setTimeout(check, downloading)
          return
        }
        // The browser still shows its permission question: give the grown-up time to answer
        void this.cameraPermission().then((state) => {
          if (state === 'prompt') timer = window.setTimeout(check, CAMERA_WAIT_MS)
          else resolve('slow')
        })
      }
      timer = window.setTimeout(check, CAMERA_WAIT_MS)
    })
    try {
      const result = await Promise.race([this.vision.open(needs, onFrame, onProgress), tooSlow])
      if (run !== this.run) {
        // The player went back while the camera started
        if (this.phase !== 'PLAYING' && this.phase !== 'STARTING') this.vision.close()
        return false
      }
      if (result === 'slow') {
        // Turns off the camera if it starts later after all
        this.vision.close()
        this.showError(t('camera.slow'), again)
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
        this.showError(t('camera.blocked', { steps: t(ALLOW_STEPS[platform()]) }), again)
      } else {
        const problem = error instanceof CameraError ? CAMERA_PROBLEMS[error.problem] : undefined
        this.showError(t(problem ?? 'camera.failed'), again)
      }
      return false
    } finally {
      clearTimeout(timer)
      if (run === this.run) this.loadBar(null)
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
        <h1 class="title">${t('error.title')}</h1>
        <p class="error-message">${message}</p>
        <div class="game-over-buttons">
          <button class="game-over-button play-again-button error-button">${reload ? t('error.reload') : t('error.again')}</button>
          ${reload ? '' : `<button class="game-over-button change-game-button error-menu">${t('error.menu')}</button>`}
        </div>
      </div>
    `)
    this.overlay.querySelector('.error-menu')?.addEventListener('click', () => nav.home())
    this.overlay.querySelector('.error-button')!.addEventListener('click', again)
  }

  /**
   * `menu` lays out the game cards; `scrim` keeps the frozen game visible behind a veil; `book`
   * centers the tall sticker book.
   */
  private setOverlay(html: string, kind: 'plain' | 'menu' | 'scrim' | 'setup' | 'book' | 'settings' = 'plain'): void {
    this.overlay.innerHTML = html
    this.overlay.classList.toggle('menu', kind === 'menu')
    this.overlay.classList.toggle('settings-screen', kind === 'settings')
    this.overlay.classList.toggle('setup-screen', kind === 'setup')
    this.overlay.classList.toggle('scrim', kind === 'scrim')
    this.overlay.classList.toggle('book-screen', kind === 'book')
    this.overlay.classList.remove('hidden')
    this.overlay.scrollTop = 0
    // Art that cannot load (offline, not cached yet): the fallback sprite, or no picture
    for (const img of this.overlay.querySelectorAll<HTMLImageElement>('img.card-art, img.state-art, img.win-burst, img.medal, img.book-medal, img.book-daily-medal, img.daily-medal, img.reward-medal, img.display-choice-art')) {
      img.addEventListener('error', () => {
        const fallback = img.dataset.fallback
        if (fallback && img.src !== new URL(fallback, location.href).href) img.src = fallback
        else img.remove()
      })
    }
    if (kind !== 'menu') this.setBar('plain')
    this.fitOverlay()
  }

  /** A panel over a game (game over, quick settings, leave, picker) fits the screen (fitPanel.ts). */
  private fitOverlay(): void {
    const { classList } = this.overlay
    if (classList.contains('scrim') && !classList.contains('book-screen') && !classList.contains('hidden')) fitPanel(this.overlay)
  }

  /**
   * Shows a card and waits until `done` is called, or until the player leaves the start
   * (Back, an error). Returns false in the second case.
   */
  private async showCard(run: number, html: string, wire: (done: () => void) => (() => void) | void): Promise<boolean> {
    this.setOverlay(`<div class="panel card">${html}</div>`)
    let done!: () => void
    const answered = new Promise<void>((resolve) => { done = resolve })
    this.endCardWait = done
    const cleanup = wire(done)
    await answered
    this.endCardWait = null
    cleanup?.()
    return run === this.run
  }

  /**
   * Two or more people, or wide arms, do not fit in a phone held upright (it shows about 60 %
   * of the view width): ask to turn it first.
   */
  private askToRotate(run: number, reason: RotateReason): Promise<boolean> {
    void this.voice.say(SAY_ROTATE[reason], { interrupt: true })
    return this.showCard(run, `
      ${ROTATE_ART}
      <h1 class="title card-title">${t('rotate.title')}</h1>
      <p class="card-text">${t(ROTATE_TEXT[reason])}</p>
      <button class="game-over-button change-game-button card-skip">${t('rotate.skip')}</button>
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
      ${this.modeArt(this.mode, 'mode-art start-art')}
      <h1 class="title card-title">${t('camera.title')}</h1>
      <p class="card-text">${t('camera.why')}</p>
      <button class="game-over-button play-again-button card-allow">${t('camera.allow')}</button>
      <p class="card-note">${t('camera.allowNote')}</p>
    `, (done) => {
      this.overlay.querySelector('.card-allow')!.addEventListener('click', () => {
        // A tap again: sound and the screen lock may start here too
        this.voice.unlock()
        this.wake.hold()
        done()
      })
    })
  }

  /** Opens a game from the menu. */
  private playGame(id: string): void {
    if (this.phase !== 'READY') return
    nav.push(this.gameScreen)
    void this.startGame(id)
  }

  /** Starts the game; "Try again" after an error calls it again. */
  private async startGame(id: string): Promise<void> {
    if (this.phase !== 'READY') return
    this.mode = MODES.find(m => m.id === id)!
    this.phase = 'STARTING'
    const run = ++this.run
    // The menu music stops, and the music of the game loads now: it starts at "Go!"
    this.audio.stopMusic()
    this.audio.setTrack(gameTrack(id))
    // The game code and its sprites load while the cards show and the models get ready
    const loading = this.loadGame(this.mode)
    const tutorial = loadTutorial(id)
    // Its own chunk, like the game code: see `Wizard`
    const wizard = this.mode.calibration?.length ? import('./CalibrationWizard') : null
    const people = this.mode.needs === 'hands' ? 0 : this.mode.maxPeople ?? this.mode.players
    // The models of the game load while the cards show; with the display mode still to pick,
    // only the pose model file (the masks depend on the mode)
    const needs = { people, hands: this.mode.hands ?? 0, faces: this.mode.faces ?? false, objects: this.mode.objects ?? false }
    this.vision.preload(needs, this.sim || loadSetting(DISPLAY_KEY) !== null)

    const rotate = rotateReason(this.mode)
    if (rotate && isPhone() && isPortrait() && !await this.askToRotate(run, rotate)) return
    if (!this.sim && loadSetting(CAMERA_KEY) !== 'ok' && await this.cameraPermission() !== 'granted') {
      if (run !== this.run || !await this.askForCamera(run)) return
    }
    // First start: pick how the players show. Camera is first, so a tap goes on as before
    if (!this.sim && loadSetting(DISPLAY_KEY) === null && !await this.askForDisplay(run)) return

    // The camera takes a moment to start: show the game and how to play it meanwhile
    this.setOverlay(`
      ${this.modeArt(this.mode, 'mode-art start-art')}
      <h1 class="title">${modeTitle(this.mode)}</h1>
      <p class="how-to">${modeDescription(this.mode)}</p>
      <p class="loading-text">${t('app.startingCamera')}</p>
    `)
    // ...and say it, for kids who cannot read yet
    this.introDone = Promise.resolve()
    this.speakFirst(run, () => this.voice.say(sentences(this.mode.title, this.mode.description), { interrupt: true }))
    this.rememberGame(id)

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
      this.Wizard = (await wizard)?.CalibrationWizard ?? this.Wizard
    } catch (error) {
      if (run === this.run) this.gameLoadFailed(error, again)
      return
    }
    const steps = await tutorial
    if (run !== this.run) return
    this.game = game
    this.tutorial = steps && seatedTour(steps, settings.get().seated)
    this.sizeGame(game)
    this.needs = {
      people, hands: this.mode.hands ?? 0, faces: this.mode.faces ?? false, objects: this.mode.objects ?? false, toy: this.mode.toy,
      // "Paint my shirt" and "Team shirts": a team shirt is the color of the player's place
      clothes: shirtPaint(settings.get(), this.mode.teamShirts === true && people > 1, (id) => {
        const place = this.slots.players.findIndex((person) => person?.id === id)
        return place < 0 ? null : PLAYER_COLORS[place % PLAYER_COLORS.length]
      })
    }
    this.lastPersonAt = performance.now()
    if (!await this.openCamera(run, this.needs, (frame) => this.handlePose(frame), again)) return
    // Look for everyone who joins, but auto fit and the start wait only for the players needed
    if (people > 0) this.vision.framing.need = this.mode.players

    this.overlay.classList.add('hidden')
    this.setBar('find')

    this.newRound()
    game.reset()
    this.startWait.reset()
    this.needCalibration = (this.mode.calibration?.length ?? 0) > 0
    this.vision.framing.unlock(this.zoomLimit)
    this.stage = 'find'
    // While the game looks for the players, a raised hand can switch the display mode. Back
    // takes no hand here, so a kid who walks into the picture with a raised hand stays in the game
    this.backButton.toggleAttribute('data-dwell', false)
    this.showModeTargets(true)
    this.handsFree.setEnabled(true)
    this.lastPoseAt = -Infinity
    this.phase = 'PLAYING'
    this.lastFrameTime = performance.now()
    this.gameLoop()
    // First visit: the models and pictures of this game go into the offline caches now
    cacheLoadedFiles()
    // The first start of this game on this device: its tutorial, before the round can start
    if (this.tutorial && firstVisit(this.tutorial.id)) this.openTutorial()
  }

  /**
   * The tutorial of the game, while the game looks for the players: by itself at the first
   * start of the game, and from the "?" in the bar. The round cannot start while it shows
   * (handlePose), and the hand cursor presses its buttons.
   */
  private openTutorial(): void {
    const tour = this.tutorial
    if (!tour || this.tutorialOpen || this.phase !== 'PLAYING' || this.stage !== 'find') return
    this.tutorialOpen = true
    this.showModeTargets(false)
    openTour(tour, { root: this.app, voice: this.voice, handsFree: this.handsFree }, () => {
      this.tutorialOpen = false
      if (this.phase === 'PLAYING' && this.stage === 'find') this.showModeTargets(true)
    })
  }

  /** First start: "See me" (Camera), Shadow or Avatar, as three big buttons. */
  private askForDisplay(run: number): Promise<boolean> {
    void this.voice.say(SAY_DISPLAY, { interrupt: true })
    return this.showCard(run, `
      <h1 class="title card-title">${t('look.title')}</h1>
      <div class="display-choices">
        ${DISPLAY_MODES.map((mode) => {
          const { art, label } = displayInfo(mode)
          return `<button class="game-over-button display-choice" data-display="${mode}">
            <img class="display-choice-art" src="${artUrl(art)}" alt=""><span class="display-choice-label">${mode === 'camera' ? t('look.seeMe') : label}</span></button>`
        }).join('')}
      </div>
      <p class="card-note">${t('look.note')}</p>
    `, (done) => {
      for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('.display-choice')) {
        button.addEventListener('click', () => {
          setDisplayMode(button.dataset.display as DisplayMode)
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
    this.stillDrawn = false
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
    updateAvatars(frame, this.vision.aspect, this.vision.showOnly)
    if (!this.game) return
    const handsOnly = this.mode.needs === 'hands'
    const now = performance.now()
    if (frame.people.length > 0 || (frame.hands?.length ?? 0) > 0) this.lastPersonAt = now
    this.handsFree.update(frame, coverRect(this.view.width, this.view.height, this.vision.aspect), now)
    // The pause panel: the hands point at its buttons, the game gets no poses
    if (this.stage === 'paused') return
    const players = this.slots.update(frame.people, now)
    const seen = handsOnly ? (frame.hands?.length ?? 0) > 0 : this.playersInView(players)
    if (seen) this.lastPoseAt = now
    if (handsOnly ? seen : this.slots.filled > 0) this.anyoneAt = now
    players.forEach((person, i) => { if (person) this.seenAt[i] = now })
    this.part = this.mode.customView ? WHOLE_VIEW : screenPart(this.vision.aspect, this.view.width / this.view.height)
    const { framing } = this.vision
    // Auto fit frames the players only, not a bystander, for the part the screen shows
    framing.observe(players, now, this.part)
    // A 1-player game draws only its player during a round; before it, everyone shows
    const round = this.stage === 'calibrate' || this.inRound
    this.vision.showOnly = round && !handsOnly && (this.mode.maxPeople ?? this.mode.players) === 1 ? players[0]?.id ?? -1 : null
    // Never during the countdown or "Go!"; "come back" (nobody seen) goes first
    const hint = this.stage === 'play' && seen && !handsOnly && now - this.playStart >= GO_MS
      ? edgeHint({
        players: players.map((p) => p?.landmarks ?? null), part: this.part,
        crop: framing.settings.auto ? framing.crop : undefined, zoomed: framing.view.zoom > 1.02,
        body: hintBody(this.mode.body, settings.get().seated), mirror: settings.get().mirror
      })
      : null
    this.edge = this.hintTimer.update(hint, now, this.game.quiet?.())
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
      const free = !this.introPending && !this.tutorialOpen
      const frames = framing.settled && !this.look?.waiting(now)
      if (handsOnly ? !this.handsReady(frame) || !free
        : !this.startWait.update({ found: kidsFound(players, this.mode.players), players: this.mode.players, places: this.places, free, settled: frames }, now)) return
      if (this.needCalibration) this.startCalibration()
      else this.startCountdown(now)
    }
    // The calibration moves would play the game: it gets no poses until the countdown
    if (this.stage === 'calibrate') {
      this.wizard?.update(players, this.vision.aspect, now)
      return
    }
    if (this.anyoneAt === now) this.kidsHere(now)
    // The pictures of the kids need the player numbers, also while the round stands still
    const gameFrame = Object.assign(frame, { players }) satisfies GameFrame
    // The round stands still: the game gets the pose with which it goes on
    if (playClock.stopped) return
    // A hands game also hears when all hands are gone, so its puppets can leave
    if (seen || handsOnly || (this.game.playsOn && this.slots.filled > 0)) {
      frame.timestamp = playClock.now(frame.timestamp)
      this.game.onPose(gameFrame, playClock.now(now))
    }
  }

  /** A hands-only game starts with a hand; for two players, with one on each half of the view. A hand that the model only remembers has the score 0. */
  private handsReady({ hands = [] }: PoseFrame): boolean {
    const halves = new Set(hands.filter((hand) => hand.score > 0).map((hand) => hand.landmarks[HAND.middleKnuckle].x < 0.5))
    return halves.size >= this.mode.players
  }

  /** In a game that goes on with one kid: the side (0 Blue, 1 Pink) of a player who is out of view for more than `ms`, else -1. */
  private absent(now: number, ms: number): number {
    const needed = this.game?.activePlayers?.()
    return this.game?.playsOn?.().findIndex((i) => (needed?.includes(i) ?? true) && now - (this.seenAt[i] ?? -Infinity) > ms) ?? -1
  }

  /** A pose with a kid in it: a round that waits for the kids starts, or goes on, only here. */
  private kidsHere(now: number): void {
    const { stage } = this
    const blink = this.absent(now, 0)
    const away = this.absent(now, GONE_MS)
    if (blink >= 0 && away < 0) return
    if (stage === 'play') {
      if (this.called >= 0 && away < 0) this.stand('ready', now)
    } else if (stage === 'away' && !this.begun) {
      this.startCountdown(now)
    } else if (stage === 'away' && away < 0) {
      this.stand('ready', now)
    } else if (stage === 'away' || (stage === 'ready' && (away >= 0 || now - this.stageAt >= READY_MS)) ||
      (stage === 'countdown' && now - this.countdownStart >= 3 * COUNT_MS)) {
      this.startPlay(now, away)
    }
  }

  /**
   * The players the round needs are in view: once the round is set up, the game's active
   * players (turn-based games), else at least `players` of them.
   */
  private playersInView(players: readonly (TrackedPerson | null)[]): boolean {
    const active = this.inRound ? this.game?.activePlayers?.() : undefined
    if (active) return active.every((i) => players[i])
    return this.slots.filled >= this.mode.players
  }

  /** In a turn-based 2-player game: the player whose turn it is and who is out of view, else -1. */
  private waitingFor(): number {
    if (this.mode.players < 2) return -1
    const active = this.game?.activePlayers?.()
    return active?.find((i) => !this.slots.players[i]) ?? -1
  }

  private newRound(): void {
    playClock.reset()
    this.begun = false
    this.called = -1
    this.hintTimer.newRound()
  }

  /** The round runs or stands still, and is not over: a pause and Back are for the round. */
  private get inRound(): boolean {
    return this.stage === 'play' || this.stage === 'countdown' || this.stage === 'away' || this.stage === 'ready'
  }

  /** How many players the game takes at once. */
  private get places(): number {
    return this.mode.maxPeople ?? this.mode.players
  }

  /** A friend can join this game: it starts with fewer players than it takes. */
  private get friendsWelcome(): boolean {
    return this.mode.needs !== 'hands' && this.places > this.mode.players
  }

  /**
   * How far auto fit may zoom in. A game that friends can join keeps the whole picture, so the
   * camera sees a friend come from the side. So does a running and jumping game: its kids come
   * closer as they run, and it learns how a kid stands from the place in the view.
   */
  private get zoomLimit(): number {
    return this.friendsWelcome || this.mode.body === 'jump' ? 1 : MAX_ZOOM
  }

  private startCalibration(): void {
    this.stage = 'calibrate'
    this.setBar('plain')
    this.handsFree.setEnabled(false)
    this.showModeTargets(false)
    // From now on each player number stays with its kid, so the sizes stay with the right player
    this.slots.lock()
    // The arms go wide: keep the view as auto fit left it
    this.vision.framing.lock()
    // startGame loaded the code for a game with calibration steps
    this.wizard = new this.Wizard!(this.app, this.voice, this.mode.calibration ?? [], this.mode.players, (bodies) => {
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
    // Also the end of a pause: the camera looks for everything again
    this.vision.hold(false)
    this.hintTimer.reset()
    this.edge = null
    this.setBar('play')
    this.handsFree.setEnabled(false)
    // During play one hand held on the gear opens the quick settings; the hands of a
    // hands-only game are its puppets, so there only a touch opens it
    this.handsFree.guard = this.mode.needs === 'hands' ? null : this.quickButton
    this.showModeTargets(false)
    this.slots.lock()
    this.vision.framing.lock()
    this.countdownStart = this.anyoneAt = now
    this.lastCount = 0
  }

  /** Nobody in view, or a kid is back: the round stands still, `away` or `ready`. */
  private stand(stage: 'away' | 'ready', now: number): void {
    this.stage = stage
    this.stageAt = now
    this.hintTimer.reset()
    this.edge = null
    this.called = -1
    if (this.begun) this.stopPlay()
    if (stage === 'ready') this.audio.playCountdown(false)
  }

  /** The time of the round and its music stop; startPlay goes on from the same place. */
  private stopPlay(): void {
    if (playClock.stopped) return
    playClock.stop()
    this.audio.pauseMusic()
  }

  /** "Go!": the round starts, or goes on from where it stood still. With a kid `away` (a side, else -1), the other one plays on without it. */
  private startPlay(now: number, away: number): void {
    this.stage = 'play'
    this.playStart = now
    this.called = away
    if (away < 0) {
      this.audio.playCountdown(true)
      void this.voice.say(COUNT_WORDS[0], { interrupt: true })
    }
    if (this.begun) {
      playClock.go()
      this.audio.resumeMusic()
    } else {
      this.begun = true
      this.audio.startMusic()
    }
  }

  private updateStage(now: number): void {
    if (this.stage === 'calibrate') {
      this.wizard?.tick(now)
      return
    }
    if (this.stage === 'find') {
      if (!this.introPending && !this.tutorialOpen && now - this.lastPoseAt > FIND_SPEAK_MS) {
        const line = this.findHint()
        if (line) void this.voice.say(line, { repeatAfter: FIND_REPEAT_MS })
      }
      return
    }
    const gone = now - this.anyoneAt
    if (this.stage === 'play') {
      if (gone > LOST_MS && !this.game?.waits) this.stand('away', now)
      else if (this.called < 0) this.called = this.absent(now, LOST_MS)
      return
    }
    if (this.stage !== 'countdown' && this.stage !== 'ready') return
    if (gone >= GONE_MS) {
      this.stand('away', now)
      return
    }
    if (this.stage === 'ready') return
    const count = Math.max(1, 3 - Math.floor((now - this.countdownStart) / COUNT_MS))
    if (count !== this.lastCount) {
      this.lastCount = count
      this.audio.playCountdown(false)
      void this.voice.say(COUNT_WORDS[count], { interrupt: true })
    }
  }

  /** The find hint asks a seated kid to sit, not to step back; hands-only games keep their own. */
  private seatedFind(): boolean {
    return settings.get().seated && this.mode.needs !== 'hands'
  }

  /** Spoken while the shell waits for the players (English, see findText for the screen), if a recording fits the text. */
  private findHint(): string | undefined {
    if (this.seatedFind()) return SEATED_FIND_HINTS[this.mode.players]
    return this.mode.findHint ?? (this.mode.players === 2 ? FIND_TWO : undefined)
  }

  /** Shown while the shell waits for the players. */
  private findText(): string {
    if (this.seatedFind()) return t(SEATED_FIND_TEXT[this.mode.players])
    const own = modeFindHint(this.mode)
    if (own !== undefined) return own
    const text = t(FIND_TEXT[this.mode.players])
    return this.friendsWelcome ? `${text} ${t('find.friends')}` : text
  }

  private updateHint(now: number): void {
    let text = ''
    let big = false
    // While the tutorial shows, it talks and covers the screen: no hint over it
    if (this.stage === 'find' && !this.tutorialOpen) {
      // Nobody at all in the picture: maybe the camera points the wrong way, or the room is dark
      const nobody = now - this.lastPersonAt > NOBODY_MS
      const seatedOn = settings.get().seated
      text = nobody ? t(seatedOn ? 'find.seated.nobody' : 'find.nobody') : this.findText()
      if (nobody && !this.introPending) void this.voice.say(seatedOn ? SEATED_NOBODY_HINT : NOBODY_HINT, { repeatAfter: FIND_REPEAT_MS })
    } else if (this.stage === 'countdown') {
      text = String(this.lastCount)
      big = true
    } else if (this.stage === 'play' && this.called < 0 && now - this.playStart < GO_MS) {
      text = t('play.go')
      big = true
    } else if (this.stage === 'ready') {
      text = t('play.ready')
    } else if (this.stage === 'play' && this.called >= 0) {
      text = t('play.comeBackOne', { name: `${PLAYER_SYMBOLS[this.called]} ${playerName(this.called)}` })
      void this.voice.say(this.called === 0 ? 'Where is Blue?' : 'Where is Pink?', { repeatAfter: LOST_REPEAT_MS })
    } else if (this.stage === 'away' || (this.stage === 'play' && now - this.lastPoseAt > LOST_MS)) {
      const waiting = this.stage === 'away' ? -1 : this.waitingFor()
      const comeBack = this.mode.needs === 'hands' ? 'Come back! Hold up your hands'
        : this.mode.players === 2 ? 'Come back! The camera can’t see you both' : 'Come back! The camera can’t see you'
      const comeBackText = this.mode.needs === 'hands' ? t('play.comeBackHands')
        : this.mode.players === 2 ? t('play.comeBackBoth') : t('play.comeBack')
      text = waiting >= 0 && this.mode.needs !== 'hands' ? t('play.waitingFor', { n: waiting + 1 }) : comeBackText
      void this.voice.say(waiting >= 0 ? `Player ${waiting + 1}, it’s your turn!` : comeBack, { repeatAfter: LOST_REPEAT_MS })
    } else if (this.stage === 'play' && this.edge?.first) {
      const { what, players } = this.edge
      // A seated kid moves, and does not step
      const seatedHint = settings.get().seated ? SEATED_HINTS[what] : undefined
      text = t(seatedHint ? seatedHint.text as ShellKey : HINT_TEXT[what])
      if (players.length < this.slots.filled) {
        // Only the kid it is for: the screen names them. The voice has no line with a name, so it says nothing
        text = t('hint.for', { names: players.map((i) => `${PLAYER_SYMBOLS[i]} ${playerName(i)}`).join(' + '), hint: text })
      } else if (this.edge !== this.spoken) {
        void this.voice.say(seatedHint?.say ?? HINT_SAY[what])
      }
      this.spoken = this.edge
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

  /** `frameTime`: the frame start that requestAnimationFrame gives; none when called directly. */
  private gameLoop = (frameTime?: number): void => {
    if (this.phase !== 'PLAYING' || !this.game) return

    const now = performance.now()
    // Cap the step so a stalled frame does not teleport objects
    const deltaTime = Math.min(now - this.lastFrameTime, 50)
    this.lastFrameTime = now

    this.updateStage(now)
    // The time of the round, for the game
    const time = playClock.now(now)
    if (this.stage === 'play') {
      const result = this.game.update(deltaTime, time)
      if (result) this.endRound(result)
      // A freeze that starts now, after the last pose: no hint on this frame, and no voice line
      if (this.edge && this.game.quiet?.()) this.edge = this.hintTimer.hide()
    }
    // Slow frames during play: draw fewer pixels (smooth again for a while: more). The frame
    // starts, not the run times, show the missed screen refreshes. Before render, since a resize
    // clears the canvas
    if (this.stage === 'play' && this.resolution.tick(frameTime ?? now, this.view.dpr, screenDpr())) this.handleResize()
    if (this.stage === 'paused') {
      // Behind the pause panel nothing moves: the picture stays (see stillDrawn)
      const revision = this.vision.layers.revision
      if (!this.stillDrawn || revision !== this.stillRevision) {
        this.game.render(time, this.showDebug)
        this.stillDrawn = true
        this.stillRevision = revision
      }
    } else {
      this.game.render(time, this.showDebug)
      if (this.stage === 'find' && this.mode.needs !== 'hands') this.drawFindGuide()
      if ((this.stage === 'countdown' || this.stage === 'play') && this.mode.needs !== 'hands' && !this.mode.customView) {
        drawEdgeMarkers(getGameContext(this.canvas), this.view.width, this.view.height, this.part, this.slots.players, hintBody(this.mode.feet ? this.mode.body : 'arms', settings.get().seated))
      }
      if (this.stage === 'play' && this.edge && !this.edge.first) this.drawHintArrow(this.edge)
    }
    this.updateHint(now)

    this.animationId = requestAnimationFrame(this.gameLoop)
  }

  /** The later hints of a round: a small arrow over the head of the kid, or in the middle in a game with a view of its own. */
  private drawHintArrow({ what, players }: ShownHint): void {
    const { width, height } = this.view
    for (const i of players) {
      const nose = this.slots.players[i]?.landmarks[LM.nose]
      if (!nose) continue
      const x = this.mode.customView ? width * (i + 1) / (this.places + 1) : screenX(this.part, nose.x) * width
      const y = this.mode.customView ? height * 0.3 : screenY(this.part, nose.y) * height - height * 0.16
      drawHintArrow(getGameContext(this.canvas), width, height, x, y, what, PLAYER_COLORS[i % PLAYER_COLORS.length], settings.get().mirror)
    }
  }

  /**
   * While the game looks for the players: a body outline per player over the game scene.
   * The game draws the players it already found in the display mode; the whole camera
   * picture (the room) never shows here, only in Room setup.
   */
  private drawFindGuide(): void {
    const { width, height } = this.view
    const rect = coverRect(width, height, this.vision.aspect)
    const outlines = outlineCount(this.slots.filled, this.mode.players, this.places)
    drawFindGuide(getGameContext(this.canvas), width, height, rect, outlines, this.slots.players, this.part, (this.mode.feet ?? false) && !settings.get().seated)
  }

  /**
   * The quick settings panel (QuickPanel.ts), from the gear, P or a held hand: the game
   * stands still, and the hands can press its buttons.
   */
  private pauseGame(): void {
    if (!this.freeze()) return
    nav.push(this.quickScreen)
    this.setOverlay(quickPanelHtml(this.audio.muted), 'scrim')
    const goOn = wireQuickPanel(this.overlay, {
      look: (mode) => this.chooseDisplay(mode),
      toggleSound: () => this.toggleSound(),
      goOn: () => nav.back(),
      moreGames: () => this.openPicker(),
      menu: () => nav.home()
    })
    this.handsFree.setEnabled(true)
    this.handsFree.handsUp = goOn
  }

  /**
   * Stops the round where it is, for the quick settings or "Leave the game?". False when no
   * round runs (before the countdown, game over).
   */
  private freeze(): boolean {
    if (this.phase !== 'PLAYING' || !this.inRound) return false
    this.pausedStage = this.stage
    this.stage = 'paused'
    // The pause panel needs only the hand cursor: no silhouettes, faces or things meanwhile
    this.vision.hold(true)
    this.stillDrawn = false
    if (this.begun) this.stopPlay()
    void this.voice.say(SAY_PAUSED, { interrupt: true })
    this.backButton.toggleAttribute('data-dwell', true)
    return true
  }

  /**
   * Back in a game. In a round (countdown, play) the game stands still and asks "Leave the
   * game?", so a kid does not lose a round by accident; true then. False: Back goes to the
   * menu (start screen, cards, finding the players, calibration, game-over panel, error).
   */
  private askToLeave(): boolean {
    if (!this.freeze()) return false
    // No, or Back again: the round goes on after 3-2-1
    this.pushPanel('leave-game', () => this.showLeaveQuestion(), () => this.resumeGame())
    return true
  }

  /**
   * "Leave the game?" Yes goes to the menu; No, Back and both hands up stay. In games that run
   * the hand model, a thumbs up says Yes.
   */
  private showLeaveQuestion(): void {
    const thumbs = this.needs.hands > 0
    this.setOverlay(`
      <div class="panel">
        <h1 class="title">${t('leave.title')}</h1>
        <div class="game-over-buttons leave-buttons">
          <button class="game-over-button change-game-button leave-yes" data-dwell>${t('leave.yes')}</button>
          <button class="game-over-button play-again-button leave-no" data-dwell>${t('leave.no')}</button>
        </div>
        <p class="hands-hint">${t(thumbs ? 'leave.hintThumb' : 'leave.hint')}</p>
      </div>
    `, 'scrim')
    const no = this.overlay.querySelector<HTMLButtonElement>('.leave-no')!
    const yes = this.overlay.querySelector<HTMLButtonElement>('.leave-yes')!
    no.addEventListener('click', () => nav.back())
    yes.addEventListener('click', () => nav.home())
    this.handsFree.setEnabled(true)
    this.handsFree.handsUp = no
    this.handsFree.thumbsUp = yes
    this.showModeTargets(false)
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
  private openPicker(): void {
    this.pushPanel('picker', () => this.showPicker())
  }

  private showPicker(): void {
    const recent = this.recentGames()
    const ids = [...recent, ...MODES.map((m) => m.id).filter((id) => !recent.includes(id))].slice(0, PICKER_GAMES)
    void this.voice.say(SAY_PICK, { interrupt: true })
    this.setOverlay(`
      <div class="panel picker">
        <h1 class="title">${t('picker.title')}</h1>
        <div class="picker-games">
          ${ids.map((id) => {
            const mode = MODES.find((m) => m.id === id)!
            return `
              <button class="mode-card picker-card" data-game="${id}" data-dwell
                style="--card: ${mode.card.color}; --card-deep: ${mode.card.deep}; --card-ink: ${mode.card.ink ?? 'white'}">
                ${this.modeArt(mode, 'mode-art', true)}
                <span class="mode-name">${modeTitle(mode)}</span>
              </button>
            `
          }).join('')}
        </div>
        <div class="game-over-buttons">
          <button class="game-over-button change-game-button all-games-button" data-dwell>${t('picker.all')}</button>
          <button class="game-over-button stickers-panel-button" data-dwell>${t('panel.stickers')}</button>
        </div>
        <p class="hands-hint">${t('picker.hint')}</p>
      </div>
    `, 'scrim')
    for (const card of this.overlay.querySelectorAll<HTMLButtonElement>('.picker-card')) {
      card.addEventListener('click', () => this.switchGame(card.dataset.game!))
    }
    this.overlay.querySelector('.all-games-button')!.addEventListener('click', () => nav.home())
    this.overlay.querySelector('.stickers-panel-button')!.addEventListener('click', () => this.openStickerBook())
    this.handsFree.setEnabled(true)
    this.showModeTargets(false)
  }

  /** Starts another game from the picker: the camera starts again with what that game needs. */
  private switchGame(id: string): void {
    nav.home()
    this.wake.hold()
    this.playGame(id)
  }

  private endRound(result: RoundResult): void {
    this.stage = 'over'
    // Until the next countdown the view follows the kids again, who may stand elsewhere now
    this.vision.framing.unlock(this.zoomLimit)
    this.audio.stopMusic()
    if (result.toy) {
      void this.showToy(result.toy)
      return
    }
    const record = result.record ?? true
    const key = this.bestKey(this.mode)
    const isBest = this.persistence.submit(key, result.score, record, this.mode.scoreIsTime)
    const best = this.persistence.getBest(key)
    const sticker = record && this.persistence.addMedal(key, result.rating)
    const daily = record && this.checkDaily(result.score, result.rating, result.strikes ?? 0)
    // A fanfare and a confetti burst for a winner, a new best or a good round; a soft "aww" otherwise
    const celebrate = isBest || this.mode.players === 2 || result.rating >= 2
    if (celebrate) {
      this.audio.playWin()
    } else {
      this.audio.playGameOver()
    }

    let stars = ''
    for (let i = 0; i < 3; i++) {
      // Earned stars pop in one after the other
      const earned = i < result.rating
      stars += `<img class="rating-star${earned ? ' earned' : ' empty'}" style="--i: ${i}" src="${spriteUrl('star')}" alt="">`
    }

    // The types of RoundResult, so scripts/voice/spoken.mjs finds every headline and cheer of the games
    const headline: NonNullable<RoundResult['headline']> = result.headline ?? { say: 'Game over', text: t('result.gameOver') }
    const cheer: NonNullable<RoundResult['cheer']> = result.cheer ?? (isBest
      ? { say: 'New high score!', text: t('result.newHighScore') }
      : { say: 'Great try!', text: t('result.greatTry') })
    void this.voice.say(sentences(headline.say, cheer.say), { interrupt: true })
    // Games that run the hand model take a thumbs up for "Play again" (HandsFree.thumbsUp)
    const thumbs = this.needs.hands > 0
    const again = thumbs ? SAY_THUMBS_UP : SAY_HANDS_UP
    // Waits for the line above, so the kid hears it right after the cheer
    void this.voice.say(daily ? sentences(SAY_DAILY, again) : sticker ? sentences(SAY_STICKER, again) : again)
    const reward = daily ? { medal: 3, text: t('over.dailyDone') } : sticker ? { medal: result.rating, text: t('over.sticker') } : null
    this.setOverlay(`
      <div class="panel over${isBest ? ' new-best' : ''}">
        ${celebrate ? `<img class="win-burst" src="${artUrl(SCREEN_ART.winBurst)}" alt="">` : ''}
        ${result.rating > 0 ? `<img class="medal" src="${artUrl(MEDALS[result.rating])}" alt="">` : ''}
        <div class="over-result">
          <h1 class="title"${result.headlineColor ? ` style="--headline: ${result.headlineColor}"` : ''}>${headline.text}</h1>
          <p class="final-score">${showScore(this.mode, result.score)}</p>
          <p class="final-level">${result.detail}</p>
          <div class="rating" role="img" aria-label="${t('over.stars', { n: result.rating })}">${stars}</div>
          <p class="cheer">${cheer.text}</p>
          ${record && !isBest && best > 0 ? `<p class="final-best">${t('menu.best', { score: showScore(this.mode, best) })}</p>` : ''}
          ${reward ? `<p class="reward"><img class="reward-medal" src="${artUrl(MEDALS[reward.medal])}" alt="">${reward.text}</p>` : ''}
        </div>
        <div class="over-actions">
          <div class="game-over-buttons">
            <button class="game-over-button play-again-button" data-dwell>${t('over.playAgain')}</button>
            <button class="game-over-button change-game-button" data-dwell>${t('over.moreGames')}</button>
            <button class="game-over-button stickers-panel-button" data-dwell>${t('panel.stickers')}</button>
          </div>
          <p class="hands-hint"><span class="ready-ring" aria-hidden="true"></span>${t(thumbs ? 'over.hintThumb' : 'over.hint')}</p>
        </div>
      </div>
    `, 'scrim')

    const playAgain = this.overlay.querySelector<HTMLButtonElement>('.play-again-button')!
    playAgain.addEventListener('click', () => this.restartGame())
    this.overlay.querySelector('.change-game-button')!.addEventListener('click', () => this.openPicker())
    this.overlay.querySelector('.stickers-panel-button')!.addEventListener('click', () => this.openStickerBook())
    this.handsFree.setEnabled(true)
    this.handsFree.handsUp = playAgain
    this.handsFree.thumbsUp = playAgain
    // Kids who still flap or cheer do not start the next round at once (readyGate.ts)
    this.handsFree.holdOff(this.overlay.querySelector<HTMLElement>('.ready-ring')!, performance.now())
    this.backButton.toggleAttribute('data-dwell', true)
    this.showModeTargets(true)
  }

  /**
   * Toy Hero after the "Wow!": the toy, with "Keep it" (game/toyBox, then Space Flap flies it),
   * "Try again" and "More games". Nothing is saved: no score, no sticker (ToyScreen.ts).
   */
  private async showToy(picture: HTMLCanvasElement): Promise<void> {
    const run = this.run
    // A chunk of its own, so the menu does not download it (scripts/size-budget.json)
    const { toyResultHtml, wireToyResult } = await import('./ToyScreen')
    if (run !== this.run || this.stage !== 'over') return
    this.audio.playWin()
    void this.voice.say(SAY_KEEP_TOY)
    this.setOverlay(toyResultHtml(), 'scrim')
    const keep = wireToyResult(this.overlay, picture, {
      keep: () => {
        toyBox.keep(picture)
        this.switchGame('spaceflap')
      },
      again: () => this.restartGame(),
      more: () => this.openPicker()
    })
    this.handsFree.setEnabled(true)
    this.handsFree.handsUp = keep
    // The kid still holds the toy up: the hands go down first (readyGate.ts)
    this.handsFree.holdOff(this.overlay.querySelector<HTMLElement>('.ready-ring')!, performance.now())
    this.backButton.toggleAttribute('data-dwell', true)
  }

  private restartGame(): void {
    this.overlay.classList.add('hidden')
    // The win music stops; the game music starts again at "Go!"
    this.audio.stopMusic()
    this.newRound()
    this.game?.reset()
    // The players are already in view, so go straight to the countdown
    this.startCountdown(performance.now())
  }

  /**
   * The game closed (Back, Yes on "Leave the game?", Menu, All games): stop it all, for the
   * menu.
   */
  private stopGame(): void {
    let daily = false
    const stage = this.stage === 'paused' ? this.pausedStage : this.stage
    if (this.phase === 'PLAYING' && this.begun && stage !== 'over' && this.game?.quitScore) {
      // A game without an end gives its stars from the score at Back
      const score = this.game.quitScore()
      const key = this.bestKey(this.mode)
      const stars = quitStars(this.mode.id, this.level, score)
      this.persistence.submit(key, score)
      this.persistence.addMedal(key, stars)
      daily = this.checkDaily(score, stars, 0)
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
    // The scenery layers of the game go with it; its next start makes them again (sizeGame)
    releaseLayers()
    this.sized = null
    this.hintText = ''
    this.hint.classList.remove('visible')
    this.look = null
    if (daily) void this.voice.say(SAY_DAILY)
    checkForUpdate()
  }

  private handleResize(): void {
    this.view = fitCanvas(this.canvas, getGameContext(this.canvas), this.resolution.maxDpr)
    this.stillDrawn = false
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
    this.vision.framing.unlock(this.zoomLimit)
  }

  private sizeGame(game: ModeInstance): void {
    if (this.sized?.game === game && this.sized.view === this.view) return
    game.resize(this.view)
    this.sized = { game, view: this.view }
  }

  private pause(): void {
    if (this.isPaused || this.phase !== 'PLAYING') return
    this.isPaused = true
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
      this.animationId = null
    }
    this.vision.pause()
    if (this.begun && this.inRound) this.stopPlay()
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
    if (this.inRound) this.startCountdown(performance.now())
    // Fresh timestamp so the first frame after the pause has a normal step
    this.lastFrameTime = performance.now()
    this.stillDrawn = false
    this.gameLoop()
  }

  destroy(): void {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
    }
    this.vision.destroy()
  }
}

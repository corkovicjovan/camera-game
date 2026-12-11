import { AudioManager } from '../audio/AudioManager'
import { Voice } from '../audio/Voice'
import { CameraError } from '../camera/CameraManager'
import { MODES } from '../modes'
import type { GameFrame, ModeDefinition, ModeInstance, RoundResult } from '../modes/types'
import type { PoseFrame, TrackedPerson } from '../pose/PoseDetector'
import { PlayerSlots } from '../pose/players'
import { artUrl, cardArtUrl, preloadArt } from './art'
import { fitCanvas, getGameContext, NO_INSETS, ResolutionGovernor, type Viewport } from '../renderer/canvas'
import { updateAvatars } from '../renderer/avatar'
import { costumeInfo, displayInfo, displayMode, nextCostume, nextDisplayMode, setCostume, setDisplayMode } from '../renderer/player'
import { loadSprites, spriteUrl } from '../renderer/sprites'
import { checkForUpdate, startUpdates, swapIfIdle } from '../updates'
import { CameraVision } from '../vision/CameraVision'
import { SimVision } from '../vision/SimVision'
import type { VisionNeeds, VisionSource } from '../vision/VisionSource'
import { CalibrationWizard } from './CalibrationWizard'
import { bestKey, LEVEL_INFO, loadLevel, saveLevel, type Level } from './level'
import { isPhone, isPortrait, loadSetting, platform, saveSetting, ScreenWake, type Platform } from './device'
import { PersistenceManager } from './PersistenceManager'
import { RoomSetup } from './RoomSetup'
import type { GamePhase } from './types'

/** Before play: wait until the camera sees the players, calibrate them if the game reads
 *  body sizes, then count down 3-2-1. */
type Stage = 'find' | 'calibrate' | 'countdown' | 'play' | 'over'

/**
 * Which buttons the bottom bar shows: `menu` Room, Voice and sound on a solid bar; `game`
 * Back and sound; `plain` sound only; `none` no bar (Room setup has its own buttons).
 */
type BarScreen = 'menu' | 'game' | 'plain' | 'none'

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
/** `D` shows the debug boxes only in development or with `?debug` in the URL. */
const DEBUG_KEY = import.meta.env.DEV || new URLSearchParams(location.search).has('debug')

const FIND_HINTS: Record<1 | 2, string> = {
  1: 'Step back until the camera can see you',
  2: 'Two players: stand side by side so the camera sees you both'
}
const COUNT_WORDS = ['Go!', 'One', 'Two', 'Three']
const SAY_ROTATE = 'Turn your phone sideways, so you both fit!'
const SAY_CAMERA = 'Ask a grown-up to tap the green button.'
const SAY_BLOCKED = 'The camera is blocked. Ask a grown-up for help.'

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

/** A score as the menu and the game-over panel show it: race times as "38.4 s". */
function showScore(mode: ModeDefinition, score: number): string {
  return mode.scoreIsTime ? `${score.toFixed(1)} s` : String(score)
}

/** Pictures of the error, update and win screens (public/art/screens). */
const SCREEN_ART = {
  cameraBlocked: 'screens/state-camera-blocked.webp',
  offline: 'screens/state-offline.webp',
  newVersion: 'screens/state-new-version.webp',
  winBurst: 'screens/win-burst.webp'
}
/** The medal on the game-over panel for 1, 2 and 3 stars (public/art/objects). */
const MEDALS = ['', 'objects/medal-bronze.webp', 'objects/medal-silver.webp', 'objects/medal-gold.webp']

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
  private persistence = new PersistenceManager()
  /** Age preset, see level.ts. */
  private level: Level = loadLevel()
  private readonly wake = new ScreenWake()
  /** The voice reads the how-to line before the first countdown; the countdown waits for it. */
  private introPending = false
  /**
   * Counts game starts and the ways out of them (Back, an error). A start that awaits the camera
   * or a card checks it afterwards, and stops when the player has gone elsewhere meanwhile.
   */
  private run = 0
  /** Ends the wait for a card (turn the phone, allow the camera) when the player goes back. */
  private endCardWait: (() => void) | null = null

  /** One instance per game, made once the sprites have loaded. */
  private readonly instances = new Map<string, ModeInstance>()
  private mode: ModeDefinition = MODES[0]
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

    try {
      await Promise.all([this.vision.init(), loadSprites()])
    } catch (error) {
      console.error('Init error:', error)
      this.showError('The games could not load. Check the internet connection, then reload the page.', () => location.reload(), true)
      return
    }

    const ctx = getGameContext(this.canvas)
    const shell = this
    for (const mode of MODES) {
      this.instances.set(mode.id, mode.create({
        ctx,
        audio: this.audio,
        voice: this.voice,
        body: this.vision.layers,
        cameraAspect: () => this.vision.aspect,
        get level() { return shell.level },
        best: () => this.persistence.getBest(this.bestKey(mode))
      }))
    }

    // Scenery layers need the sprites, so size the canvas only after they load
    window.addEventListener('resize', () => this.handleResize())
    this.handleResize()
    this.showModeSelect()
  }

  /** M mutes, Escape goes back, Enter plays again; D shows the debug boxes in development. */
  private handleKey(e: KeyboardEvent): void {
    if (DEBUG_KEY && (e.key === 'd' || e.key === 'D')) this.showDebug = !this.showDebug
    if (e.key === 'm' || e.key === 'M') this.toggleSound()
    if (e.key === 'Escape' && this.bar.dataset.screen === 'game') this.goToModeSelect()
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

    // One bar at the bottom for the small buttons, inside the safe area of the screen
    this.bar = document.createElement('div')
    this.bar.className = 'bar'
    this.bar.innerHTML = `
      <button class="corner-button back-button">← Back</button>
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
    this.bar.querySelector('.camera-button')!.addEventListener('click', () => this.showRoomSetup())
    this.displayButton = this.bar.querySelector('.display-button')!
    this.displayButton.addEventListener('click', () => {
      setDisplayMode(nextDisplayMode())
      this.costumeButton = this.bar.querySelector('.costume-button')!
    this.costumeButton.addEventListener('click', () => {
      setCostume(nextCostume())
      this.updateDisplayButton()
    })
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
  }

  private setBar(screen: BarScreen): void {
    this.bar.dataset.screen = screen
  }

  /** Where the best score of a game is saved: one best per level. */
  private bestKey(mode: ModeDefinition): string {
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
    const card = (mode: ModeDefinition): string => {
      const best = this.persistence.getBest(this.bestKey(mode))
      return `
        <button class="mode-card" data-mode="${mode.id}"
          style="--card: ${mode.card.color}; --card-deep: ${mode.card.deep}; --card-ink: ${mode.card.ink ?? 'white'}">
          ${this.modeArt(mode, 'mode-art')}
          <span class="mode-text">
            <span class="mode-name">${mode.title}</span>
            <span class="mode-desc">${mode.description}</span>
            ${best > 0 ? `<span class="mode-best">Best ${showScore(mode, best)}</span>` : ''}
          </span>
        </button>
      `
    }
    // One group per player count, so parents see at a glance which games are for two.
    // On wide screens each group is two rows, so the columns grow with the number of games.
    let columns = 0
    const groups = ([1, 2] as const).map((players) => {
      const modes = MODES.filter(m => m.players === players)
      if (modes.length === 0) return ''
      const cols = Math.ceil(modes.length / 2)
      columns += cols
      return `
        <section class="mode-group" style="--cols: ${cols}">
          <h2 class="group-label">${players === 1 ? '1 player' : '2 players'}</h2>
          <div class="mode-buttons">${modes.map(card).join('')}</div>
        </section>
      `
    }).join('')
    // Age preset: three pictures, so it needs no reading
    const levels = LEVEL_INFO.map(({ icon, name, ages }, i) => `
      <button class="level-button" data-level="${i}" aria-pressed="${i === this.level}"
        aria-label="${name}, ages ${ages}" title="${name} (${ages})">
        <span class="level-icon">${icon}</span><span class="level-name">${name}</span>
      </button>`).join('')
    this.setOverlay(`
      <h1 class="title">Choose a game</h1>
      <div class="level-picker" role="group" aria-label="Who is playing?">${levels}</div>
      <div class="mode-groups" style="--columns: ${columns}">${groups}</div>
      <p class="tip">Stand about two big steps back from the screen.</p>
    `, 'menu')
    this.setBar('menu')

    for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('.level-button')) {
      button.addEventListener('click', () => {
        this.level = Number(button.dataset.level) as Level
        saveLevel(this.level)
        // The cards show the best of the new level
        this.showModeSelect()
      })
    }
    for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('.mode-card')) {
      button.addEventListener('click', () => {
        // Sound may only start in a user gesture (iOS): open it in the tap, before any await
        this.voice.unlock()
        this.wake.hold()
        void this.startGame(button.dataset.mode!)
      })
    }
    // The error, update and win pictures go into the art cache now, so they also show offline later
    preloadArt(...Object.values(SCREEN_ART), ...MEDALS.filter(Boolean))
    swapIfIdle()
  }

  /** The card picture of a game; the Blender sprite for a game without one, or when it cannot load. */
  private modeArt(mode: ModeDefinition, className: string): string {
    const sprite = spriteUrl(mode.art)
    const card = cardArtUrl(mode.id)
    return card
      ? `<img class="${className} card-art" src="${card}" data-fallback="${sprite}" alt="">`
      : `<img class="${className}" src="${sprite}" alt="">`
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

  /** `menu` lays out the game cards; `scrim` keeps the frozen game visible behind a veil. */
  private setOverlay(html: string, kind: 'plain' | 'menu' | 'scrim' | 'setup' = 'plain'): void {
    this.overlay.innerHTML = html
    this.overlay.classList.toggle('menu', kind === 'menu')
    this.overlay.classList.toggle('setup-screen', kind === 'setup')
    this.overlay.classList.toggle('scrim', kind === 'scrim')
    this.overlay.classList.remove('hidden')
    this.overlay.scrollTop = 0
    // Art that cannot load (offline, not cached yet): the fallback sprite, or no picture
    for (const img of this.overlay.querySelectorAll<HTMLImageElement>('img.card-art, img.state-art, img.win-burst, img.medal')) {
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
    this.game = this.instances.get(id)!
    this.sizeGame(this.game)
    this.phase = 'STARTING'
    const run = ++this.run

    if (this.mode.players === 2 && isPhone() && isPortrait() && !await this.askToRotate(run)) return
    if (!this.sim && loadSetting(CAMERA_KEY) !== 'ok' && await this.cameraPermission() !== 'granted') {
      if (run !== this.run || !await this.askForCamera(run)) return
    }

    // The camera takes a moment to start: show the game and how to play it meanwhile
    this.setOverlay(`
      ${this.modeArt(this.mode, 'mode-art start-art')}
      <h1 class="title">${this.mode.title}</h1>
      <p class="how-to">${this.mode.description}</p>
      <p class="loading-text">Starting the camera…</p>
    `)
    this.setBar('game')
    // ...and say it, for kids who cannot read yet
    this.introPending = true
    void this.voice.say(sentences(this.mode.title, this.mode.description), { interrupt: true }).then(() => {
      if (run === this.run) this.introPending = false
    })

    const people = this.mode.needs === 'hands' ? 0 : this.mode.maxPeople ?? this.mode.players
    this.slots.reset(people)
    const again = (): void => {
      this.phase = 'READY'
      // A tap: sound and the screen lock may start here
      this.voice.unlock()
      this.wake.hold()
      void this.startGame(id)
    }
    if (!await this.openCamera(run, { people, hands: this.mode.hands ?? 0 }, (frame) => this.handlePose(frame), again)) return
    // Look for everyone who joins, but auto fit and the start wait only for the players needed
    if (people > 0) this.vision.framing.need = this.mode.players

    this.overlay.classList.add('hidden')
    this.setBar('game')

    this.game.reset()
    this.needCalibration = (this.mode.calibration?.length ?? 0) > 0
    this.vision.framing.unlock()
    this.stage = 'find'
    this.lastPoseAt = -Infinity
    this.phase = 'PLAYING'
    this.lastFrameTime = performance.now()
    this.gameLoop()
  }

  private handlePose(frame: PoseFrame): void {
    updateAvatars(frame, this.vision.aspect)
    if (!this.game) return
    const handsOnly = this.mode.needs === 'hands'
    const now = performance.now()
    const players = this.slots.update(frame.people, now)
    const seen = handsOnly ? (frame.hands?.length ?? 0) > 0 : this.playersInView(players)
    if (seen) this.lastPoseAt = now
    // Auto fit frames the players first; the view then stays put for the round
    if (this.stage === 'find') {
      if (!seen || !this.vision.framing.settled || this.introPending) return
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
      text = this.findHint()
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
    this.updateHint(now)

    this.animationId = requestAnimationFrame(this.gameLoop)
  }

  private endRound(result: RoundResult): void {
    this.stage = 'over'
    this.audio.stopMusic()
    const record = result.record ?? true
    const isBest = this.persistence.submit(this.bestKey(this.mode), result.score, record, this.mode.scoreIsTime)
    const best = this.persistence.getBest(this.bestKey(this.mode))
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
        <div class="game-over-buttons">
          <button class="game-over-button play-again-button">Play again</button>
          <button class="game-over-button change-game-button">Choose another game</button>
        </div>
      </div>
    `, 'scrim')

    this.overlay.querySelector('.play-again-button')?.addEventListener('click', () => this.restartGame())
    this.overlay.querySelector('.change-game-button')?.addEventListener('click', () => this.goToModeSelect())
  }

  private restartGame(): void {
    this.overlay.classList.add('hidden')
    this.setBar('game')
    this.game?.reset()
    // The players are already in view, so go straight to the countdown
    this.startCountdown(performance.now())
  }

  private goToModeSelect(): void {
    if (this.phase === 'PLAYING' && this.stage === 'play' && this.game?.quitScore) {
      this.persistence.submit(this.bestKey(this.mode), this.game.quitScore())
    }

    this.phase = 'READY'
    this.game = null
    this.run++
    this.endCardWait?.()
    this.stopWizard()
    this.introPending = false
    this.voice.stop()
    this.wake.release()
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
    this.showModeSelect()
    checkForUpdate()
  }

  private handleResize(): void {
    this.view = fitCanvas(this.canvas, getGameContext(this.canvas), this.resolution.maxDpr)
    if (this.game) this.sizeGame(this.game)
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

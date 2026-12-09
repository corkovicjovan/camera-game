import { CameraManager } from '../camera/CameraManager'
import { PoseDetector, type BodyBounds } from '../pose/PoseDetector'
import { BodySegmenter } from '../segmentation/BodySegmenter'
import { AudioManager } from '../audio/AudioManager'
import { Renderer, type PlayerView } from '../renderer/Renderer'
import { RunnerRenderer } from '../renderer/RunnerRenderer'
import { fitCanvas, getGameContext } from '../renderer/canvas'
import { loadSprites, spriteUrl } from '../renderer/sprites'
import { VisionLoop } from '../vision/VisionLoop'
import { GameState } from './GameState'
import { RunnerGameState } from './RunnerGameState'
import { PersistenceManager } from './PersistenceManager'
import type { GameMode, GamePhase } from './types'

/** Before play: wait until the camera sees the player, then count down 3-2-1. */
type Stage = 'find' | 'countdown' | 'play'

const COUNT_MS = 800
const GO_MS = 700
/** Show the "come back" hint after the player has been out of view this long. */
const LOST_MS = 1500
/** Time constant for smoothing the drawn player between pose updates. */
const VIEW_SMOOTHING_MS = 70

export class Game {
  private canvas!: HTMLCanvasElement
  private video!: HTMLVideoElement

  private camera!: CameraManager
  private poseDetector!: PoseDetector
  private bodySegmenter!: BodySegmenter
  private vision!: VisionLoop
  private audio!: AudioManager

  private starsRenderer!: Renderer
  private starsState!: GameState
  private runnerRenderer!: RunnerRenderer
  private runnerState!: RunnerGameState

  private gameMode: GameMode = 'stars'
  private phase: GamePhase = 'LOADING'
  private stage: Stage = 'find'
  private countdownStart = 0
  private lastCount = 0
  private playStart = 0
  private lastPoseAt = -Infinity
  private animationId: number | null = null
  private lastFrameTime: number = 0
  private lastMilestone: number = 0

  /** Latest pose (target) and the smoothed position actually drawn (view). */
  private readonly target: PlayerView = { x: 0.5, headY: 0.4 }
  private readonly view: PlayerView = { x: 0.5, headY: 0.4 }

  private isRunnerGameOver: boolean = false
  private lastJumpState: boolean = false
  private showDebug: boolean = false

  private overlay!: HTMLDivElement
  private hint!: HTMLDivElement
  private hintText = ''
  private soundButton!: HTMLButtonElement
  private isPaused: boolean = false
  private persistence: PersistenceManager = new PersistenceManager()
  private isNewHighScore: boolean = false

  async init(): Promise<void> {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement
    this.video = document.getElementById('camera-video') as HTMLVideoElement
    if (!this.canvas || !this.video) {
      throw new Error('Required elements not found')
    }

    this.createDom()

    this.camera = new CameraManager(this.video)
    this.poseDetector = new PoseDetector()
    this.bodySegmenter = new BodySegmenter()
    this.vision = new VisionLoop(this.video, this.poseDetector, this.bodySegmenter, (bounds) => this.handlePoseUpdate(bounds))
    this.audio = new AudioManager()

    const ctx = getGameContext(this.canvas)
    this.starsRenderer = new Renderer(ctx)
    this.runnerRenderer = new RunnerRenderer(ctx)
    this.starsRenderer.setBody(this.bodySegmenter)
    this.runnerRenderer.setBody(this.bodySegmenter)
    this.starsState = new GameState(0, 0)
    this.runnerState = new RunnerGameState(0, 0)

    window.addEventListener('keydown', (e) => {
      if (e.key === 'd' || e.key === 'D') this.showDebug = !this.showDebug
      if (e.key === 'm' || e.key === 'M') this.toggleSound()
    })

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause()
      } else {
        this.resume()
      }
    })

    this.canvas.addEventListener('click', (e) => this.handleCanvasClick(e))

    this.showLoading()

    try {
      await Promise.all([
        this.poseDetector.init(),
        this.bodySegmenter.init(),
        loadSprites()
      ])
    } catch (error) {
      console.error('Init error:', error)
      this.showError('The games could not load. Check the internet connection, then reload the page.', 'reload')
      return
    }

    // Scenery layers need the sprites, so size the canvas only after they load
    window.addEventListener('resize', () => this.handleResize())
    this.handleResize()
    this.showModeSelect()
  }

  private createDom(): void {
    const app = document.getElementById('app')!

    this.hint = document.createElement('div')
    this.hint.className = 'hint'
    app.appendChild(this.hint)

    this.soundButton = document.createElement('button')
    this.soundButton.className = 'sound-toggle'
    this.soundButton.addEventListener('click', () => this.toggleSound())
    app.appendChild(this.soundButton)
    this.updateSoundButton(false)

    this.overlay = document.createElement('div')
    this.overlay.className = 'overlay'
    app.appendChild(this.overlay)
  }

  private toggleSound(): void {
    this.updateSoundButton(this.audio.toggleMute())
  }

  private updateSoundButton(muted: boolean): void {
    this.soundButton.textContent = muted ? '🔇' : '🔊'
    this.soundButton.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off')
  }

  private handleCanvasClick(e: MouseEvent): void {
    if (this.phase !== 'PLAYING') return
    const rect = this.canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const bounds = this.gameMode === 'stars'
      ? this.starsRenderer.getBackButtonBounds()
      : this.runnerRenderer.getBackButtonBounds()
    if (x >= bounds.x && x <= bounds.x + bounds.width && y >= bounds.y && y <= bounds.y + bounds.height) {
      this.goToModeSelect()
    }
  }

  private showLoading(): void {
    this.phase = 'LOADING'
    this.setOverlay(`
      <h1 class="title">Camera Games</h1>
      <p class="loading-text">Loading the games…</p>
    `)
  }

  private showModeSelect(): void {
    this.phase = 'READY'
    this.setOverlay(`
      <h1 class="title">Choose a game</h1>
      <div class="mode-buttons">
        <button class="mode-card stars-card" data-mode="stars">
          <img class="mode-art" src="${spriteUrl('star')}" alt="">
          <span class="mode-name">Catch the Stars</span>
          <span class="mode-desc">Catch stars and hearts. Dodge the storm clouds.</span>
        </button>
        <button class="mode-card runner-card" data-mode="runner">
          <img class="mode-art" src="${spriteUrl('coin')}" alt="">
          <span class="mode-name">Rainbow Runner</span>
          <span class="mode-desc">Move left and right to collect coins. Raise both hands to jump.</span>
        </button>
      </div>
      <p class="tip">Stand about two big steps back from the screen.</p>
    `)

    for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('.mode-card')) {
      button.addEventListener('click', () => this.startGame(button.dataset.mode as GameMode))
    }
  }

  /** Camera errors can be fixed by the player and retried; load errors need a page reload. */
  private showError(message: string, retry: 'menu' | 'reload'): void {
    this.phase = 'ERROR'
    const label = retry === 'menu' ? 'Back to the games' : 'Reload'
    this.setOverlay(`
      <div class="error-message">${message}</div>
      <button class="game-over-button change-game-button error-button">${label}</button>
    `)
    this.overlay.querySelector('.error-button')?.addEventListener('click', () => {
      if (retry === 'menu') {
        this.showModeSelect()
      } else {
        location.reload()
      }
    })
  }

  private setOverlay(html: string, scrim: boolean = false): void {
    this.overlay.innerHTML = html
    this.overlay.classList.toggle('scrim', scrim)
    this.overlay.classList.remove('hidden')
  }

  private async startGame(mode: GameMode): Promise<void> {
    if (this.phase !== 'READY') return
    this.gameMode = mode
    this.phase = 'STARTING'

    const title = mode === 'stars' ? 'Catch the Stars' : 'Rainbow Runner'
    this.setOverlay(`
      <h1 class="title">${title}</h1>
      <p class="loading-text">Starting the camera…</p>
    `)

    try {
      await this.camera.start()
    } catch (error) {
      this.showError(error instanceof Error ? error.message : 'The camera could not start. Try again.', 'menu')
      return
    }

    this.vision.start()
    // Audio may only start after a user gesture; the mode button click counts
    this.audio.init()
    this.overlay.classList.add('hidden')

    if (mode === 'stars') {
      this.starsState.reset()
    } else {
      this.runnerState.reset()
      this.isRunnerGameOver = false
    }

    this.stage = 'find'
    this.lastPoseAt = -Infinity
    this.lastMilestone = 0
    this.phase = 'PLAYING'
    this.lastFrameTime = performance.now()
    this.gameLoop()
  }

  private handlePoseUpdate(bounds: BodyBounds | null): void {
    if (!bounds) return
    const now = performance.now()
    this.lastPoseAt = now
    this.target.x = bounds.centerX
    this.target.headY = bounds.headY

    if (this.stage === 'find') this.startCountdown(now)

    if (this.gameMode === 'stars') {
      this.starsState.setPlayerPosition(bounds.centerX, bounds.leftEdge, bounds.rightEdge, bounds.headY)
      return
    }

    // Raw position for collision: immediate response, no center drift
    this.runnerState.setPlayerPosition(bounds.rawCenterX, bounds.rawBodyWidth)

    // Jump on the rising edge of "both hands up"
    if (bounds.isJumping && !this.lastJumpState && !this.isRunnerGameOver) {
      this.runnerState.triggerJump(now)
      this.audio.playJump()
    }
    this.lastJumpState = bounds.isJumping
  }

  private startCountdown(now: number): void {
    this.stage = 'countdown'
    this.countdownStart = now
    this.lastCount = 0
  }

  private updateStage(now: number): void {
    if (this.stage !== 'countdown') return
    const elapsed = now - this.countdownStart
    const count = 3 - Math.floor(elapsed / COUNT_MS)
    if (count <= 0) {
      this.stage = 'play'
      this.playStart = now
      this.audio.playCountdown(true)
      this.audio.startMusic()
      return
    }
    if (count !== this.lastCount) {
      this.lastCount = count
      this.audio.playCountdown(false)
    }
  }

  private updateHint(now: number): void {
    let text = ''
    let big = false
    if (this.stage === 'find') {
      text = 'Step back until the camera can see you'
    } else if (this.stage === 'countdown') {
      text = String(this.lastCount)
      big = true
    } else if (now - this.playStart < GO_MS) {
      text = 'Go!'
      big = true
    } else if (now - this.lastPoseAt > LOST_MS && !this.isRunnerGameOver) {
      text = 'Come back! The camera can’t see you'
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
    if (this.phase !== 'PLAYING') return

    const now = performance.now()
    // Cap the step so a stalled frame does not teleport objects
    const deltaTime = Math.min(now - this.lastFrameTime, 50)
    this.lastFrameTime = now

    const k = 1 - Math.exp(-deltaTime / VIEW_SMOOTHING_MS)
    this.view.x += (this.target.x - this.view.x) * k
    this.view.headY += (this.target.headY - this.view.headY) * k

    this.updateStage(now)
    if (this.gameMode === 'stars') {
      this.updateStarsMode(deltaTime, now)
    } else {
      this.updateRunnerMode(deltaTime, now)
    }
    this.updateHint(now)

    this.animationId = requestAnimationFrame(this.gameLoop)
  }

  private updateStarsMode(deltaTime: number, now: number): void {
    if (this.stage === 'play') {
      const { caught, missed, leveledUp, powerUpCollected, shieldBlocked } = this.starsState.update(deltaTime, now)

      if (caught.length > 0) {
        this.audio.playCatch()
        this.starsRenderer.triggerShake(3, 100)
        for (const obj of caught) {
          this.starsRenderer.triggerCatchFlash(obj.x, obj.y, obj.type === 'star' ? '#FFD23F' : '#FF5D8F')
        }

        // Milestone every 10 points
        const score = this.starsState.score
        if (score % 10 === 0 && score > this.lastMilestone) {
          this.lastMilestone = score
          this.audio.playMilestone()
          this.starsRenderer.triggerMilestone(score)
          this.starsRenderer.triggerShake(8, 200)
          navigator.vibrate?.([100, 50, 100])
        }
      }

      if (missed.length > 0) {
        this.audio.playBadCatch()
        this.starsRenderer.triggerShake(4, 150)
      }

      if (leveledUp) {
        this.audio.playLevelUp()
        this.starsRenderer.triggerShake(6, 200)
      }

      if (powerUpCollected) {
        this.audio.playPowerUpCollect()
        this.starsRenderer.triggerShake(5, 150)
      }

      if (shieldBlocked) {
        this.audio.playShieldBlock()
        this.starsRenderer.triggerShake(6, 200)
      }
    }

    this.starsRenderer.render(this.starsState, this.view, this.persistence.getHighScore('stars'))
  }

  private updateRunnerMode(deltaTime: number, now: number): void {
    if (this.stage === 'play' && !this.isRunnerGameOver) {
      const result = this.runnerState.update(deltaTime, now)

      for (const obj of result.collected) {
        if (obj.type === 'gem') {
          this.audio.playGemCollect()
        } else {
          this.audio.playCoinCollect()
        }
      }

      if (result.crashed.length > 0) {
        this.audio.playCrash()
        this.runnerRenderer.triggerShake(12, 300)
        navigator.vibrate?.(200)
      }

      if (result.leveledUp) {
        this.audio.playLevelUp()
        this.runnerRenderer.triggerShake(6, 200)
      }

      if (result.gameOver) {
        this.audio.stopMusic()
        this.audio.playGameOver()
        this.isRunnerGameOver = true
        this.showGameOver()
      }
    }

    this.runnerRenderer.render(this.runnerState, this.view.x, this.persistence.getHighScore('runner'))

    if (this.showDebug) {
      this.runnerRenderer.drawDebugCollision(this.runnerState)
    }
  }

  private showGameOver(): void {
    const score = this.runnerState.score
    const level = this.runnerState.config.level
    this.isNewHighScore = this.persistence.updateRunnerScore(score, level)

    // 1 star = 100 points, 2 stars = 300, 3 stars = 500
    const earned = score >= 500 ? 3 : score >= 300 ? 2 : score >= 100 ? 1 : 0
    let stars = ''
    for (let i = 0; i < 3; i++) {
      stars += `<img class="rating-star${i < earned ? '' : ' empty'}" src="${spriteUrl('star')}" alt="">`
    }

    this.setOverlay(`
      <div class="panel">
        <h1 class="title">Game over</h1>
        <p class="final-score">${score}</p>
        <p class="final-level">Level ${level}</p>
        <div class="rating" role="img" aria-label="${earned} of 3 stars">${stars}</div>
        <p class="cheer">${this.isNewHighScore ? 'New high score!' : 'Great try!'}</p>
        <div class="game-over-buttons">
          <button class="game-over-button play-again-button">Play again</button>
          <button class="game-over-button change-game-button">Choose another game</button>
        </div>
      </div>
    `, true)

    this.overlay.querySelector('.play-again-button')?.addEventListener('click', () => this.restartGame())
    this.overlay.querySelector('.change-game-button')?.addEventListener('click', () => this.goToModeSelect())
  }

  private restartGame(): void {
    this.overlay.classList.add('hidden')
    this.runnerState.reset()
    this.isRunnerGameOver = false
    this.isNewHighScore = false
    // The player is already in view, so go straight to the countdown
    this.startCountdown(performance.now())
  }

  private goToModeSelect(): void {
    if (this.phase === 'PLAYING' && this.gameMode === 'stars' && this.stage === 'play') {
      this.persistence.updateStarsScore(this.starsState.score, this.starsState.level, this.starsState.maxCombo)
    }

    this.phase = 'READY'
    this.isRunnerGameOver = false
    this.isNewHighScore = false
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
      this.animationId = null
    }
    this.audio.stopMusic()
    // Stop the camera and models while in the menu; startGame turns them back on
    this.vision.stop()
    this.camera.stop()
    this.hintText = ''
    this.hint.classList.remove('visible')
    this.showModeSelect()
  }

  private handleResize(): void {
    const view = fitCanvas(this.canvas, getGameContext(this.canvas))
    this.starsRenderer.resize(view)
    this.runnerRenderer.resize(view)
    this.starsState.updateDimensions(view.width, view.height)
    this.runnerState.updateDimensions(view.width, view.height)
  }

  private pause(): void {
    if (this.isPaused || this.phase !== 'PLAYING') return
    this.isPaused = true
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
      this.animationId = null
    }
    this.vision.stop()
    this.audio.setSuspended(true)
  }

  private resume(): void {
    if (!this.isPaused) return
    this.isPaused = false
    if (this.phase !== 'PLAYING') return
    this.vision.start()
    this.audio.setSuspended(false)
    // Fresh timestamp so the first frame after the pause has a normal step
    this.lastFrameTime = performance.now()
    this.gameLoop()
  }

  destroy(): void {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
    }
    this.vision.stop()
    this.poseDetector.destroy()
    this.bodySegmenter.destroy()
    this.camera.stop()
  }
}

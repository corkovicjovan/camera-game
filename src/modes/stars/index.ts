import type { ModeDefinition } from '../types'
import { StarsRenderer, type PlayerView } from './StarsRenderer'
import { GameState } from './StarsState'

/** Time constant for smoothing the drawn player between pose updates. */
const VIEW_SMOOTHING_MS = 70

export const mode: ModeDefinition = {
  id: 'stars',
  title: 'Catch the Stars',
  description: 'Catch stars and hearts. Dodge clouds and red Xs.',
  art: 'star',
  card: { color: '#FFC93C', deep: '#E89A00', ink: '#2B2D5B' },
  players: 1,
  order: 10,

  create({ ctx, audio, body, best }) {
    const renderer = new StarsRenderer(ctx)
    renderer.setBody(body)
    const state = new GameState(0, 0)
    const target: PlayerView = { x: 0.5, headY: 0.4 }
    const view: PlayerView = { x: 0.5, headY: 0.4 }
    let lastRender = performance.now()
    let lastMilestone = 0

    return {
      resize(viewport) {
        renderer.resize(viewport)
        state.updateDimensions(viewport.width, viewport.height)
      },

      reset() {
        state.reset()
        lastMilestone = 0
      },

      onPose({ players: [person] }) {
        if (!person) return
        const { bounds } = person
        target.x = bounds.centerX
        target.headY = bounds.headY
        state.setPlayerPosition(bounds.centerX, bounds.leftEdge, bounds.rightEdge, bounds.headY)
      },

      update(deltaTime, now) {
        const { caught, missed, leveledUp, powerUpCollected, shieldBlocked } = state.update(deltaTime, now)

        if (caught.length > 0) {
          audio.playCatch()
          renderer.triggerShake(3, 100)
          for (const obj of caught) {
            renderer.triggerCatchFlash(obj.x, obj.y, obj.type === 'star' ? '#FFD23F' : '#FF5D8F')
          }

          // Milestone every 10 points
          if (state.score % 10 === 0 && state.score > lastMilestone) {
            lastMilestone = state.score
            audio.playMilestone()
            renderer.triggerMilestone(state.score)
            renderer.triggerShake(8, 200)
            navigator.vibrate?.([100, 50, 100])
          }
        }

        if (missed.length > 0) {
          audio.playBadCatch()
          renderer.triggerShake(4, 150)
        }

        if (leveledUp) {
          audio.playLevelUp()
          renderer.triggerShake(6, 200)
        }

        if (powerUpCollected) {
          audio.playPowerUpCollect()
          renderer.triggerShake(5, 150)
        }

        if (shieldBlocked) {
          audio.playShieldBlock()
          renderer.triggerShake(6, 200)
        }
        // Endless: the player leaves with the back button
        return null
      },

      render(now) {
        const k = 1 - Math.exp(-Math.min(now - lastRender, 50) / VIEW_SMOOTHING_MS)
        lastRender = now
        view.x += (target.x - view.x) * k
        view.headY += (target.headY - view.headY) * k
        renderer.render(state, view, best())
      },

      quitScore: () => state.score
    }
  }
}

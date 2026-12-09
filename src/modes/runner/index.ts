import type { ModeDefinition } from '../types'
import { RunnerRenderer } from './RunnerRenderer'
import { RunnerGameState } from './RunnerState'

/** Time constant for smoothing the drawn player between pose updates. */
const VIEW_SMOOTHING_MS = 70

export const mode: ModeDefinition = {
  id: 'runner',
  title: 'Rainbow Runner',
  description: 'Move left and right to collect coins. Raise both hands to jump.',
  art: 'coin',
  card: { color: '#FF5D8F', deep: '#C93367' },
  players: 1,
  order: 20,

  create({ ctx, audio, body, best }) {
    const renderer = new RunnerRenderer(ctx)
    renderer.setBody(body)
    const state = new RunnerGameState(0, 0)
    let targetX = 0.5
    let viewX = 0.5
    let lastRender = performance.now()
    let wasJumping = false

    return {
      resize(viewport) {
        renderer.resize(viewport)
        state.updateDimensions(viewport.width, viewport.height)
      },

      reset() {
        state.reset()
      },

      onPose({ people: [{ bounds }] }, now) {
        targetX = bounds.centerX
        // Raw position for collision: immediate response, no center drift
        state.setPlayerPosition(bounds.rawCenterX, bounds.rawBodyWidth)

        // Jump on the rising edge of "both hands up"
        if (bounds.isJumping && !wasJumping) {
          state.triggerJump(now)
          audio.playJump()
        }
        wasJumping = bounds.isJumping
      },

      update(deltaTime, now) {
        const result = state.update(deltaTime, now)

        for (const obj of result.collected) {
          if (obj.type === 'gem') {
            audio.playGemCollect()
          } else {
            audio.playCoinCollect()
          }
        }

        if (result.crashed.length > 0) {
          audio.playCrash()
          renderer.triggerShake(12, 300)
          navigator.vibrate?.(200)
        }

        if (result.leveledUp) {
          audio.playLevelUp()
          renderer.triggerShake(6, 200)
        }

        if (!result.gameOver) return null
        const score = state.score
        return {
          score,
          detail: `Level ${state.config.level}`,
          // 1 star = 100 points, 2 stars = 300, 3 stars = 500
          rating: score >= 500 ? 3 : score >= 300 ? 2 : score >= 100 ? 1 : 0
        }
      },

      render(now, debug) {
        const k = 1 - Math.exp(-Math.min(now - lastRender, 50) / VIEW_SMOOTHING_MS)
        lastRender = now
        viewX += (targetX - viewX) * k
        renderer.render(state, viewX, best())
        if (debug) renderer.drawDebugCollision(state)
      }
    }
  }
}

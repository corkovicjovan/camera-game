import type { ModeContext, ModeDefinition, ModeInstance, RoundResult } from '../types'
import { LM } from '../../pose/PoseDetector'
import { Scene } from '../../game/art'
import { StarsRenderer, type PlayerView } from './StarsRenderer'
import { GameState, RUSH_MS } from './StarsState'

/** Time constant for smoothing the drawn player between pose updates. */
const VIEW_SMOOTHING_MS = 70
/** Star Rush score for 1, 2 and 3 stars on the game-over panel. */
const RUSH_STARS = [10, 25, 45]
/** A tick every second for the last seconds of a Star Rush round. */
const TICK_SECONDS = 5

/** The game; `roundMs` null is the endless game, else a timed round of that length. */
function create(roundMs: number | null) {
  return (context: ModeContext): ModeInstance => {
    const { ctx, audio, body, best } = context
    // The endless game plays in the morning sky, Star Rush in the evening sky
    const renderer = new StarsRenderer(ctx, roundMs === null ? new Scene('stars-day', 'stars-day-portrait') : new Scene('stars-sky'))
    renderer.setBody(body)
    const state = new GameState(0, 0, roundMs)
    const target: PlayerView = { x: 0.5, headY: 0.4 }
    const view: PlayerView = { x: 0.5, headY: 0.4 }
    let lastRender = performance.now()
    let lastTick = Infinity

    function result(): RoundResult {
      const rating = RUSH_STARS.filter((at) => state.score >= at).length as RoundResult['rating']
      return {
        score: state.score,
        detail: `Level ${state.level} · Best combo ${state.maxCombo}`,
        rating,
        headline: 'Time is up!'
      }
    }

    return {
      resize(viewport) {
        renderer.resize(viewport)
        state.updateDimensions(viewport.width, viewport.height)
      },

      reset() {
        state.reset(context.level)
        lastTick = Infinity
      },

      onPose({ players: [person] }) {
        if (!person) return
        const { bounds, landmarks: lm } = person
        target.x = bounds.centerX
        target.headY = bounds.headY
        // Shoulder to hip height: the body size for the catch zone
        const torso = (lm[LM.leftHip].y + lm[LM.rightHip].y - lm[LM.leftShoulder].y - lm[LM.rightShoulder].y) / 2
        state.setPlayerPosition(bounds.centerX, bounds.leftEdge, bounds.rightEdge, bounds.headY, torso)
      },

      update(deltaTime, now) {
        const { caught, missed, milestone, powerUpCollected, shieldBlocked, ended } = state.update(deltaTime, now)

        if (caught.length > 0) {
          audio.playCatch()
          renderer.triggerShake(3, 100)
          for (const obj of caught) {
            renderer.triggerCatchFlash(obj.x, obj.y, obj.type === 'star' ? '#FFD23F' : '#FF5D8F')
          }
        }

        // Milestone and level up every 10 points
        if (milestone > 0) {
          audio.playMilestone()
          audio.playLevelUp()
          renderer.triggerMilestone(milestone)
          renderer.triggerShake(8, 200)
          navigator.vibrate?.([100, 50, 100])
        }

        if (missed.length > 0) {
          audio.playBadCatch()
          renderer.triggerShake(4, 150)
        }

        if (powerUpCollected) {
          audio.playPowerUpCollect()
          renderer.triggerShake(5, 150)
        }

        if (shieldBlocked) {
          audio.playShieldBlock()
          renderer.triggerShake(6, 200)
        }

        if (ended) return result()
        const second = Math.ceil(state.timeLeft / 1000)
        if (second <= TICK_SECONDS && second < lastTick) {
          lastTick = second
          audio.tone(second <= 3 ? 1320 : 990, { duration: 0.06, type: 'square', volume: 0.07 })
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

      // Only the endless game saves its score on Back; a timed round saves at its end
      quitScore: roundMs === null ? () => state.score : undefined
    }
  }
}

export const mode: ModeDefinition = {
  id: 'stars',
  title: 'Catch the Stars',
  description: 'Catch stars and hearts. Dodge clouds and red Xs.',
  art: 'star',
  card: { color: '#FFC93C', deep: '#E89A00', ink: '#2B2D5B' },
  players: 1,
  order: 10,
  create: create(null)
}

/** The timed menu entry, see src/modes/stars-rush. */
export const rushMode: ModeDefinition = {
  id: 'stars-rush',
  title: 'Star Rush',
  description: 'Catch as many stars as you can in 90 seconds.',
  art: 'star',
  card: { color: '#FF9F1C', deep: '#D46F00', ink: '#2B2D5B' },
  players: 1,
  order: 11,
  create: create(RUSH_MS)
}

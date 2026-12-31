import type { ModeContext, ModeDefinition, ModeInstance, RoundResult } from '../types'
import { Scene } from '../../game/art'
import { StarsRenderer, type PlayerView } from './StarsRenderer'
import { GameState, RUSH_MS } from './StarsState'
import { t } from './text'
import { simProgress } from '../progress'
import { SeatedLean } from './lean'
import { displayMode } from '../../renderer/player'

declare global {
  interface Window {
    /** The running Catch the Stars or Star Rush rules, in the simulator (`?sim`), for test scripts. */
    stars?: GameState
  }
}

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
    renderer.setBody(body, () => context.cameraAspect())
    const state = new GameState(0, 0, roundMs)
    if (window.sim) window.stars = state
    const view: PlayerView = { x: 0.5, body: 0.5 }
    /** Seated play (read in reset): the catcher follows a lean of the shoulders. */
    let lean: SeatedLean | null = null
    let lastTick = Infinity
    /** Good things caught this round, for the simulator check. */
    let catches = 0

    function result(): RoundResult {
      const rating = RUSH_STARS.filter((at) => state.score >= at).length as RoundResult['rating']
      return {
        score: state.score,
        detail: t('detail', { level: state.level, combo: state.maxCombo }),
        rating,
        headline: { say: 'Time is up!', text: t('result.timesUp') }
      }
    }

    return {
      resize(viewport) {
        renderer.resize(viewport)
        state.updateDimensions(viewport.width, viewport.height)
      },

      reset() {
        state.reset(context.level)
        lean = context.seated ? new SeatedLean() : null
        lastTick = Infinity
        catches = 0
        simProgress('things caught', 1, () => catches)
      },

      onPose({ players: [person] }, now) {
        if (!person) return
        // Bounds are already smoothed. Use the same translation for the drawing and hits.
        const aspect = context.cameraAspect()
        view.body = person.bounds.centerX
        view.x = lean ? lean.update(person.landmarks, aspect, now) : view.body
        state.setPose(person, view.x, aspect, now, displayMode())
      },

      update(deltaTime, now) {
        const { caught, missed, milestone, powerUpCollected, shieldBlocked, ended } = state.update(deltaTime, now)

        if (caught.length > 0) {
          catches += caught.length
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
        }

        if (missed.length > 0) {
          audio.playBadCatch()
          renderer.triggerShake(4, 150)
        }

        if (powerUpCollected) {
          audio.playPowerUpCollect()
          renderer.triggerCatchFlash(powerUpCollected.x, powerUpCollected.y, 'white')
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

      render() {
        renderer.render(state, view, best())
      },

      // Only the endless game saves its score on Back; a timed round saves at its end
      quitScore: roundMs === null ? () => state.score : undefined
    }
  }
}

export const mode: ModeDefinition = {
  create: create(null)
}

/** The timed menu entry, see src/modes/stars-rush. */
export const rushMode: ModeDefinition = {
  create: create(RUSH_MS)
}

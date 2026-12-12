import type { ModeContext, ModeDefinition, ModeInstance, RoundResult } from '../types'
import { LM } from '../../pose/PoseDetector'
import { Scene } from '../../game/art'
import { StarsRenderer, type PlayerView } from './StarsRenderer'
import { GameState, RUSH_MS } from './StarsState'
import { t } from './text'
import { simProgress } from '../progress'
import { SeatedLean } from './lean'

declare global {
  interface Window {
    /** The running Catch the Stars or Star Rush rules, in the simulator (`?sim`), for test scripts. */
    stars?: GameState
  }
}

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
    renderer.setBody(body, () => context.cameraAspect())
    const state = new GameState(0, 0, roundMs)
    if (window.sim) window.stars = state
    const target: PlayerView = { x: 0.5, body: 0.5 }
    const view: PlayerView = { x: 0.5, body: 0.5 }
    /** Seated play (read in reset): the catcher follows a lean of the shoulders. */
    let lean: SeatedLean | null = null
    /** Screen height / width. */
    let screenShape = 1
    let lastRender = performance.now()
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
        screenShape = viewport.height / viewport.width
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
        const { bounds, landmarks: lm } = person
        const body = bounds.centerX
        // Seated, a lean of the shoulders with extra gain covers the whole width; standing,
        // the catcher is where the body is
        const x = lean ? lean.update(lm, context.cameraAspect(), now) : body
        target.x = x
        target.body = body
        // Shoulder to hip height: the body size for the catch zone
        const torso = (lm[LM.leftHip].y + lm[LM.rightHip].y - lm[LM.leftShoulder].y - lm[LM.rightShoulder].y) / 2
        // The body middle sits at x of the screen width, but the body has its drawn width: the
        // edges keep their distance to the middle in drawn view widths (the renderer draws the
        // view at screen height), not in screen widths
        const viewWidth = context.cameraAspect() * screenShape
        const left = x - (body - bounds.leftEdge) * viewWidth
        const right = x + (bounds.rightEdge - body) * viewWidth
        state.setPlayerPosition(x, left, right, bounds.headY, torso)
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
        view.body += (target.body - view.body) * k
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

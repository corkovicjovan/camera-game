import type { ModeDefinition } from '../types'
import { ArcheryRenderer } from './ArcheryRenderer'
import { ArcheryState } from './ArcheryState'
import { ArcherySounds } from './sounds'
import { t } from './text'
import { simProgress } from '../progress'

declare global {
  interface Window {
    /** The running archery game, with `?sim` only, for test scripts. */
    archery?: ArcheryState
  }
}

/** Stars on the game-over panel, by score. */
const RATING_SCORES = [40, 100, 170]

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, body, cameraAspect } = context
    const renderer = new ArcheryRenderer(ctx, body, cameraAspect)
    const state = new ArcheryState({
      sounds: new ArcherySounds(audio),
      shake: (intensity, duration) => renderer.triggerShake(intensity, duration)
    })
    if (new URLSearchParams(location.search).has('sim')) window.archery = state

    return {
      resize(viewport) {
        state.resize(viewport.width, viewport.height)
        renderer.resize(viewport, state)
      },

      reset() {
        state.reset(context.level)
        simProgress('arrows shot', 1, () => state.shots)
      },

      calibrated([profile]) {
        state.input.body = profile ?? null
      },

      // Player 0 is the kid who started the round; anyone who walks in later is not followed
      onPose({ players: [person] }, now) {
        if (person) state.setPose(person.landmarks, cameraAspect(), now)
      },

      forgetMoves: () => state.input.reset(),

      update(deltaTime, now) {
        if (!state.update(deltaTime, now)) return null
        const score = state.score
        return {
          score,
          detail: t('detail', { bullseyes: state.bullseyes, hits: state.hits, shots: state.shots }),
          rating: score >= RATING_SCORES[2] ? 3 : score >= RATING_SCORES[1] ? 2 : score >= RATING_SCORES[0] ? 1 : 0
        }
      },

      render(now, debug) {
        state.stepView(now)
        renderer.render(state, now, debug)
      }
    }
  }
}

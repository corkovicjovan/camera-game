import type { ModeDefinition } from '../types'
import { SliceRenderer } from './SliceRenderer'
import { SliceState } from './SliceState'
import { SliceSounds } from './sounds'
import { t } from './text'
import { simProgress } from '../progress'

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, body, best, cameraAspect } = context
    const renderer = new SliceRenderer(ctx)
    renderer.setBody(body)
    const state = new SliceState({
      sounds: new SliceSounds(audio),
      shake: (intensity, duration) => renderer.triggerShake(intensity, duration)
    })
    // With ?sim, test scripts can set up a scene, e.g. slice.lives = 1
    if (window.sim) Object.assign(window, { slice: state })

    return {
      resize(viewport) {
        renderer.resize(viewport)
        state.resize(viewport.width, viewport.height)
      },

      reset() {
        state.reset(context.level)
        simProgress('fruit sliced', 1, () => state.sliced)
      },

      onPose({ players: [person] }, now) {
        if (!person) return
        state.setAspect(cameraAspect())
        state.setHands(person.landmarks, now)
      },

      forgetMoves: () => state.hideHands(),

      update(deltaTime, now) {
        if (!state.update(deltaTime, now)) return null
        const score = state.score
        return {
          score,
          detail: state.bestCombo >= 3
            ? t('detail.combo', { sliced: state.sliced, combo: state.bestCombo })
            : t('detail.sliced', { n: state.sliced }),
          // Test rounds: a so-so player ends near 25, a good one near 90, a very good one 100 to 140
          rating: score >= 120 ? 3 : score >= 60 ? 2 : score >= 25 ? 1 : 0
        }
      },

      render(now) {
        // Hands move at display rate also before the round, so kids can try their blades
        state.stepBlades(now)
        renderer.render(state, now, best(), cameraAspect())
      }
    }
  }
}

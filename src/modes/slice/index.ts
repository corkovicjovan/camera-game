import type { ModeDefinition } from '../types'
import { SliceRenderer } from './SliceRenderer'
import { SliceState } from './SliceState'
import { SliceSounds } from './sounds'

export const mode: ModeDefinition = {
  id: 'slice',
  title: 'Super Slice',
  description: 'Swipe to slice fruit. Miss the bombs!',
  art: 'slice-watermelon',
  card: { color: '#3DDC97', deep: '#1FA86C', ink: '#2B2D5B' },
  players: 1,
  order: 30,
  findHint: 'Step back so the camera can see your hands',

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
      },

      onPose({ players: [person] }, now) {
        if (!person) return
        state.setAspect(cameraAspect())
        state.setHands(person.landmarks, now)
      },

      update(deltaTime, now) {
        if (!state.update(deltaTime, now)) return null
        const score = state.score
        return {
          score,
          detail: state.bestCombo >= 3
            ? `${state.sliced} fruit, best combo ${state.bestCombo}`
            : `${state.sliced} fruit sliced`,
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

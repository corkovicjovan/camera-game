import type { ModeDefinition } from '../types'
import { SliceRenderer } from './SliceRenderer'
import { SliceState } from './SliceState'
import { SliceSounds } from './sounds'

export const mode: ModeDefinition = {
  id: 'slice',
  title: 'Super Slice',
  description: 'Swipe your hands to slice the fruit. Do not touch the bombs.',
  art: 'slice-watermelon',
  card: { color: '#3DDC97', deep: '#1FA86C', ink: '#2B2D5B' },
  players: 1,
  order: 30,
  findHint: 'Step back so the camera can see your hands',

  create({ ctx, audio, body, best, cameraAspect }) {
    const renderer = new SliceRenderer(ctx)
    renderer.setBody(body)
    const state = new SliceState({
      sounds: new SliceSounds(audio),
      shake: (intensity, duration) => renderer.triggerShake(intensity, duration)
    })

    return {
      resize(viewport) {
        renderer.resize(viewport)
        state.resize(viewport.width, viewport.height)
      },

      reset() {
        state.reset()
      },

      onPose({ people: [person] }, now) {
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
          // 1 star = 30 points, 2 stars = 80, 3 stars = 150
          rating: score >= 150 ? 3 : score >= 80 ? 2 : score >= 30 ? 1 : 0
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

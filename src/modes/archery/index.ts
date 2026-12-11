import type { ModeDefinition } from '../types'
import { ArcheryRenderer } from './ArcheryRenderer'
import { ArcheryState } from './ArcheryState'
import { ArcherySounds } from './sounds'

declare global {
  interface Window {
    /** The running archery game, with `?sim` only, for test scripts. */
    archery?: ArcheryState
  }
}

/** Stars on the game-over panel, by score. */
const RATING_SCORES = [40, 100, 170]

export const mode: ModeDefinition = {
  id: 'archery',
  title: 'Bow Hero',
  description: 'Arm out, pull back, let go to shoot!',
  art: 'archery-card',
  card: { color: '#FFB547', deep: '#E0862A', ink: '#2B2D5B' },
  players: 1,
  order: 26,
  findHint: 'Step back so the camera can see both your arms',
  calibration: ['tpose', 'reach'],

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
      },

      calibrated([profile]) {
        state.input.body = profile ?? null
      },

      // Player 0 is the kid who started the round; anyone who walks in later is not followed
      onPose({ players: [person] }, now) {
        if (person) state.setPose(person.landmarks, cameraAspect(), now)
      },

      update(deltaTime, now) {
        if (!state.update(deltaTime, now)) return null
        const score = state.score
        return {
          score,
          detail: `Bullseyes ${state.bullseyes}, hits ${state.hits} of ${state.shots}`,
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

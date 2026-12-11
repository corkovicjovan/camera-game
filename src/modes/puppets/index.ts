import type { ModeDefinition } from '../types'
import { PuppetRenderer } from './PuppetRenderer'
import { PuppetState } from './PuppetState'
import { PuppetSounds } from './sounds'

export const mode: ModeDefinition = {
  id: 'puppets',
  title: 'Puppet Show',
  description: 'Your hands are puppets. Open wide to chomp!',
  art: 'puppets-card',
  card: { color: '#E8434F', deep: '#B32635' },
  players: 1,
  order: 27,
  findHint: 'Hold up your hands so the camera can see them',
  // Every hand is a puppet, so friends can join in
  hands: 4,
  needs: 'hands',

  create(context) {
    const { ctx, audio, body, cameraAspect } = context
    const renderer = new PuppetRenderer(ctx)
    renderer.setBody(body)
    const state = new PuppetState(new PuppetSounds(audio))
    // With ?sim, test scripts can set up a scene, e.g. puppets.snacks
    if (window.sim) Object.assign(window, { puppets: state })

    return {
      resize(viewport) {
        state.resize(viewport.width, viewport.height)
        renderer.resize(viewport)
      },

      reset() {
        state.reset(context.level)
      },

      onPose(frame) {
        state.setAspect(cameraAspect())
        state.setHands(frame.hands)
      },

      update(deltaTime, now) {
        if (!state.update(deltaTime, now)) return null
        const score = state.score
        return {
          score,
          headline: 'Bravo!',
          detail: state.bestCombo >= 3
            ? `Snacks ${state.eatenCount}, best combo ${state.bestCombo}`
            : `Snacks ${state.eatenCount}`,
          // Guessed for kids: about one snack in three eaten, with some combos, gives 2 stars
          rating: score >= 60 ? 3 : score >= 30 ? 2 : score >= 10 ? 1 : 0
        }
      },

      render(now, debug) {
        // Puppets move at display rate also before the round, so kids can try them out
        state.step(now)
        renderer.render(state, now, cameraAspect(), debug)
      }
    }
  }
}

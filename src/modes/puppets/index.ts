import type { ModeDefinition } from '../types'
import { PuppetRenderer } from './PuppetRenderer'
import { PuppetState } from './PuppetState'
import { PuppetSounds } from './sounds'
import { t } from './text'
import { simProgress } from '../progress'

export const mode: ModeDefinition = {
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
        simProgress('snacks eaten', 1, () => state.eatenCount)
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
          headline: { say: 'Bravo!', text: t('bravo') },
          detail: state.bestCombo >= 3
            ? t('snacksCombo', { n: state.eatenCount, combo: state.bestCombo })
            : t('snacks', { n: state.eatenCount }),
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

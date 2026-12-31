import { playClock } from '../../game/playClock'
import type { ModeDefinition } from '../types'
import { BoxingRenderer } from './BoxingRenderer'
import { BoxingState, LEVELS } from './BoxingState'
import { PunchInput } from './PunchInput'
import { BoxingSounds } from './sounds'
import { t } from './text'
import { simProgress } from '../progress'

declare global {
  interface Window {
    /** With ?sim, test scripts can read and change the game, e.g. boxing.state.hp = 5. */
    boxing?: { state: BoxingState; input: PunchInput }
  }
}

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, body, cameraAspect, best } = context
    const renderer = new BoxingRenderer(ctx, body, cameraAspect)
    const input = new PunchInput()
    const state = new BoxingState(input, {
      sounds: new BoxingSounds(audio),
      shake: (intensity, duration) => renderer.triggerShake(intensity, duration)
    })
    let lastRender = playClock.now()
    if (window.sim) window.boxing = { state, input }

    return {
      resize(viewport) {
        renderer.resize(viewport)
        state.resize(viewport.width, viewport.height)
        input.resize(viewport.width, viewport.height)
      },

      reset() {
        state.reset(context.level)
        input.reset()
        simProgress('punches landed', 1, () => state.hits)
      },

      onPose({ players: [person] }, now) {
        if (person) input.update(person.landmarks, cameraAspect(), now)
      },

      forgetMoves: () => input.reset(),

      update(deltaTime, now) {
        if (!state.update(deltaTime, now)) return null
        const score = state.finalScore()
        const time = Math.round(state.finishedAt / 1000)
        const clock = `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`
        return {
          score,
          detail: state.finishedAt
            ? t('detail.champion', { n: LEVELS.length, clock })
            : state.kos > 0
              ? t('detail.kos', { kos: state.kos, n: state.hits })
              : t('detail.hits', { n: state.hits }),
          rating: Math.max(state.kos, state.hits >= 12 ? 1 : 0) as 0 | 1 | 2 | 3,
          headline: {
            say: state.finishedAt ? 'Champion!' : state.kos > 0 ? 'Knockout!' : 'Time!',
            text: t(state.finishedAt ? 'banner.champion' : state.kos > 0 ? 'headline.knockout' : 'banner.time')
          },
          // A new best keeps the shell's own cheer
          cheer: state.defended >= 3 && score <= best()
            ? { say: `Great dodging: ${state.defended} saves!`, text: t('cheer.dodging', { n: state.defended }) }
            : undefined
        }
      },

      render(now) {
        const deltaTime = Math.min(now - lastRender, 50)
        lastRender = now
        // Before the round and behind the game-over panel the robot still bounces and the gloves follow
        if (!state.playing) state.idle(deltaTime, now)
        renderer.render(state, input, now)
      }
    }
  }
}

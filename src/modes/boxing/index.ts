import type { ModeDefinition } from '../types'
import { BoxingRenderer } from './BoxingRenderer'
import { BoxingState, LEVELS } from './BoxingState'
import { PunchInput } from './PunchInput'
import { BoxingSounds } from './sounds'

declare global {
  interface Window {
    /** With ?sim, test scripts can read and change the game, e.g. boxing.state.hp = 5. */
    boxing?: { state: BoxingState; input: PunchInput }
  }
}

export const mode: ModeDefinition = {
  id: 'boxing',
  title: 'Robot Boxing',
  description: 'Punch the glowing spots. Block or dodge!',
  art: 'boxing-card',
  card: { color: '#FF7A59', deep: '#C94A2E' },
  players: 1,
  order: 25,
  findHint: 'Step back so the camera sees your hands and head',

  create(context) {
    const { ctx, audio, body, cameraAspect, best } = context
    const renderer = new BoxingRenderer(ctx, body, cameraAspect)
    const input = new PunchInput()
    const state = new BoxingState(input, {
      sounds: new BoxingSounds(audio),
      shake: (intensity, duration) => renderer.triggerShake(intensity, duration)
    })
    let lastRender = performance.now()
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
      },

      onPose({ players: [person] }, now) {
        if (person) input.update(person.landmarks, cameraAspect(), now)
      },

      update(deltaTime, now) {
        if (!state.update(deltaTime, now)) return null
        const score = state.finalScore()
        const time = Math.round(state.finishedAt / 1000)
        const clock = `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`
        return {
          score,
          detail: state.finishedAt
            ? `All ${LEVELS.length} robots KO in ${clock}`
            : state.kos > 0
              ? `${state.kos} KO, ${state.hits} ${state.hits === 1 ? 'hit' : 'hits'}`
              : `${state.hits} ${state.hits === 1 ? 'hit' : 'hits'}`,
          rating: Math.max(state.kos, state.hits >= 12 ? 1 : 0) as 0 | 1 | 2 | 3,
          headline: state.finishedAt ? 'Champion!' : state.kos > 0 ? 'Knockout!' : 'Time!',
          // A new best keeps the shell's own cheer
          cheer: state.defended >= 3 && score <= best() ? `Great dodging: ${state.defended} saves!` : undefined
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

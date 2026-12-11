import type { ModeDefinition } from '../types'
import { DanceGame } from './DanceGame'

declare global {
  interface Window {
    /** The dance game, only with `?sim`, for test scripts (for example its `routine`). */
    dance?: DanceGame
  }
}

export const mode: ModeDefinition = {
  id: 'dance',
  title: 'Dance Party',
  description: 'Copy the dancer’s moves on the beat.',
  art: 'disco',
  card: { color: '#B57BFF', deep: '#7E4BD6' },
  players: 1,
  order: 40,
  findHint: 'Step back until the camera sees you from head to knees',

  create(context) {
    const { ctx, audio, body, cameraAspect } = context
    const game = new DanceGame(ctx, audio, body, cameraAspect)
    if (new URLSearchParams(location.search).has('sim')) window.dance = game
    return {
      resize: (view) => game.resize(view),
      reset: () => game.reset(context.level),
      onPose: ({ players: [person] }) => { if (person) game.onPose(person.landmarks) },
      update: (deltaTime, now) => game.update(deltaTime, now),
      render: (now, debug) => game.render(now, debug)
    }
  }
}

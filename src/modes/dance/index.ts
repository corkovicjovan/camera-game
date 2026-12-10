import type { ModeDefinition } from '../types'
import { DanceGame } from './DanceGame'

export const mode: ModeDefinition = {
  id: 'dance',
  title: 'Dance Party',
  description: 'Copy the dancer’s moves on the beat.',
  art: 'disco',
  card: { color: '#B57BFF', deep: '#7E4BD6' },
  players: 1,
  order: 40,
  findHint: 'Step back until the camera sees you from head to knees',

  create({ ctx, audio, body, cameraAspect }) {
    const game = new DanceGame(ctx, audio, body, cameraAspect)
    return {
      resize: (view) => game.resize(view),
      reset: () => game.reset(),
      onPose: ({ players: [person] }) => { if (person) game.onPose(person.landmarks) },
      update: (deltaTime, now) => game.update(deltaTime, now),
      render: (now, debug) => game.render(now, debug)
    }
  }
}

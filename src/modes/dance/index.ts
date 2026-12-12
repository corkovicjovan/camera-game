import type { ModeDefinition } from '../types'
import { DanceGame } from './DanceGame'
import { simProgress } from '../progress'

declare global {
  interface Window {
    /** The dance game, only with `?sim`, for test scripts (for example its `routine`). */
    dance?: DanceGame
  }
}

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, body, cameraAspect } = context
    const game = new DanceGame(ctx, audio, body, cameraAspect)
    if (new URLSearchParams(location.search).has('sim')) window.dance = game
    return {
      resize: (view) => game.resize(view),
      reset: () => {
        game.reset(context.level, context.seated)
        simProgress('moves danced Good or Perfect', 1, () => game.goodMoves)
      },
      onPose: ({ players: [person] }) => { if (person) game.onPose(person.landmarks) },
      update: (deltaTime, now) => game.update(deltaTime, now),
      render: (now, debug) => game.render(now, debug)
    }
  }
}

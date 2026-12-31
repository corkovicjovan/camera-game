import type { ModeContext, ModeDefinition, ModeInstance } from '../types'
import { COLORS, MirrorRenderer } from './MirrorRenderer'
import { BOLD_POINTS, GREAT_POINTS, MirrorState, type MirrorEvents } from './MirrorState'
import {
  playBeat, playBold, playCopyStart, playFreeze, playGood, playGreat, playMatched, playTry, playTurn
} from './sounds'
import { playerName } from '../../i18n'
import { t } from './text'
import { simProgress } from '../progress'

declare global {
  interface Window {
    /** The running Copy Cat or Copy the Coach rules, in the simulator (`?sim`), for the simulator and test scripts. */
    mirror?: MirrorState
  }
}

/**
 * Stars on the game-over panel, by the winner's score out of the most possible: a great copy
 * and a bold pose in each of the player's turns. Copy the Coach: a great copy of every pose.
 */
const RATING_SHARES = [0.3, 0.55, 0.8]

export const mode: ModeDefinition = {
  create: (context) => createMirror(context, false)
}

/** The coach figure from Dance Party strikes poses, one kid copies them. Its menu entry is src/modes/mirror-solo. */
export const soloMode: ModeDefinition = {
  create: (context) => createMirror(context, true)
}

function createMirror(context: ModeContext, solo: boolean): ModeInstance {
  const { ctx, audio, body, cameraAspect } = context
  const renderer = new MirrorRenderer(ctx, body, cameraAspect, solo)
  /** Copy the Coach: great copies this round, for the game-over line. */
  let greats = 0

  const events: MirrorEvents = {
    turnStart(leader) {
      playTurn(audio, leader)
    },
    beat(count) {
      playBeat(audio, count)
    },
    freeze(leader, bold) {
      playFreeze(audio)
      renderer.flash()
      renderer.shakeScreen(6, 220)
      if (bold) {
        playBold(audio, leader)
        renderer.popup(leader, `+${BOLD_POINTS}`, '#FFD23F', state.height * 0.6)
      }
    },
    copyStart(copier) {
      playCopyStart(audio, copier)
    },
    matched() {
      playMatched(audio)
    },
    result(copier, grade, points) {
      if (grade === 'great') {
        greats++
        playGreat(audio)
        renderer.confetti(copier, 60)
        renderer.shakeScreen(5, 200)
      } else if (grade === 'good') {
        playGood(audio)
        renderer.confetti(copier, 20)
      } else {
        playTry(audio)
      }
      if (points > 0) renderer.popup(copier, `+${points}`, '#FFD23F', state.height * 0.5)
    }
  }

  const state = new MirrorState(events, solo)
  /** activePlayers() answers, by whose turn it is. */
  const turn = [[0], [1]]

  return {
    resize(viewport) {
      renderer.resize(viewport)
      state.resize(viewport.width, viewport.height)
    },

    reset() {
      state.reset(context.level, context.seated)
      renderer.clearEffects()
      greats = 0
      // Both mirror modes exist from the start; the handle points at the one that runs
      if (window.sim) window.mirror = state
      simProgress('great copies', 1, () => greats)
    },

    onPose(frame, now) {
      state.setPeople(frame.players, cameraAspect(), now)
    },

    // The leader poses while the copier may step away, then the copier copies the frozen pose
    activePlayers() {
      return turn[state.active]
    },

    // The leader poses, or the copier copies the frozen pose
    quiet: () => state.phase === 'pose' || state.phase === 'freeze' || state.phase === 'copy',

    update(deltaTime, now) {
      state.update(deltaTime, now)
      if (!state.finished) return null

      const blue = state.players[0].score
      if (solo) {
        const bestPossible = state.turns * GREAT_POINTS
        return {
          score: blue,
          detail: t('greats', { n: greats }),
          rating: RATING_SHARES.filter((s) => blue >= s * bestPossible).length as 0 | 1 | 2 | 3,
          headline: { say: 'Well done!', text: t('wellDone') }
        }
      }

      // The best is the winner's score: each kid scores by copying, and leads with a bold pose
      const pink = state.players[1].score
      const top = Math.max(blue, pink)
      const tie = blue === pink
      const bestPossible = state.tuning.turnsEach * (GREAT_POINTS + BOLD_POINTS)
      return {
        score: top,
        detail: t('result.bluePink', { blue, pink }),
        rating: RATING_SHARES.filter((s) => top >= s * bestPossible).length as 0 | 1 | 2 | 3,
        headline: {
          say: tie ? 'It’s a tie!' : blue > pink ? 'Blue wins!' : 'Pink wins!',
          text: tie ? t('result.tie') : t('result.wins', { name: playerName(blue > pink ? 0 : 1) })
        },
        headlineColor: tie ? undefined : COLORS[blue > pink ? 0 : 1],
        cheer: { say: tie ? 'Perfect copy cats!' : 'Great posing, both of you!', text: t(tie ? 'cheer.tie' : 'cheer.win') }
      }
    },

    render(now, debug) {
      state.trackJoints(now)
      renderer.render(state, now, debug)
    }
  }
}

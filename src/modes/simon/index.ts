import type { ModeDefinition } from '../types'
import { NAMES, SimonRenderer } from './SimonRenderer'
import { ROUNDS, SimonState, SPEED_EVERY, type SimonEvents } from './SimonState'
import { SimonSounds } from './sounds'
import type { MoveId } from './moves'
import { PLAYER_COLORS } from '../../renderer/playerMarks'
import { playerName } from '../../i18n'
import { t } from './text'
import { simProgress } from '../progress'

/** What the voice says for each move. A "Simon says" move has "Simon says." before it. */
const MOVE_SAY: Readonly<Record<MoveId, string>> = {
  'hands-up': 'Hands up!',
  head: 'Hands on your head!',
  plane: 'Arms out like a plane!',
  victory: 'Make a V with your arms!',
  knees: 'Touch your knees!',
  squat: 'Squat down low!',
  'step-left': 'Step to the left!',
  'step-right': 'Step to the right!',
  jump: 'Jump!',
  tree: 'Tree pose!'
}

/** Stars on the game-over panel, by the longest row of right moves. */
const STAR_STREAK = [3, 6, 10]
/** With friends, the voice says "Simon didn't say!" once for a trick, not once per player. */
const DIDNT_SAY_REPEAT_MS = 3000

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new SimonRenderer(ctx, body, cameraAspect)
    const sounds = new SimonSounds(audio)
    /** A player went out on this move: the voice says that instead of the round line. */
    let outNow = false

    const events: SimonEvents = {
      call(move, simon) {
        outNow = false
        sounds.call(simon)
        void voice.say(simon ? `Simon says. ${MOVE_SAY[move]}` : MOVE_SAY[move], { interrupt: true })
      },
      right(player) {
        sounds.right()
        renderer.confetti(player)
      },
      caught() {
        sounds.oops()
        void voice.say('Simon didn’t say!', { repeatAfter: DIDNT_SAY_REPEAT_MS })
      },
      out(player) {
        outNow = true
        sounds.out()
        if (!state.solo && player.slot < NAMES.length) void voice.say(`${NAMES[player.slot]} is out!`)
      },
      roundEnd(right, wrong, simon, round) {
        if (simon && wrong.length > 0) sounds.oops()
        if (round >= ROUNDS || outNow) return
        if (round % SPEED_EVERY === 0) {
          void voice.say('Faster!')
        } else if (round === ROUNDS - 1) {
          void voice.say('Last move!')
        } else if (simon && wrong.length === 0 && right.length > 0) {
          if (!state.solo) sounds.everyone()
          void voice.say(state.solo ? 'You got it!' : 'Everybody got it!')
        } else if (!simon && wrong.length === 0 && right.length > 0) {
          void voice.say('Good listening!')
        } else if (simon && state.solo && wrong.length > 0) {
          void voice.say('Oops! Next one!')
        }
      }
    }

    const state = new SimonState(events)

    return {
      resize(view) {
        renderer.resize(view)
      },

      reset() {
        state.reset(context.level, context.seated)
        renderer.clearEffects()
        simProgress('moves right', 1, () => state.players.reduce((n, p) => n + p.score, 0))
      },

      onPose(frame, now) {
        state.onPose(frame, now, cameraAspect())
      },

      // "Step right" from the shell sounds like a move that Simon did not call
      quiet: () => state.phase === 'move',

      forgetMoves: () => state.forgetMoves(),

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (state.phase !== 'over') return null

        const streak = Math.max(0, ...state.players.map((p) => p.bestStreak))
        const rating = STAR_STREAK.filter((n) => streak >= n).length as 0 | 1 | 2 | 3
        if (state.solo) {
          const made = state.players[0] !== undefined && state.players[0].lives > 0
          return {
            score: streak,
            detail: t('streak', { n: streak }),
            rating,
            headline: made ? { say: 'You made it!', text: t('madeIt') } : { say: 'Game over', text: t('result.gameOver') },
            cheer: { say: 'Super listening!', text: t('superListening') }
          }
        }
        const winners = state.winners(now)
        const top = winners[0]
        const tie = winners.length !== 1
        return {
          score: Math.max(...state.players.map((p) => p.score)),
          detail: state.players.map((p) => `${playerName(p.slot)} ${p.score}`).join(' · '),
          rating,
          headline: tie
            ? { say: 'It’s a tie!', text: t('result.tie') }
            : { say: top.slot < NAMES.length ? `${NAMES[top.slot]} wins!` : 'You win!', text: t('result.wins', { name: playerName(top.slot) }) },
          headlineColor: tie ? undefined : PLAYER_COLORS[top.slot],
          cheer: tie
            ? { say: 'Great listening, everyone!', text: t('greatListening') }
            : { say: 'Best listener in the room!', text: t('bestListener') }
        }
      },

      render(now, debug) {
        renderer.render(state, now, debug)
      }
    }
  }
}

import type { ModeContext, ModeDefinition, ModeInstance } from '../types'
import { PLAYER_COLORS } from '../../renderer/playerMarks'
import { playerName } from '../../i18n'
import { simProgress } from '../progress'
import { RpsRenderer } from './RpsRenderer'
import { RpsState, type RpsEvents } from './RpsState'
import type { Throw } from './rules'
import { RpsSounds } from './sounds'
import { t } from './text'

/** English player names for the voice, in the order of the seats. */
const NAMES = ['Blue', 'Pink'] as const
/** What the voice says on each beat of the count. */
const COUNT_SAY = ['Rock!', 'Paper!', 'Scissors!', 'Shoot!'] as const
/** Why the winning throw won. */
const BEAT_SAY: Readonly<Record<Throw, string>> = {
  rock: 'Rock breaks scissors!',
  paper: 'Paper covers rock!',
  scissors: 'Scissors cut paper!'
}
/** "Show me your hand!" again after this long, while the hand stays away. */
const ASK_REPEAT_MS = 5000

/** Rock Paper Scissors against the robot of Robot Boxing: the menu card in this folder. */
export const mode: ModeDefinition = {
  create: (context) => create(context, true)
}

/** Two players side by side, Blue on the left and Pink on the right: src/modes/rps-duo. */
export const duoMode: ModeDefinition = {
  create: (context) => create(context, false)
}

function create(context: ModeContext, solo: boolean): ModeInstance {
  const { ctx, audio, voice, body, cameraAspect } = context
  const renderer = new RpsRenderer(ctx, body, cameraAspect)
  const sounds = new RpsSounds(audio)

  const events: RpsEvents = {
    beat(beat) {
      sounds.beat(beat === COUNT_SAY.length - 1)
      void voice.say(COUNT_SAY[beat], { interrupt: true })
    },
    showHand(seats) {
      const one = !solo && seats.length === 1 ? seats[0] : -1
      void voice.say(one >= 0 ? `${NAMES[one]}, show me your hand!` : 'Show me your hand!', { repeatAfter: ASK_REPEAT_MS })
    },
    noThrow() {
      void voice.say('Make a rock, paper or scissors!', { interrupt: true })
    },
    locked() {
      sounds.locked()
    },
    result(winner) {
      if (winner < 0) {
        sounds.tie()
        void voice.say('Same! Go again!', { interrupt: true })
        return
      }
      if (solo && winner === 1) sounds.lose()
      else sounds.win()
      const line = solo ? (winner === 0 ? 'You win!' : 'The robot wins!') : `Point for ${NAMES[winner]}!`
      void voice.say(line, { interrupt: true })
      // Waits for the line above
      void voice.say(BEAT_SAY[state.picks[winner]!])
    }
  }

  const state = new RpsState(solo, events)
  const autoDuel = !solo && window.sim && new URLSearchParams(location.search).get('sim') === 'auto'

  return {
    resize(view) {
      renderer.resize(view)
    },

    reset() {
      state.reset(context.level)
      // A valid reveal is the main move, even when Pink or the random robot wins.
      simProgress('throws revealed', 1, () => state.wins[0] + state.wins[1] + state.ties)
    },

    onPose(frame) {
      const hands = frame.hands ?? []
      if (solo) {
        // One hand (ModeInfo.hands 1): the model gives the hand it is surest of
        state.onHands([hands[0]?.gesture ?? null, null])
        return
      }
      state.onDuelHands(hands)
      // SimVision drives both hands from one swaying figure. Seat that figure in the
      // middle for its next frame so the two waving hands can stay on opposite sides.
      if (autoDuel && window.sim?.people[0]) window.sim.people[0].x = 0.5
    },

    update(deltaTime) {
      state.update(deltaTime)
      if (state.phase !== 'over') return null
      const [first, second] = state.wins
      const winner = state.winner
      if (solo) {
        const won = winner === 0
        const streak = state.streak
        return {
          score: streak,
          detail: streak > 0
            ? `${t('score', { you: first, robot: second })} · ${t('streak', { n: streak })}`
            : t('score', { you: first, robot: second }),
          // A win: 3 stars, 2 after a close 3 to 2. A loss: 1 star for a throw won
          rating: won ? (second < 2 ? 3 : 2) : first > 0 ? 1 : 0,
          headline: won ? { say: 'You win!', text: t('youWin') } : { say: 'The robot wins!', text: t('robotWon') },
          // A new best streak: the shell says "New high score!"
          cheer: won && streak <= context.best() ? { say: 'You beat the robot!', text: t('beatRobot') } : undefined
        }
      }
      return {
        score: state.wins[winner],
        detail: t('result.bluePink', { blue: first, pink: second }),
        rating: 3,
        headline: { say: `${NAMES[winner]} wins!`, text: t('result.wins', { name: playerName(winner) }) },
        headlineColor: PLAYER_COLORS[winner],
        cheer: { say: 'Great game, both of you!', text: t('greatGame') }
      }
    },

    render(now) {
      renderer.render(state, now)
    }
  }
}

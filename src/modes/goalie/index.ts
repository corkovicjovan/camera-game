import type { ModeDefinition } from '../types'
import { GoalieRenderer } from './GoalieRenderer'
import { GoalieState, type GoalieEvents } from './GoalieState'
import { playAim, playCombo, playGoal, playKick, playSave, playTick } from './sounds'
import { t } from './text'
import { simProgress } from '../progress'

/** Stars on the game-over panel, by the score. */
const RATING_SCORES = [6, 12, 20]
/** Runs of saves that get a cheer. */
const COMBO_CHEERS = new Map([[3, 'Three saves in a row!'], [5, 'Five in a row! Super keeper!'], [10, 'Ten saves in a row!']])
/** The voice says "Save!" no more often than this, so it does not talk all the time. */
const SAVE_REPEAT_MS = 2500

declare global {
  interface Window {
    /** The running Goalie rules, in the simulator (`?sim`), for test scripts. */
    goalie?: GoalieState
  }
}

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, cameraAspect, best } = context
    const renderer = new GoalieRenderer(ctx, body, cameraAspect)

    const events: GoalieEvents = {
      aim(_ball, first) {
        playAim(audio)
        if (first) void voice.say('Here it comes! Watch the ring!')
      },
      kick() {
        playKick(audio)
      },
      save(ball, points, combo) {
        playSave(audio, combo)
        renderer.save(ball, points, renderer.colorOf(state, ball.savedBy))
        const cheer = COMBO_CHEERS.get(combo)
        if (cheer) {
          playCombo(audio)
          void voice.say(cheer, { interrupt: true })
        } else {
          void voice.say(ball.part === 'head' ? 'What a header!' : 'Save!', { repeatAfter: SAVE_REPEAT_MS })
        }
      },
      goal(ball) {
        playGoal(audio)
        renderer.goal(ball)
        void voice.say('Oops! Next one!', { repeatAfter: SAVE_REPEAT_MS })
      },
      faster() {
        void voice.say('Faster balls!')
      },
      curve() {
        void voice.say('Curve ball! Watch the ring!')
      },
      wide() {
        void voice.say('Take a big step!')
      },
      tick(secondsLeft) {
        playTick(audio, secondsLeft)
      }
    }

    const state = new GoalieState(events)
    if (window.sim) window.goalie = state

    return {
      resize(view) {
        renderer.resize(view)
        state.resize(view.width, view.height)
      },

      reset() {
        state.reset(context.level, context.seated)
        renderer.clearEffects()
        simProgress('saves', 1, () => state.saves)
      },

      onPose(frame, now) {
        state.setPlayers(frame.players, cameraAspect(), now)
      },

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (!state.finished) return null
        const score = state.score
        const team = (state.joined & 3) === 3
        const [blue, pink] = state.keepers
        return {
          score,
          detail: team
            ? t('detail.team', { blue: blue.saves, pink: pink.saves })
            : t('detail.solo', { saves: state.saves, shots: state.shots, combo: state.bestCombo }),
          rating: RATING_SCORES.filter((s) => score >= s).length as 0 | 1 | 2 | 3,
          headline: { say: 'Full time!', text: t('fullTime') },
          cheer: {
            say: score > best() ? 'New high score!' : team ? 'Great team!' : score >= RATING_SCORES[1] ? 'Super keeper!' : 'Great try!',
            text: t(score > best() ? 'result.newHighScore' : team ? 'greatTeam' : score >= RATING_SCORES[1] ? 'superKeeper' : 'result.greatTry')
          }
        }
      },

      render(now, debug) {
        state.trackPoints(now)
        renderer.render(state, now, debug)
      }
    }
  }
}

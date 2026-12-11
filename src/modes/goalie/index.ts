import type { ModeDefinition } from '../types'
import { GoalieRenderer } from './GoalieRenderer'
import { GoalieState, MAX_PLAYERS, type GoalieEvents } from './GoalieState'
import { playAim, playCombo, playGoal, playKick, playSave, playTick } from './sounds'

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
  id: 'goalie',
  title: 'Goalie',
  description: 'Stop the balls with your hands, head or body!',
  art: 'goalie-card',
  card: { color: '#3DDC97', deep: '#1E9E63', ink: '#2B2D5B' },
  players: 1,
  maxPeople: MAX_PLAYERS,
  order: 33,
  findHint: 'Step back so the camera sees you. A friend can play too!',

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
        state.reset(context.level)
        renderer.clearEffects()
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
            ? `Blue ${blue.saves} · Pink ${pink.saves} saves`
            : `${state.saves} of ${state.shots} saved · best run ${state.bestCombo}`,
          rating: RATING_SCORES.filter((s) => score >= s).length as 0 | 1 | 2 | 3,
          headline: 'Full time!',
          cheer: score > best() ? 'New high score!' : team ? 'Great team!' : score >= RATING_SCORES[1] ? 'Super keeper!' : 'Great try!'
        }
      },

      render(now, debug) {
        state.trackPoints(now)
        renderer.render(state, now, debug)
      }
    }
  }
}

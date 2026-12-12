import type { BodyPart } from '../../game/bodyPoints'
import type { ModeDefinition } from '../types'
import { BodyBopRenderer, PART_COLORS } from './BodyBopRenderer'
import { BodyBopState, type BodyBopEvents } from './BodyBopState'
import { playBoing, playCall, playCombo, playFizz, playPop, playTick } from './sounds'
import { t } from './text'
import { simProgress } from '../progress'

/** Stars on the game-over panel, by the score. */
const RATING_SCORES = [8, 18, 30]
/** Combos that get a cheer. */
const COMBO_CHEERS = new Map([[5, 'Five in a row!'], [10, 'Ten in a row! Wow!'], [15, 'Super bopper!']])
/** The voice repeats "Use your elbow!" no sooner than this. */
const WRONG_REPEAT_MS = 3500
/** What the voice says for a part (the screen shows text.ts `part.<part>`). */
const PART_NAMES: Record<BodyPart, string> = { hand: 'Hand', head: 'Head', elbow: 'Elbow', knee: 'Knee', foot: 'Foot' }
/** What the voice says for a wave with a bubble on each side. */
const PLURALS: Record<BodyPart, string> = { hand: 'Hands', head: 'Head', elbow: 'Elbows', knee: 'Knees', foot: 'Feet' }

declare global {
  interface Window {
    /** The running Body Bop rules, in the simulator (`?sim`), for test scripts. */
    bodybop?: BodyBopState
  }
}

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, cameraAspect, best } = context
    const renderer = new BodyBopRenderer(ctx, body, cameraAspect)

    const events: BodyBopEvents = {
      call(part, count) {
        playCall(audio)
        void voice.say(`${count > 1 ? PLURALS[part] : PART_NAMES[part]}!`, { interrupt: true })
      },
      pop(bubble, points, combo) {
        playPop(audio, combo)
        renderer.burst(bubble, points > 1)
        renderer.popup(bubble.x, bubble.y - bubble.r * 0.6, `+${points}`, points > 1 ? '#FFD23F' : PART_COLORS[bubble.part])
        renderer.shakeScreen(points > 1 ? 5 : 3, 120)
        const cheer = COMBO_CHEERS.get(combo)
        if (cheer) {
          playCombo(audio)
          void voice.say(cheer)
        }
      },
      wrong(bubble) {
        playBoing(audio)
        void voice.say(`Use your ${PART_NAMES[bubble.part].toLowerCase()}!`, { repeatAfter: WRONG_REPEAT_MS })
      },
      expire(bubble) {
        playFizz(audio)
        renderer.fizz(bubble)
      },
      tick(secondsLeft) {
        playTick(audio, secondsLeft)
      }
    }

    const state = new BodyBopState(events)
    if (window.sim) window.bodybop = state

    return {
      resize(view) {
        renderer.resize(view)
        state.resize(view.width, view.height)
      },

      reset() {
        state.reset(context.level, context.seated)
        renderer.clearEffects()
        simProgress('bubbles popped', 1, () => state.pops)
      },

      onPose(frame, now) {
        state.setPlayer(frame.players[0], cameraAspect(), now)
      },

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (!state.finished) return null
        const score = state.score
        return {
          score,
          detail: t('detail', { n: state.pops, combo: state.bestCombo }),
          rating: RATING_SCORES.filter((s) => score >= s).length as 0 | 1 | 2 | 3,
          headline: { say: 'Time’s up!', text: t('result.timesUp') },
          cheer: score > best()
            ? { say: 'New high score!', text: t('result.newHighScore') }
            : score >= RATING_SCORES[1]
              ? { say: 'Great bopping!', text: t('cheer') }
              : { say: 'Great try!', text: t('result.greatTry') }
        }
      },

      render(now, debug) {
        state.trackPoints(now)
        renderer.render(state, now, debug)
      }
    }
  }
}

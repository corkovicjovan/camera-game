import type { ModeDefinition } from '../types'
import { SportsRenderer } from './SportsRenderer'
import { EVENTS, SportsState, type EventId, type SportsEvents } from './SportsState'
import { playLand, playStep, playTakeoff, playWhistle } from './sounds'
import { formatNumber } from '../../i18n'
import { eventName, t } from './text'
import { simProgress } from '../progress'

const INTROS: Record<EventId, string> = {
  longjump: 'Long jump! Run on the spot, then jump in the yellow zone!',
  javelin: 'Javelin! Run on the spot, then throw your arm up high!'
}
const AGAIN = 'Try two! Run fast!'
const CUES: Record<EventId, string> = { longjump: 'Jump!', javelin: 'Throw!' }
/** "I play sitting down" (game/seated): run with the arms, both hands up for the long jump. */
const SEATED_INTROS: Record<EventId, string> = {
  longjump: 'Long jump! Pump your arms, then put both hands up in the yellow zone!',
  javelin: 'Javelin! Pump your arms, then throw your arm up high!'
}
const SEATED_CUES: Record<EventId, string> = { longjump: 'Hands up!', javelin: 'Throw!' }
const MEDAL_LINES = ['Bronze medal!', 'Silver medal!', 'Gold medal!'] as const
const NO_MEDAL: Record<EventId, string> = { longjump: 'Good jump!', javelin: 'Good throw!' }
const CEREMONY = 'Medal time!'

declare global {
  interface Window {
    /** The running Sports Day rules, in the simulator (`?sim`), for test scripts. */
    sportsday?: SportsState
  }
}

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, cameraAspect, best } = context
    const renderer = new SportsRenderer(ctx, body, cameraAspect)

    const events: SportsEvents = {
      phase(phase, event, attempt) {
        if (phase !== 'ready') {
          if (phase === 'ceremony') void voice.say(CEREMONY, { interrupt: true })
          return
        }
        const intro = state.seated ? SEATED_INTROS[event.id] : INTROS[event.id]
        void voice.say(attempt === 0 ? intro : AGAIN, { interrupt: true })
      },
      zone(event) {
        playWhistle(audio)
        void voice.say(state.seated ? SEATED_CUES[event.id] : CUES[event.id], { interrupt: true })
      },
      step() {
        playStep(audio)
      },
      takeoff(event) {
        playTakeoff(audio, event.id === 'longjump')
      },
      land(event, _distance, medal, isBest) {
        playLand(audio, medal)
        if (event.id === 'longjump') renderer.splash(state.from + state.length, '#E8C46A')
        const line = medal > 0 ? MEDAL_LINES[medal - 1] : NO_MEDAL[event.id]
        void voice.say(isBest ? `${line} New best!` : line, { interrupt: true })
      }
    }

    const state = new SportsState(events)
    if (window.sim) window.sportsday = state

    return {
      resize(view) {
        renderer.resize(view)
      },

      reset() {
        state.reset(context.level, context.seated)
        // A run-up and a jump at the board, not the hop of a kid who only jogs
        simProgress('long jump (m)', EVENTS[0].medals[0], () => state.roundBest(0))
      },

      onPose(frame, now) {
        state.setPlayer(frame.players[0], now)
      },

      forgetMoves: () => state.forgetMoves(),

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (!state.finished) return null
        const bests = EVENTS.map((_, i) => state.roundBest(i))
        const medals = bests.map((d, i) => state.medal(i, d))
        const score = Math.round(bests.reduce((a, b) => a + b, 0) * 10) / 10
        const rating = Math.round(medals.reduce((a, b) => a + b, 0) / medals.length) as 0 | 1 | 2 | 3
        return {
          score,
          detail: EVENTS.map((ev, i) => t('detail', { name: eventName(ev.id), d: formatNumber(bests[i], ev.digits) })).join(' · '),
          rating,
          headline: { say: 'Sports Day!', text: t('headline') },
          cheer: score > best()
            ? { say: 'New high score!', text: t('result.newHighScore') }
            : rating >= 2
              ? { say: 'What a champion!', text: t('champion') }
              : { say: 'Great try!', text: t('result.greatTry') }
        }
      },

      render(now) {
        renderer.render(state, now)
      }
    }
  }
}

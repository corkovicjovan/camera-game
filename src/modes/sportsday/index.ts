import type { ModeDefinition } from '../types'
import { SportsRenderer } from './SportsRenderer'
import { EVENTS, SportsState, type EventId, type SportsEvents } from './SportsState'
import { playLand, playStep, playTakeoff, playWhistle } from './sounds'

const INTROS: Record<EventId, string> = {
  longjump: 'Long jump! Run on the spot, then jump in the yellow zone!',
  javelin: 'Javelin! Run on the spot, then throw your arm up high!'
}
const AGAIN = 'Try two! Run fast!'
const CUES: Record<EventId, string> = { longjump: 'Jump!', javelin: 'Throw!' }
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
  id: 'sportsday',
  title: 'Sports Day',
  description: 'Long jump and javelin: run on the spot, then jump or throw. Win medals!',
  art: 'race-trophy',
  card: { color: '#FFB547', deep: '#D9661F', ink: '#2B2D5B' },
  players: 1,
  order: 36,
  findHint: 'Step back so the camera sees all of you, from head to feet',

  create(context) {
    const { ctx, audio, voice, body, cameraAspect, best } = context
    const renderer = new SportsRenderer(ctx, body, cameraAspect)

    const events: SportsEvents = {
      phase(phase, event, attempt) {
        if (phase === 'ready') void voice.say(attempt === 0 ? INTROS[event.id] : AGAIN, { interrupt: true })
        else if (phase === 'ceremony') void voice.say(CEREMONY, { interrupt: true })
      },
      zone(event) {
        playWhistle(audio)
        void voice.say(CUES[event.id], { interrupt: true })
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
        state.reset(context.level)
      },

      onPose(frame, now) {
        state.setPlayer(frame.players[0], now)
      },

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (!state.finished) return null
        const bests = EVENTS.map((_, i) => state.roundBest(i))
        const medals = bests.map((d, i) => state.medal(i, d))
        const score = Math.round(bests.reduce((a, b) => a + b, 0) * 10) / 10
        const rating = Math.round(medals.reduce((a, b) => a + b, 0) / medals.length) as 0 | 1 | 2 | 3
        return {
          score,
          detail: EVENTS.map((ev, i) => `${ev.name} ${bests[i].toFixed(ev.digits)} m`).join(' · '),
          rating,
          headline: 'Sports Day!',
          cheer: score > best() ? 'New high score!' : rating >= 2 ? 'What a champion!' : 'Great try!'
        }
      },

      render(now) {
        renderer.render(state, now)
      }
    }
  }
}

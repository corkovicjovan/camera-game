import { playClock } from '../../game/playClock'
import type { ModeDefinition } from '../types'
import { playerName } from '../../i18n'
import { LM } from '../../pose/PoseDetector'
import { simProgress } from '../progress'
import { PeekabooRenderer } from './PeekabooRenderer'
import { PeekabooState, SEATS, type PeekabooEvents } from './PeekabooState'
import { signalOf, type Signal } from './rules'
import { PeekabooSounds } from './sounds'
import { t } from './text'

/** English player names for the voice, in the order of the seats. */
const NAMES = ['Blue', 'Pink'] as const

declare global {
  interface Window {
    /** The running Peekaboo rules, in the simulator (`?sim`), for test scripts. */
    peekaboo?: PeekabooState
  }
}

/**
 * Peekaboo: the kid hides the face behind the hands, the chick loses them and looks around;
 * the kid opens the hands, the chick finds them and laughs, and a surprise pops up. Two kids
 * take turns. The pose model tells where the hands and the head are; the face model tells
 * whether the face shows (pose/FaceDetector).
 */
export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new PeekabooRenderer(ctx, body, cameraAspect)
    const sounds = new PeekabooSounds(audio)

    const events: PeekabooEvents = {
      ask(seat, named) {
        void voice.say(named ? `${NAMES[seat]}, hide your face!` : 'Hide your face with your hands!')
      },
      lost(seat, named) {
        sounds.lost()
        void voice.say(named ? `Where is ${NAMES[seat]}?` : 'Where did you go?', { interrupt: true })
      },
      found(seat) {
        sounds.found()
        renderer.celebrate(seat)
        void voice.say('Peekaboo! I see you!', { interrupt: true })
      }
    }

    const state = new PeekabooState(events)
    if (window.sim) window.peekaboo = state
    const signals: Signal[] = Array(SEATS).fill('away')
    const heads: ({ x: number; y: number } | null)[] = Array(SEATS).fill(null)

    return {
      resize(view) {
        renderer.resize(view)
      },

      reset() {
        state.reset(context.level, playClock.now())
        renderer.clear()
        simProgress('peekaboos', 1, () => state.count)
      },

      onPose(frame, now) {
        const faces = frame.faces ?? []
        const aspect = cameraAspect()
        for (let seat = 0; seat < SEATS; seat++) {
          const person = frame.players[seat] ?? null
          signals[seat] = signalOf(person, faces, state.hands, aspect)
          heads[seat] = person && signals[seat] !== 'away' ? person.landmarks[LM.nose] : null
        }
        state.observe(signals, now)
        renderer.setHeads(heads)
      },

      update(_deltaTime, now) {
        state.update(now)
        if (state.phase !== 'done') return null
        const [blue, pink] = state.counts
        return {
          score: state.count,
          detail: pink > 0
            ? t('detailDuo', { blueName: playerName(0), blue, pinkName: playerName(1), pink })
            : t('detail', { n: state.count }),
          // No way to lose: every game that ends has all its peekaboos
          rating: 3,
          headline: { say: 'Peekaboo!', text: t('headline') },
          cheer: { say: 'What a great game of peekaboo!', text: t('cheer') },
          // Every game has the same number of peekaboos: there is no best to beat
          record: false
        }
      },

      render(now) {
        renderer.render(state, now)
      }
    }
  }
}

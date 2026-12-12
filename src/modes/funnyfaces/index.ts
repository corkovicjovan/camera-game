import type { ModeDefinition } from '../types'
import { playerName } from '../../i18n'
import { LM } from '../../pose/PoseDetector'
import { simProgress } from '../progress'
import { FunnyRenderer } from './FunnyRenderer'
import { FunnyState, SEATS, type FunnyEvents } from './FunnyState'
import { ASK } from './moves'
import { FunnySounds } from './sounds'
import { t } from './text'

declare global {
  interface Window {
    /** The running Funny Faces rules, in the simulator (`?sim`), for test scripts. */
    funnyfaces?: FunnyState
  }
}

/**
 * Funny Faces: Simon Says with faces, for ages 3 and up. The voice asks for a face (open
 * your mouth, a big smile, puff your cheeks, close your eyes, eyebrows up); each kid who holds
 * it a moment gets a star. A calm face at the start is the neutral face of each kid. The face
 * model with blendshapes (pose/FaceLandmarker) reads the faces; pose/expressions has the
 * thresholds, and moves.ts the faces.
 */
export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new FunnyRenderer(ctx, body, cameraAspect)
    const sounds = new FunnySounds(audio)

    const events: FunnyEvents = {
      calm() {
        void voice.say('Look at me with a calm face.', { interrupt: true })
      },
      ask(move, again) {
        if (!again) sounds.ask()
        void voice.say(ASK[move], { interrupt: !again })
      },
      made(seat) {
        sounds.made()
        renderer.celebrate(seat)
        void voice.say('Great face!', { interrupt: true })
      },
      skip() {
        sounds.skip()
        void voice.say('Let’s try another face!', { interrupt: true })
      }
    }

    const state = new FunnyState(events)
    if (window.sim) window.funnyfaces = state
    const faces: (Readonly<Record<string, number>> | null | undefined)[] = Array(SEATS).fill(undefined)
    const heads: ({ x: number; y: number } | null)[] = Array(SEATS).fill(null)

    return {
      resize(view) {
        renderer.resize(view)
      },

      reset() {
        state.reset(context.level)
        renderer.clear()
        simProgress('faces made', 1, () => state.total)
      },

      onPose(frame, now) {
        for (let seat = 0; seat < SEATS; seat++) {
          const person = frame.players[seat]
          const nose = person?.landmarks[LM.nose]
          // A head out of the picture has no face to read: nobody in this place
          if (!person || !nose || !(nose.x >= 0 && nose.x <= 1 && nose.y >= 0 && nose.y <= 1)) {
            faces[seat] = undefined
            heads[seat] = null
            continue
          }
          faces[seat] = frame.faces?.find((face) => face.personId === person.id)?.blendshapes ?? null
          heads[seat] = nose
        }
        state.observe(faces, now)
        renderer.setHeads(heads)
      },

      update(_deltaTime, now) {
        state.update(now)
        if (state.phase !== 'done') return null
        const [blue, pink] = state.points
        return {
          score: state.total,
          detail: pink > 0
            ? t('detailDuo', { blueName: playerName(0), blue, pinkName: playerName(1), pink })
            : t('detail', { n: state.total }),
          // No way to lose: every game that ends is a good game
          rating: 3,
          headline: { say: 'What funny faces!', text: t('headline') },
          cheer: { say: 'You are a funny face champion!', text: t('cheer') },
          // Each game asks for the same number of faces: there is no best to beat
          record: false
        }
      },

      render(now) {
        renderer.render(state, now)
      }
    }
  }
}

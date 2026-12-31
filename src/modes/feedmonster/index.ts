import { playClock } from '../../game/playClock'
import type { ModeDefinition } from '../types'
import { handPoints, type ViewPoint } from '../../pose/objects'
import { simProgress } from '../progress'
import { outerSide } from '../showfind/rules'
import { MonsterRenderer } from './MonsterRenderer'
import { MonsterState, type MonsterEvents } from './MonsterState'
import { mouthSpot } from './rules'
import { MonsterSounds } from './sounds'
import { t } from './text'

/** How fast the monster follows the kid, per pose frame, so its mouth does not shake. */
const FOLLOW = 0.1

declare global {
  interface Window {
    /** The running Feed the Monster rules, in the simulator (`?sim`), for test scripts. */
    feedmonster?: MonsterState
  }
}

/**
 * Feed the Monster: a friendly monster beside the kid opens its mouth; the kid holds a real
 * banana, apple or orange up to it, and the monster eats it (for pretend) with a happy sound.
 * The object model finds the fruit (pose/ObjectDetector); the pose model tells where the kid
 * stands, so the mouth is always in reach of a stretched arm.
 */
export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new MonsterRenderer(ctx, body, cameraAspect)
    const sounds = new MonsterSounds(audio)
    /** The mouth in view coordinates, smoothed; null until the kid is in view. */
    let mouth: ViewPoint | null = null
    /** The side of the kid the monster stands on, picked when the kid shows up: the side with room. */
    let side: -1 | 1 | null = null

    const events: MonsterEvents = {
      hungry(first) {
        sounds.open()
        void voice.say(first ? 'I am so hungry! Do you have a banana, an apple or an orange?' : 'More, please!')
      },
      look() {
        void voice.say('Look around the room for a banana, an apple or an orange!')
      },
      closer() {
        void voice.say('Bring it to my mouth!')
      },
      eat() {
        sounds.eat()
        if (mouth) renderer.celebrate(mouth)
        void voice.say('Yum yum! Thank you!', { interrupt: true })
      }
    }

    const state = new MonsterState(events)
    if (window.sim) window.feedmonster = state

    return {
      resize(view) {
        renderer.resize(view)
      },

      reset() {
        state.reset(context.level, playClock.now())
        renderer.clear()
        mouth = null
        side = null
        simProgress('bites', 1, () => state.bites)
        if (window.sim) window.simWanted = () => (state.phase === 'hungry' && mouth ? { label: 'banana', at: mouth } : null)
      },

      onPose(frame, now) {
        const kid = frame.players[0]
        if (!kid) return
        const aspect = cameraAspect()
        side ??= outerSide(kid) === 1 ? -1 : 1
        const spot = mouthSpot(kid, aspect, side)
        mouth = mouth ? { x: mouth.x + (spot.x - mouth.x) * FOLLOW, y: mouth.y + (spot.y - mouth.y) * FOLLOW } : spot
        state.observe({ objects: frame.objects, hands: handPoints(frame.players), mouth, aspect }, now)
      },

      update(_deltaTime, now) {
        state.update(now)
        if (state.phase !== 'done') return null
        return {
          score: state.bites,
          detail: t('detail', { n: state.bites }),
          // No way to lose: the monster eats until it is full
          rating: 3,
          headline: { say: 'My tummy is full!', text: t('headline') },
          cheer: { say: 'Thank you for the yummy food!', text: t('cheer') },
          record: false
        }
      },

      render(now) {
        renderer.render(state, mouth, now)
      }
    }
  }
}

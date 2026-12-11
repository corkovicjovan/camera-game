import type { ModeDefinition } from '../types'
import { WipeRenderer } from './WipeRenderer'
import { MAX_PEOPLE, PICTURES_PER_ROUND, WipeState, type WipeEvents } from './WipeState'
import { playCover, playMelt, playReveal, playSqueak } from './sounds'

/** One squeak per this many ms at most while a hand wipes. */
const SQUEAK_MS = 140
/** A hand this fast (px per 60 Hz frame) squeaks. */
const SQUEAK_SPEED = 3

declare global {
  interface Window {
    /** The running Window Wipe rules, in the simulator (`?sim`), for test scripts. */
    windowwipe?: WipeState
  }
}

export const mode: ModeDefinition = {
  id: 'windowwipe',
  title: 'Window Wipe',
  description: 'Wipe the window clean with your hands. What is hiding?',
  art: 'rr-pup',
  card: { color: '#8FD8FF', deep: '#3F95C9', ink: '#2B2D5B' },
  players: 1,
  maxPeople: MAX_PEOPLE,
  order: 12,
  findHint: 'Step back so the camera sees you. A grown-up can help wipe!',

  create(context) {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new WipeRenderer(ctx, body, cameraAspect)
    let lastSqueak = 0

    const events: WipeEvents = {
      start(dirt, first) {
        const line = first ? 'Wipe the window! What is hiding?'
          : dirt === 'mud' ? 'Oh no, mud! Wipe it off!' : 'Foggy window! Wipe, wipe, wipe!'
        void voice.say(line)
      },
      halfway() {
        void voice.say('I can see something!')
      },
      clear() {
        playMelt(audio)
      },
      reveal(picture) {
        playReveal(audio)
        renderer.celebrate()
        void voice.say(renderer.showsArt ? picture.say : picture.drawn.say, { interrupt: true })
      },
      cover(dirt) {
        playCover(audio, dirt === 'mud')
      },
      rub(speed) {
        const now = performance.now()
        if (speed < SQUEAK_SPEED || now - lastSqueak < SQUEAK_MS) return
        lastSqueak = now
        playSqueak(audio, speed)
      }
    }

    const state = new WipeState(events)
    if (window.sim) window.windowwipe = state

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
        if (state.phase !== 'done') return null
        return {
          score: state.found,
          detail: `${PICTURES_PER_ROUND} hidden pictures found`,
          rating: 3,
          headline: 'All clean!',
          cheer: 'You found them all!',
          // Every round finds the same number of pictures: there is no best to beat
          record: false
        }
      },

      render(now) {
        state.trackPoints(now)
        renderer.render(state, now)
      }
    }
  }
}

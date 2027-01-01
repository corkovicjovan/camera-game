import { playClock } from '../../game/playClock'
import type { ModeDefinition } from '../types'
import { handPoints, type ViewPoint } from '../../pose/objects'
import { simProgress } from '../progress'
import { onSpot, SKIP_RADIUS, skipSpot } from './rules'
import { ShowFindRenderer } from './ShowFindRenderer'
import { ShowFindState, type ShowFindEvents } from './ShowFindState'
import { ShowFindSounds } from './sounds'
import { t } from './text'

/** How fast the skip arrow follows the kid, per pose frame, so it does not shake. */
const FOLLOW = 0.15

declare global {
  interface Window {
    /** The running Show and Find rules, in the simulator (`?sim`), for test scripts. */
    showfind?: ShowFindState
  }
}

/**
 * Show and Find: the voice asks for an everyday thing ("Find a cup!"), a kid finds it in the
 * room and holds it up, and it becomes a sticker. The object model tells what the kid holds
 * (pose/ObjectDetector); the pose model tells where the hands are, so a cup that stands on a
 * table does not count. No fail: a thing that does not come goes by with a kind word, and a
 * hand on the skip arrow skips it.
 */
export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new ShowFindRenderer(ctx, body, cameraAspect)
    const sounds = new ShowFindSounds(audio)

    const events: ShowFindEvents = {
      ask(thing) {
        sounds.ask()
        void voice.say(thing.ask)
      },
      remind(thing) {
        void voice.say(thing.remind)
      },
      wrong(seen, wanted) {
        void voice.say(`${seen.that} ${wanted.ask}`, { interrupt: true })
      },
      found(_thing, object) {
        sounds.found()
        renderer.celebrate(object)
        void voice.say('You found it!', { interrupt: true })
      },
      next(_thing, why) {
        sounds.next()
        void voice.say(why === 'skip' ? 'Okay, let’s find something else!' : 'Let’s find something else!', { interrupt: true })
      }
    }

    const state = new ShowFindState(events)
    if (window.sim) window.showfind = state
    /** The skip arrow in view coordinates, smoothed; null while no kid is in view. */
    let skip: ViewPoint | null = null
    // Only update runs during play. Finding players, countdowns and pauses cost no ask time.
    let playMs = 0

    return {
      resize(view) {
        renderer.resize(view)
      },

      reset() {
        playMs = playClock.now()
        state.reset(context.level, playMs)
        renderer.clear()
        skip = null
        simProgress('things found', 1, () => state.found.length)
        if (window.sim) window.simWanted = () => state.wanted && { label: state.wanted, at: null }
      },

      onPose(frame) {
        const aspect = cameraAspect()
        const kid = frame.players.find((player) => player !== null) ?? null
        if (kid) {
          const spot = skipSpot(kid, aspect)
          skip = skip ? { x: skip.x + (spot.x - skip.x) * FOLLOW, y: skip.y + (spot.y - skip.y) * FOLLOW } : spot
        } else {
          skip = null
        }
        const hands = handPoints(frame.players)
        state.observe({ objects: frame.objects, hands, aspect, skip: skip !== null && onSpot(hands, skip, SKIP_RADIUS, aspect) }, playMs)
      },

      update(deltaTime) {
        playMs += deltaTime
        state.update(playMs)
        if (state.phase !== 'done') return null
        const found = state.found.length
        return {
          score: found,
          detail: t('detail', { n: found }),
          // No way to lose: each game gives a sticker, more finds a better one
          rating: Math.max(1, Math.min(3, Math.ceil((3 * found) / state.goal))) as 1 | 2 | 3,
          headline: { say: 'Great finding!', text: t('headline') },
          cheer: { say: 'You are a super finder!', text: t('cheer') },
          // The things differ from game to game: there is no best to beat
          record: false
        }
      },

      render() {
        renderer.render(state, state.wanted ? skip : null, playMs)
      }
    }
  }
}

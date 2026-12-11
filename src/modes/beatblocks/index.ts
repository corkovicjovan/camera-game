import type { ModeDefinition } from '../types'
import { BeatRenderer } from './BeatRenderer'
import { BeatState, type BeatEvents } from './BeatState'
import { playBeat, playBump, playCombo, playCut, playMiss, playPart } from './sounds'

/** Stars on the game-over panel, by the share of blocks cut. */
const RATING_SHARES = [0.35, 0.6, 0.85]
const COMBO_CHEERS = new Map([[10, 'Ten in a row!'], [20, 'Twenty in a row!'], [40, 'Beat master!']])
const HAND_LINES = ['Blue blocks: left hand!', 'Pink blocks: right hand!'] as const
const WRONG_WAY_LINE = 'Swipe the way the arrow points!'
/** The voice repeats a hint no sooner than this. */
const HINT_REPEAT_MS = 6000

declare global {
  interface Window {
    /** The running Beat Blocks rules, in the simulator (`?sim`), for test scripts. */
    beatblocks?: BeatState
  }
}

export const mode: ModeDefinition = {
  id: 'beatblocks',
  title: 'Beat Blocks',
  description: 'Swipe each block the way its arrow points: blue with your left hand, pink with your right!',
  art: 'gem',
  card: { color: '#6A5BFF', deep: '#3B2FB8' },
  players: 1,
  order: 31,
  findHint: 'Step back so the camera sees you and both your hands',

  create(context) {
    const { ctx, audio, voice, body, cameraAspect, best } = context
    const renderer = new BeatRenderer(ctx, body, cameraAspect)

    const events: BeatEvents = {
      cut(block, x, y, size, points, combo) {
        const perfect = block.judgement === 'perfect'
        playCut(audio, perfect, combo)
        renderer.slice(block, x, y, size, perfect)
        renderer.popup(x, y - size * 0.6, perfect ? `Perfect! +${points}` : `Good +${points}`, perfect ? '#FFD23F' : 'white')
        const cheer = COMBO_CHEERS.get(combo)
        if (cheer) {
          playCombo(audio)
          void voice.say(cheer)
        }
      },
      miss(block) {
        playMiss(audio)
        const land = state.landing(block.note)
        renderer.popup(land.x, land.y - state.blockSize * 0.6, 'Miss', '#B8B8D8')
      },
      wrongHand(block) {
        playBump(audio)
        void voice.say(HAND_LINES[block.note.hand], { repeatAfter: HINT_REPEAT_MS })
      },
      wrongWay() {
        playBump(audio)
        void voice.say(WRONG_WAY_LINE, { repeatAfter: HINT_REPEAT_MS })
      },
      part(part) {
        playPart(audio)
        void voice.say(part.line, { interrupt: true })
      },
      beat(beat, delay) {
        playBeat(audio, beat, delay)
      }
    }

    const state = new BeatState(events, 60000 / audio.musicTempo, audio.musicStartDelay)
    if (window.sim) window.beatblocks = state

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
        state.setPlayer(frame.players[0], cameraAspect(), now)
      },

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (!state.finished) return null
        const total = state.blocks.length
        const share = state.cuts / total
        const score = state.score
        return {
          score,
          detail: `${state.cuts} of ${total} blocks · ${state.perfects} perfect · best run ${state.bestCombo}`,
          rating: RATING_SHARES.filter((s) => share >= s).length as 0 | 1 | 2 | 3,
          headline: 'Song over!',
          cheer: score > best() ? 'New high score!' : share >= RATING_SHARES[1] ? 'Great rhythm!' : 'Great try!'
        }
      },

      render(now, debug) {
        state.track(now)
        renderer.render(state, now, debug)
      }
    }
  }
}

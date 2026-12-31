import type { ModeContext, ModeDefinition, ModeInstance } from '../types'
import { FlapRenderer } from './FlapRenderer'
import { FlapState, type FlapEvents } from './FlapState'
import { playBigStar, playBump, playFlap, playStar, playTick } from './sounds'
import { t } from './text'
import { simProgress } from '../progress'
import { toyBox } from '../../game/toyBox'

/** Stars on the game-over panel, by the score. */
const RATING_SCORES = [10, 25, 40]
/** Runs of stars that get a cheer. */
const COMBO_CHEERS = new Map([[10, 'Ten stars in a row!'], [20, 'Twenty stars in a row! Wow!']])
const HINTS = {
  start: 'Flap your arms to fly up!',
  lean: 'Lean to the side to steer!',
  flap: 'Flap, flap, flap!'
} as const
/** The hints of Space Flap: Puff. */
const PUFF_HINTS: Readonly<Record<keyof typeof HINTS, string>> = {
  start: 'Puff your cheeks to fly up!',
  lean: 'Lean to the side to steer!',
  flap: 'Puff, puff, puff!'
}
/** The voice says the rock line no more often than this. */
const BUMP_REPEAT_MS = 6000

declare global {
  interface Window {
    /** The running Space Flap rules, in the simulator (`?sim`), for test scripts. */
    spaceflap?: FlapState
  }
}

export const mode: ModeDefinition = {
  create: (context) => createFlap(context, false)
}

/** Space Flap: Puff, the menu card spaceflap-puff: puff the cheeks to fly (puff.ts). */
export const puffMode: ModeDefinition = {
  create: (context) => createFlap(context, true)
}

function createFlap(context: ModeContext, puff: boolean): ModeInstance {
  const { ctx, audio, voice, body, cameraAspect, best } = context
  const renderer = new FlapRenderer(ctx, body, cameraAspect)

  const events: FlapEvents = {
    catchStar(thing, points, combo) {
      renderer.catchStar(thing, points)
      const cheer = COMBO_CHEERS.get(combo)
      if (thing.kind === 'big') {
        playBigStar(audio)
        void voice.say('Super star!', { interrupt: true })
      } else {
        playStar(audio, combo)
        if (cheer) void voice.say(cheer)
      }
    },
    bump() {
      playBump(audio)
      renderer.bump(state.bird)
      void voice.say('Oops! Watch out for the rocks!', { repeatAfter: BUMP_REPEAT_MS })
    },
    flap(strength) {
      playFlap(audio, strength)
    },
    level(level) {
      audio.playLevelUp()
      void voice.say(`Level ${level}! More stars!`, { interrupt: true })
    },
    hint(kind) {
      void voice.say(puff ? PUFF_HINTS[kind] : HINTS[kind])
    },
    tick(secondsLeft) {
      playTick(audio, secondsLeft)
    }
  }

  const state = new FlapState(events)
  if (window.sim) window.spaceflap = state

  return {
    resize(view) {
      renderer.resize(view)
      state.resize(view.width, view.height)
    },

    reset() {
      state.reset(context.level, context.seated, puff)
      renderer.clearEffects()
      // Toy Hero: the kid's toy flies as the bird, while the switch of "My toy" is on
      renderer.toy = toyBox.inGames
      simProgress('stars caught', 1, () => state.stars)
    },

    onPose(frame, now) {
      const player = frame.players[0]
      const face = puff ? frame.faces?.find((f) => f.personId === player?.id)?.blendshapes ?? null : null
      state.setPlayer(player, cameraAspect(), now, face)
    },

    forgetMoves: () => state.forgetMoves(),

    update(deltaTime, now) {
      state.update(deltaTime, now)
      if (!state.finished) return null
      const score = state.score
      return {
        score,
        detail: t('detail', { n: state.stars, combo: state.bestCombo }),
        rating: RATING_SCORES.filter((s) => score >= s).length as 0 | 1 | 2 | 3,
        headline: { say: 'Time!', text: t('headline') },
        cheer: score > best()
          ? { say: 'New high score!', text: t('result.newHighScore') }
          : score >= RATING_SCORES[1]
            ? { say: 'Star catcher!', text: t('cheer') }
            : { say: 'Great try!', text: t('result.greatTry') }
      }
    },

    render(now, debug) {
      renderer.render(state, now, debug)
    }
  }
}

import { playClock } from '../../game/playClock'
import { toyBox } from '../../game/toyBox'
import { coverRect } from '../../renderer/body'
import { toyAim } from '../../segmentation/toyMask'
import type { ModeDefinition, ModeInstance } from '../types'
import { makeToy } from './cutout'
import { ToyRenderer } from './ToyRenderer'
import { ToyState } from './ToyState'

/** The voice of the hold count; "Hold still!" starts it, in place of "Three". */
const COUNT_WORDS: Readonly<Record<number, string>> = { 3: 'Hold still!', 2: 'Two', 1: 'One' }
/** "Hold still!" again no sooner than this, when the count starts over. */
const STILL_REPEAT_MS = 2500
const SAY_RAISE = 'Hold your toy up high!'
const SAY_WOW = 'Wow! What a cool toy!'
const SAY_MISS = 'I can’t see a toy. Hold it up high and try again!'
/** A tap counts only while Toy Hero runs: its update ran this recently. */
const RUNNING_MS = 250

/**
 * Toy Hero: the kid holds a favorite toy up high. The point just above the raised hand (from
 * the pose), or a tap of a grown-up on the toy, picks the toy; after "Hold still: 3, 2, 1" the
 * game cuts it out once, trims the hand off and shows it with a "Wow!". The shell then offers
 * "Keep it" (game/toyBox: the games use it) or "Try again". The toy is a camera picture: it
 * stays in memory only and is never saved or sent (PRIVACY.md).
 */
export const mode: ModeDefinition = {
  create(context): ModeInstance {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new ToyRenderer(ctx, body, cameraAspect)
    let view = { width: 0, height: 0 }
    /** Counts the rounds, so a cut that comes back after a new round started is dropped. */
    let round = 0
    let updatedAt = -Infinity

    const state: ToyState<HTMLCanvasElement> = new ToyState({
      count(n) {
        if (n === 3) void voice.say(COUNT_WORDS[3], { interrupt: true, repeatAfter: STILL_REPEAT_MS })
        else void voice.say(COUNT_WORDS[n], { interrupt: true })
        audio.tone(n === 3 ? 660 : 660 + (3 - n) * 110, { duration: 0.09, type: 'triangle', volume: 0.12 })
      },
      raise() {
        void voice.say(SAY_RAISE)
      },
      cut(aim) {
        // A rising magic sweep while the model runs
        audio.tone(520, { duration: 0.5, type: 'sine', volume: 0.12, slideTo: 1560 })
        const cutRound = round
        const aspect = cameraAspect()
        context.cutToy(aim.point).then(
          (shot) => (shot ? makeToy(shot, aim, aspect) : null),
          (error: unknown) => {
            console.warn('Toy cut failed', error)
            return null
          }
        ).then((toy) => {
          if (cutRound === round) state.cutDone(toy, playClock.now())
          else if (toy) toy.width = toy.height = 0
        })
      },
      wow() {
        audio.playLevelUp()
        renderer.burst()
        void voice.say(SAY_WOW, { interrupt: true })
      },
      miss() {
        audio.playBadCatch()
        void voice.say(SAY_MISS, { interrupt: true })
      }
    })

    // A grown-up taps the toy on the screen: the count runs there, without the pose
    ctx.canvas.addEventListener('pointerdown', (event) => {
      if (playClock.now() - updatedAt > RUNNING_MS) return
      const box = ctx.canvas.getBoundingClientRect()
      const rect = coverRect(view.width, view.height, cameraAspect())
      // The view shows mirrored, like the pose points: no turn around here
      const x = (event.clientX - box.left - rect.x) / rect.width
      const y = (event.clientY - box.top - rect.y) / rect.height
      if (x > 0 && x < 1 && y > 0 && y < 1) state.tap({ x, y }, playClock.now())
    })

    return {
      resize(next) {
        view = next
        renderer.resize(next)
      },

      reset() {
        round++
        // The toy of the last round goes, unless the kid kept it (game/toyBox holds it then)
        if (state.toy && state.toy !== toyBox.picture) state.toy.width = state.toy.height = 0
        state.reset(playClock.now())
        renderer.clear()
      },

      // A grown-up can tap the toy with nobody in view
      waits: true,

      onPose(frame, now) {
        const player = frame.players[0]
        state.see(player ? toyAim(player.landmarks, cameraAspect()) : null, now)
      },

      update(_deltaTime, now) {
        updatedAt = now
        if (!state.update(now) || !state.toy) return null
        updatedAt = -Infinity
        return { score: 0, detail: '', rating: 3, record: false, toy: state.toy }
      },

      render(now) {
        renderer.render(state, now)
      }
    }
  }
}

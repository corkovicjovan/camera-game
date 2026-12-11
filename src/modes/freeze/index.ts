import type { ModeDefinition } from '../types'
import { COLORS, FreezeRenderer, NAMES } from './FreezeRenderer'
import { FREEZE_POINTS, FreezeState, MAX_PLAYERS, ROUNDS, type FreezeEvents } from './FreezeState'
import { FreezeSounds } from './sounds'

declare global {
  interface Window {
    /** The running Freeze Dance rules, in the simulator (`?sim`), for test scripts. */
    freeze?: FreezeState
  }
}

/** A tick every this many ms while the players hold the freeze. */
const TICK_MS = 500
/** Stars on the game-over panel, by the freezes the best player held. */
const STAR_FREEZES = [3, 6, 9]
/** The voice does not repeat "keep dancing" for the same player sooner than this. */
const LAZY_REPEAT_MS = 6000

export const mode: ModeDefinition = {
  id: 'freeze',
  title: 'Freeze Dance',
  description: 'Dance to the music. When it stops, freeze!',
  art: 'snowflake',
  card: { color: '#4FB6F0', deep: '#2368B8' },
  players: 1,
  maxPeople: MAX_PLAYERS,
  order: 42,
  findHint: 'Step back so the camera sees you. Friends can dance too!',

  create(context) {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new FreezeRenderer(ctx, body, cameraAspect)
    const sounds = new FreezeSounds(audio)
    let lastTick = 0

    const events: FreezeEvents = {
      dance(round, tempo, until) {
        const now = performance.now()
        // The shell starts the music for the first round
        if (round > 0) {
          audio.startMusic(tempo)
          sounds.thaw()
          void voice.say(round === ROUNDS - 1 ? 'Last round! Dance!' : round % 3 === 0 ? 'Faster! Dance!' : 'Dance!', { interrupt: true })
        }
        sounds.startDrums(now, audio.musicTempo, audio.musicStartDelay, until)
      },
      freeze() {
        audio.stopMusic(true)
        sounds.stopDrums()
        sounds.scratch()
        void voice.say('Freeze!', { interrupt: true })
        renderer.flash()
        renderer.shakeScreen(5, 200)
        lastTick = 0
      },
      caught(player) {
        sounds.caught()
        renderer.burst(player, 'caught')
        renderer.shakeScreen(8, 260)
        const name = NAMES[player.slot]
        void voice.say(state.solo ? 'You moved!' : player.lives === 0 ? `${name} is out!` : `${name} moved!`)
      },
      roundEnd(held, caught) {
        for (const p of held) {
          renderer.burst(p, 'ice')
          renderer.popup(p, `+${FREEZE_POINTS}`, '#FFD23F')
        }
        if (held.length > 0) sounds.held()
        if (caught.length === 0 && held.length > 0) void voice.say(state.solo ? 'Great freeze!' : 'Everyone froze!')
      },
      lazy(player) {
        const line = state.solo ? 'Keep dancing!' : `${NAMES[player.slot]}, keep dancing!`
        void voice.say(line, { repeatAfter: LAZY_REPEAT_MS })
      }
    }

    const state = new FreezeState(events)
    if (window.sim) window.freeze = state

    return {
      resize(view) {
        renderer.resize(view)
      },

      reset() {
        state.reset(context.level)
        sounds.stopDrums()
        renderer.clearEffects()
      },

      onPose(frame, now) {
        state.onPose(frame, now, cameraAspect())
      },

      update(deltaTime, now) {
        state.update(deltaTime, now)
        sounds.updateDrums(now)
        if (state.phase === 'freeze' && now >= state.judgeFrom) {
          const tick = Math.floor((now - state.judgeFrom) / TICK_MS) + 1
          if (tick !== lastTick) {
            lastTick = tick
            sounds.tick()
          }
        }
        if (state.phase !== 'over') return null

        const ranked = [...state.players].sort((a, b) => b.score - a.score)
        const top = ranked[0]
        const score = top?.score ?? 0
        const held = top?.held ?? 0
        const rating = STAR_FREEZES.filter((n) => held >= n).length as 0 | 1 | 2 | 3
        if (state.solo) {
          const survived = top !== undefined && top.lives > 0
          return {
            score,
            detail: `${held} of ${ROUNDS} freezes held`,
            rating,
            headline: survived ? 'You made it!' : 'Game over',
            cheer: survived ? 'Ice cold freezing!' : undefined
          }
        }
        const tie = ranked.length > 1 && ranked[1].score === score
        return {
          score,
          detail: ranked.map((p) => `${NAMES[p.slot]} ${p.score}`).join(' · '),
          rating,
          headline: tie ? 'It’s a tie!' : `${NAMES[top.slot]} wins!`,
          headlineColor: tie ? undefined : COLORS[top.slot],
          cheer: tie ? 'Great dancing, everyone!' : 'Best freezer on the floor!'
        }
      },

      render(now, debug) {
        renderer.render(state, now, sounds.beat(now), debug)
      }
    }
  }
}

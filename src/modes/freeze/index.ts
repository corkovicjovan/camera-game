import { playClock } from '../../game/playClock'
import type { ModeDefinition } from '../types'
import { COLORS, FreezeRenderer, NAMES } from './FreezeRenderer'
import { FREEZE_POINTS, FreezeState, ROUNDS, type FreezeEvents } from './FreezeState'
import { FreezeSounds } from './sounds'
import { playerName } from '../../i18n'
import { t } from './text'
import { simProgress } from '../progress'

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
  create(context) {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new FreezeRenderer(ctx, body, cameraAspect)
    const sounds = new FreezeSounds(audio)
    let lastTick = 0

    const events: FreezeEvents = {
      dance(round, tempo, until) {
        const now = playClock.now()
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
        // Players 5 and 6 (Party mode) have no recorded name: "You moved!", and no line when out
        if (state.solo || player.slot >= NAMES.length) {
          if (player.lives > 0 || state.solo) void voice.say('You moved!')
          return
        }
        const name = NAMES[player.slot]
        void voice.say(player.lives === 0 ? `${name} is out!` : `${name} moved!`)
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
        const line = state.solo || player.slot >= NAMES.length ? 'Keep dancing!' : `${NAMES[player.slot]}, keep dancing!`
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
        simProgress('freezes held', 1, () => state.players.reduce((n, p) => n + p.held, 0))
      },

      onPose(frame, now) {
        state.onPose(frame, now, cameraAspect())
      },

      // A step in the freeze costs a heart
      quiet: () => state.phase === 'freeze',

      forgetMoves: () => state.forgetMoves(),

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
            detail: t('held', { held, total: ROUNDS }),
            rating,
            headline: survived ? { say: 'You made it!', text: t('madeIt') } : { say: 'Game over', text: t('result.gameOver') },
            cheer: survived ? { say: 'Ice cold freezing!', text: t('iceCold') } : undefined
          }
        }
        const tie = ranked.length > 1 && ranked[1].score === score
        return {
          score,
          detail: ranked.map((p) => `${playerName(p.slot)} ${p.score}`).join(' · '),
          rating,
          headline: tie
            ? { say: 'It’s a tie!', text: t('result.tie') }
            : { say: top.slot < NAMES.length ? `${NAMES[top.slot]} wins!` : 'You win!', text: t('result.wins', { name: playerName(top.slot) }) },
          headlineColor: tie ? undefined : COLORS[top.slot],
          cheer: tie
            ? { say: 'Great dancing, everyone!', text: t('greatDancing') }
            : { say: 'Best freezer on the floor!', text: t('bestFreezer') }
        }
      },

      render(now, debug) {
        renderer.render(state, now, sounds.beat(now), debug)
      }
    }
  }
}

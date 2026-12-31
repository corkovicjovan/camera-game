import type { ModeDefinition } from '../types'
import { COLORS, NAMES, ShapeWallRenderer } from './ShapeWallRenderer'
import { POINTS, ShapeWallState, TIPS, type ShapeWallEvents } from './ShapeWallState'
import { playBonk, playClose, playCount, playFitting, playPass, playWall } from './sounds'
import { playerName } from '../../i18n'
import { t } from './text'
import { simProgress } from '../progress'

declare global {
  interface Window {
    /** The running Shape Wall rules, in the simulator (`?sim`), for test scripts. */
    shapewall?: ShapeWallState
  }
}

/** Stars on the game-over panel, by the best player's points out of the most possible. */
const RATING_SHARES = [0.3, 0.55, 0.8]

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, cameraAspect } = context
    const renderer = new ShapeWallRenderer(ctx, body, cameraAspect)

    const events: ShapeWallEvents = {
      wallStart(shape, wall) {
        playWall(audio)
        const last = state.walls - 1
        if (wall === last) void voice.say('Last wall!', { interrupt: true })
        void voice.say(shape.spec.say, { interrupt: wall < last })
      },
      count(n) {
        playCount(audio, n)
      },
      fitting(p) {
        playFitting(audio, p.slot)
      },
      judged(players, passed) {
        for (const p of players) {
          if (p.points > 0) renderer.popup(p, `+${p.points}`)
          if (p.grade === 'perfect') renderer.burst(p, 70)
          else if (p.grade === 'fit') renderer.burst(p, 35)
          else if (p.grade === 'close') renderer.burst(p, 12, ['#FFD23F', '#FFFFFF'])
          else renderer.burst(p, 18, [state.shape.spec.color, '#FFFFFF'])
        }
        const misses = players.filter((p) => p.grade === 'close' || p.grade === 'bonk')
        if (passed) {
          playPass(audio, players.some((p) => p.grade === 'perfect'))
        } else if (players.some((p) => p.grade === 'bonk')) {
          playBonk(audio)
          renderer.shakeScreen(9, 300)
        } else {
          playClose(audio)
          renderer.shakeScreen(4, 200)
        }

        if (players.length === 1) {
          const [p] = players
          const line = p.grade === 'perfect' ? 'Perfect fit!' : p.grade === 'fit' ? 'You fit!'
            : p.grade === 'close' ? 'So close!' : 'Bonk!'
          void voice.say(line, { interrupt: true })
          // A tip for the next wall, after the grade
          if (misses.length > 0) void voice.say(p.tip ? TIPS[p.tip] : 'Try the next one!')
        } else if (players.length > 1) {
          const fit = players.filter((p) => !misses.includes(p))
          const line = misses.length === 0 ? 'You both fit!'
            : fit.length === 1 ? `${NAMES[fit[0].slot]} fits!` : 'Bonk! Next wall!'
          void voice.say(line, { interrupt: true })
        }
      }
    }

    const state = new ShapeWallState(events)
    if (window.sim) window.shapewall = state

    return {
      resize(view) {
        renderer.resize(view)
        state.resize(view.width, view.height)
      },

      reset() {
        state.reset(context.level, context.seated)
        renderer.clearEffects()
        simProgress('walls fit through', 1, () => state.players.reduce((n, p) => n + p.fits, 0))
      },

      onPose(frame, now) {
        state.onPose(frame, cameraAspect(), now)
      },

      // The kids get into the shape and hold it until the wall has passed
      quiet: () => state.phase !== 'result',

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (!state.finished) return null

        const ranked = state.players.filter((p) => p.played).sort((a, b) => b.score - a.score)
        const top = ranked[0]
        const score = top?.score ?? 0
        const walls = state.walls
        const rating = RATING_SHARES.filter((s) => score >= s * walls * POINTS.perfect).length as 0 | 1 | 2 | 3
        if (state.solo) {
          const fits = top?.fits ?? 0
          return {
            score,
            detail: t('fits', { fits, walls }),
            rating,
            headline: fits === walls
              ? { say: 'Wall master!', text: t('wallMaster') }
              : { say: 'All walls done!', text: t('allDone') },
            cheer: fits === walls ? { say: 'You fit through every wall!', text: t('everyWall') } : undefined
          }
        }
        const tie = ranked[1].score === score
        return {
          score,
          detail: ranked.map((p) => `${playerName(p.slot)} ${p.score}`).join(' · '),
          rating,
          headline: {
            say: tie ? 'It’s a tie!' : `${NAMES[top.slot]} wins!`,
            text: tie ? t('result.tie') : t('result.wins', { name: playerName(top.slot) })
          },
          headlineColor: tie ? undefined : COLORS[top.slot],
          cheer: { say: tie ? 'Super shapes, both of you!' : 'Great shapes, both of you!', text: t(tie ? 'cheer.tie' : 'cheer.win') }
        }
      },

      render(now, debug) {
        state.track(now)
        renderer.render(state, now, debug)
      }
    }
  }
}

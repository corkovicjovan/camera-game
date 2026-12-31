import type { ModeContext, ModeDefinition, ModeInstance } from '../types'
import { coverRect } from '../../renderer/body'
import { playerName } from '../../i18n'
import { COLORS, VolleyRenderer } from './VolleyRenderer'
import { t } from './text'
import { simProgress } from '../progress'
import { VolleyState, type VolleyEvents } from './VolleyState'
import { playCheer, playHit, playHurry, playLand, playMiss, playNet, playParty, playPoint, playServe, playTick, playWall } from './sounds'

/** Stars on the game-over panel, by the longest rally: playing together counts. */
const RATING_RALLIES = [2, 4, 7]
/** Keep-up stars, by the most hits in a row. */
const SOLO_RATING_HITS = [3, 8, 15]
/** Rally lengths that get a cheer, and the text key of the cheer. */
const CHEERS: Record<number, Parameters<typeof t>[0]> = {
  3: 'cheer.nice', 5: 'cheer.super', 8: 'cheer.amazing', 10: 'cheer.wow', 15: 'cheer.legends', 20: 'cheer.unstoppable'
}

export const mode: ModeDefinition = {
  create: (context) => createVolley(context, false)
}

/** Keep-up: one kid keeps the ball in the air for 60 s. Its menu entry is src/modes/volley-solo. */
export const soloMode: ModeDefinition = {
  create: (context) => createVolley(context, true)
}

function createVolley(context: ModeContext, solo: boolean): ModeInstance {
  const { ctx, audio, body, cameraAspect, best } = context
  const renderer = new VolleyRenderer(ctx, body, cameraAspect)
  /** Hits on the ball this round, for the simulator check. */
  let hits = 0

  const events: VolleyEvents = {
    serve(server, ball) {
      playServe(audio)
      renderer.ring(ball.x, ball.y, ball.r, COLORS[server])
    },
    hit(player, ball, power) {
      hits++
      playHit(audio, player, power)
      renderer.hitBurst(ball, COLORS[player], power)
      if (power > 0.6) renderer.shakeScreen(3, 120)
      // Keep-up: count the hits on the ball
      if (solo) renderer.popup(ball.x, ball.y - ball.r * 1.4, String(state.rally), 'white')
    },
    wall(power) {
      if (power > 0.1) playWall(audio, power)
    },
    net(power) {
      playNet(audio, power)
      renderer.shakeScreen(2, 100)
    },
    over(rally) {
      const cheer = CHEERS[rally]
      if (!cheer) return
      playCheer(audio, rally)
      renderer.popup(state.width / 2, state.netTop - state.height * 0.12, t(cheer), '#FFD23F')
      renderer.confetti(state.width / 2, state.netTop, '#FFD23F')
    },
    party(ball) {
      playParty(audio)
      renderer.banner(2, t('banner.party'), '#FFD23F', 1500)
      renderer.ring(ball.x, ball.y, ball.r, '#FFD23F')
    },
    point(scorer, ball) {
      playLand(audio)
      playPoint(audio, scorer)
      renderer.sandPuff(ball.x, state.groundY, true)
      renderer.confetti(scorer === 0 ? state.width * 0.25 : state.width * 0.75, state.height * 0.35, COLORS[scorer])
      renderer.shakeScreen(6, 220)
      const won = state.matchWon
      renderer.banner(2, t(won ? 'result.wins' : 'banner.point', { name: playerName(scorer) }), COLORS[scorer], 1900)
    },
    drop(ball, hits) {
      playLand(audio)
      playMiss(audio)
      renderer.sandPuff(ball.x, state.groundY, hits >= 3)
      renderer.shakeScreen(4, 160)
      renderer.banner(2, hits >= 3 ? t('banner.inARow', { n: hits }) : t('banner.oops'), hits >= 3 ? '#FFD23F' : 'white', 1900)
    },
    missedServe(server, ball) {
      playLand(audio)
      playMiss(audio)
      renderer.sandPuff(ball.x, state.groundY, false)
      renderer.banner(solo ? 2 : server, t(solo ? 'banner.tryAgain' : 'banner.yourServe'), COLORS[server], 1800)
    },
    tick(secondsLeft) {
      playTick(audio, secondsLeft)
    },
    finalStretch() {
      playHurry(audio)
      renderer.banner(2, t('banner.tenSeconds'), '#FF6B6B', 1600)
    }
  }

  const state = new VolleyState(events, solo)

  return {
    resize(viewport) {
      renderer.resize(viewport)
      state.resize(viewport.width, viewport.height)
    },

    reset() {
      state.reset(context.level, context.seated)
      renderer.clearEffects()
      hits = 0
      simProgress('ball hits', 1, () => hits)
      if (import.meta.env.DEV) {
        // For scripted tests with ?sim: read the balls and map screen points to camera points.
        // Both volley modes exist from the start; the handle points at the one that runs.
        Object.assign(window, {
          volley: {
            state,
            toCamera(x: number, y: number) {
              const rect = coverRect(state.width, state.height, cameraAspect())
              return { x: (x - rect.x) / rect.width, y: (y - rect.y) / rect.height }
            }
          }
        })
      }
    },

    onPose(frame, now) {
      state.setPeople(frame.players, cameraAspect(), now)
    },

    forgetMoves: () => state.forgetMoves(),

    playsOn: !solo,

    update(deltaTime, now) {
      state.update(deltaTime, now)
      if (!state.finished) return null

      // The best is the longest rally: the number both kids (or the one in keep-up) can beat
      const longest = state.bestRally
      if (solo) {
        return {
          score: longest,
          detail: t('detail.solo', { n: state.hits }),
          rating: SOLO_RATING_HITS.filter((h) => longest >= h).length as 0 | 1 | 2 | 3,
          headline: { say: 'Time’s up!', text: t('result.timesUp') }
        }
      }

      const blue = state.players[0].score
      const pink = state.players[1].score
      const tie = blue === pink
      return {
        score: longest,
        detail: t('detail.duo', { score: t('result.bluePink', { blue, pink }) }),
        rating: RATING_RALLIES.filter((r) => longest >= r).length as 0 | 1 | 2 | 3,
        headline: {
          say: tie ? 'It’s a tie!' : blue > pink ? 'Blue wins!' : 'Pink wins!',
          text: tie ? t('result.tie') : t('result.wins', { name: playerName(blue > pink ? 0 : 1) })
        },
        headlineColor: tie ? undefined : blue > pink ? COLORS[0] : COLORS[1],
        cheer: {
          say: longest > best() ? 'New best rally!' : longest >= 2 ? `Longest rally: ${longest} times over the net!` : 'Great game, both of you!',
          text: longest > best() ? t('end.bestRally') : longest >= 2 ? t('end.rally', { n: longest }) : t('end.bothOfYou')
        }
      }
    },

    render(now, debug) {
      state.trackHands(now)
      renderer.render(state, now, debug)
    }
  }
}

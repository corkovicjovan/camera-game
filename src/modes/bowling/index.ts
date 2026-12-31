import { playClock } from '../../game/playClock'
import type { ModeContext, ModeDefinition, ModeInstance } from '../types'
import { BowlingGame, type GameEvents } from './BowlingGame'
import { BowlingRenderer, COLORS, NAMES } from './BowlingRenderer'
import { scoreSheet } from './scoring'
import { t } from './text'
import { simProgress } from '../progress'
import { playerName } from '../../i18n'
import {
  playBallHit, playBumper, playBumpersUp, playGutter, playPinHit, playPins, playRelease, playRumble,
  playSpare, playStrike, playTurn, playVictory
} from './sounds'

/** Stars on the game-over panel, by the top score in 5 frames (at most 150); other frame counts scale them. */
const RATING_SCORES = [35, 60, 90]
/** Fewest ms between two pin clack sounds, so a strike does not turn into noise. */
const CLACK_MS = 35

declare global {
  interface Window {
    /** The bowling game that runs now (solo or 2 players), only with `?sim`, for test scripts. */
    bowling?: BowlingGame
  }
}

/** Bowling Party: Blue and Pink take turns, 5 frames each. */
export const mode: ModeDefinition = {
  create: (context) => createBowling(context, 2)
}

/** One kid bowls 5 frames alone, for a best score. Its menu entry is src/modes/bowling-solo. */
export const soloMode: ModeDefinition = {
  create: (context) => createBowling(context, 1)
}

function createBowling(context: ModeContext, players: 1 | 2): ModeInstance {
  const { ctx, audio, body, cameraAspect, best } = context
  const renderer = new BowlingRenderer(ctx, body, cameraAspect)
  let lastClack = 0
  let lastRumble = 0
  let rollSpeed = 0
  /** Balls this game that a swing rolled, not the automatic roll, for the simulator check. */
  let swings = 0
  let lastPoseAt = 0

  const clack = (play: () => void) => {
    const now = playClock.now()
    if (now - lastClack < CLACK_MS) return
    lastClack = now
    play()
  }

  const events: GameEvents = {
    ballHitPin(speed) {
      clack(() => playBallHit(audio, speed))
      if (speed > 2) renderer.shakeScreen(Math.min(8, speed), 160)
    },
    pinHitPin(speed) {
      if (speed > 0.3) clack(() => playPinHit(audio, speed))
    },
    gutter() {
      playGutter(audio)
    },
    bumper() {
      playBumper(audio)
    },
    pit() {
      audio.noise(0.25, 0.2, 300)
    },
    turn(player) {
      playTurn(audio, player)
    },
    release(_player, speed, auto) {
      if (!auto) swings++
      rollSpeed = speed
      playRelease(audio, speed)
      renderer.showPopup(auto ? t('release.auto') : t('speed', { n: Math.round(speed * 3.6) }), 'white', 1300)
    },
    result(player, outcome, pins) {
      renderer.celebrate(outcome, player, pins)
      if (outcome === 'strike') playStrike(audio, player)
      else if (outcome === 'spare') playSpare(audio, player)
      else if (outcome !== 'gutter') playPins(audio, pins)
    },
    bumpersUp() {
      playBumpersUp(audio)
    }
  }

  const game = new BowlingGame(events, players)
  const sim = new URLSearchParams(location.search).has('sim')
  /** activePlayers() answers, by whose turn it is. */
  const bowler = [[0], [1]]
  const skip = document.createElement('button')
  skip.className = 'corner-button calib-skip'
  skip.addEventListener('click', () => {
    game.skipTurn()
    skip.remove()
  })
  // Like the runner menu, disappear when play updates stop (pause, Back or another game).
  let hideSkip = 0
  function updateSkip(): void {
    if (!game.canSkip) {
      if (skip.isConnected) skip.remove()
      return
    }
    if (!skip.isConnected) {
      skip.textContent = t('skipTurn')
      ctx.canvas.after(skip)
    }
    clearTimeout(hideSkip)
    hideSkip = window.setTimeout(() => skip.remove(), 200)
  }

  return {
    resize(viewport) {
      renderer.resize(viewport)
    },

    reset() {
      skip.remove()
      lastPoseAt = 0
      game.reset(context.level, context.seated)
      renderer.clearEffects()
      // Both bowling modes exist from the start; the handle points at the one that runs
      if (sim) window.bowling = game
      swings = 0
      // The ball rolls by itself after a while: only a swing counts
      simProgress('balls bowled by a swing', 1, () => swings)
    },

    calibrated(bodies) {
      game.setBodies(bodies)
    },

    onPose(frame, now) {
      const dt = lastPoseAt ? now - lastPoseAt : 0
      lastPoseAt = now
      game.setPeople(frame.players, cameraAspect(), now, dt)
    },

    // The step to the side aims, and the arm swings
    quiet: () => game.phase === 'aim',

    // Only the bowler must stay in view; the other kid may step away until their turn
    activePlayers() {
      return bowler[game.active]
    },

    forgetMoves: () => game.forgetMoves(),

    update(deltaTime, now) {
      game.update(deltaTime)
      if (players === 2) updateSkip()
      const ball = game.lane.ball
      if (game.phase === 'roll' && ball.active && !ball.gutter && now - lastRumble > 220) {
        lastRumble = now
        playRumble(audio, rollSpeed)
      }
      if (!game.finished) return null

      const scores = game.scores()
      const top = Math.max(...scores)
      const { frames } = game.tuning
      const rating = RATING_SCORES.filter((s) => top >= (s * frames) / 5).length as 0 | 1 | 2 | 3
      renderer.winnerParty()
      if (players === 1) {
        playVictory(audio, 0)
        let strikes = 0
        for (const frame of scoreSheet(game.players[0].rolls, frames)) for (const m of frame.marks) if (m === 'X') strikes++
        return { score: top, detail: t('strikes', { n: strikes }), rating, strikes }
      }

      const [blue, pink] = scores
      const winner = game.winner
      playVictory(audio, winner)
      return {
        score: top,
        detail: t('result.bluePink', { blue, pink }),
        rating,
        headline: {
          say: winner === 2 ? 'It’s a tie!' : `${NAMES[winner]} wins!`,
          text: winner === 2 ? t('result.tie') : t('result.wins', { name: playerName(winner) })
        },
        headlineColor: winner === 2 ? undefined : COLORS[winner],
        cheer: {
          say: top > best() ? 'New high score!' : winner === 2 ? 'Super close! Play again?' : 'Great bowling, both of you!',
          text: top > best() ? t('result.newHighScore') : winner === 2 ? t('cheer.close') : t('cheer.both')
        }
      }
    },

    render(now, debug) {
      renderer.render(game, now, debug)
    }
  }
}

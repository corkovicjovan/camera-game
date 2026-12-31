import type { ModeContext, ModeDefinition, ModeInstance } from '../types'
import { balloonColor, COLORS, DuelRenderer, NAMES } from './DuelRenderer'
import { DuelState, type DuelEvents } from './DuelState'
import { playFreeze, playGold, playHurry, playPop, playSpiky, playTick, playVictory } from './sounds'
import { playerName } from '../../i18n'
import { t } from './text'
import { simProgress } from '../progress'

/** Stars on the game-over panel, by the winner's score. Real kids pop fewer than the simulator. */
const RATING_SCORES = [15, 35, 60]
/** Solo: one kid has the whole screen and gets more balloons than one side of the battle. */
const SOLO_RATING_SCORES = [20, 45, 75]

export const mode: ModeDefinition = {
  create: (context) => createDuel(context, false)
}

/** One kid pops balloons on the whole screen for 60 s. Its menu entry is src/modes/duel-solo. */
export const soloMode: ModeDefinition = {
  create: (context) => createDuel(context, true)
}

function createDuel(context: ModeContext, solo: boolean): ModeInstance {
  const { ctx, audio, body, cameraAspect, best } = context
  const renderer = new DuelRenderer(ctx, body, cameraAspect, solo)

  const events: DuelEvents = {
    pop(player, balloon, points) {
      const gold = balloon.kind === 'gold'
      playPop(audio, player, points)
      if (gold) playGold(audio, player)
      renderer.burst(balloon, balloonColor(balloon), gold)
      if (points > 0) renderer.popup(balloon.x, balloon.y - balloon.r, points, gold ? '#FFD23F' : COLORS[player], gold)
      renderer.shakeScreen(gold ? 7 : 3, gold ? 220 : 110)
      if (gold) renderer.banner(player, t('golden'), '#FFD23F', 900)
    },
    spiky(player, balloon) {
      playSpiky(audio)
      renderer.burst(balloon, '#6E4FA8', false)
      renderer.shakeScreen(9, 260)
      renderer.banner(player, t('spiky'), '#C9B5FF', 1100)
    },
    freeze(target, balloon) {
      playFreeze(audio)
      renderer.snowBurst(balloon)
      renderer.shakeScreen(6, 200)
      // The frozen side shows its own countdown, so the cheer goes to the kid who popped it
      renderer.banner((1 - target) as 0 | 1, t('froze', { name: playerName(target) }), '#8FE3FF', 1400)
    },
    tick(secondsLeft) {
      playTick(audio, secondsLeft)
    },
    finalStretch() {
      playHurry(audio)
      renderer.banner(2, t('hurry'), '#FF6B6B', 1600)
    }
  }

  const state = new DuelState(events, solo)

  return {
    resize(viewport) {
      renderer.resize(viewport)
      state.resize(viewport.width, viewport.height)
    },

    reset() {
      state.reset(context.level, context.seated)
      renderer.clearEffects()
      simProgress('balloons popped', 1, () => state.players[0].pops + state.players[1].pops)
    },

    onPose(frame, now) {
      state.setPeople(frame.players, cameraAspect(), now)
    },

    forgetMoves: () => state.forgetMoves(),

    playsOn: !solo,

    update(deltaTime, now) {
      state.update(deltaTime, now)
      if (!state.finished) return null

      const blue = state.players[0].score
      const pink = state.players[1].score
      state.finish()
      if (solo) {
        renderer.celebrate(state, 0)
        playVictory(audio, 0)
        const pops = state.players[0].pops
        return {
          score: blue,
          detail: t('popped', { n: pops }),
          rating: SOLO_RATING_SCORES.filter((s) => blue >= s).length as 0 | 1 | 2 | 3,
          headline: { say: 'Time’s up!', text: t('result.timesUp') }
        }
      }

      const top = Math.max(blue, pink)
      const tie = blue === pink
      const winner = tie ? 2 : blue > pink ? 0 : 1
      renderer.celebrate(state, winner)
      playVictory(audio, winner)
      return {
        score: top,
        detail: t('result.bluePink', { blue, pink }),
        rating: RATING_SCORES.filter((s) => top >= s).length as 0 | 1 | 2 | 3,
        headline: winner === 2
          ? { say: 'It’s a tie!', text: t('result.tie') }
          : { say: `${NAMES[winner]} wins!`, text: t('result.wins', { name: playerName(winner) }) },
        headlineColor: winner === 2 ? undefined : COLORS[winner],
        cheer: {
          say: top > best() ? 'New high score!' : tie ? 'Super close! Play again?' : 'Great battle, both of you!',
          text: top > best() ? t('result.newHighScore') : tie ? t('close') : t('greatBattle')
        }
      }
    },

    render(now, debug) {
      state.trackHands(now)
      renderer.render(state, now, debug)
    }
  }
}

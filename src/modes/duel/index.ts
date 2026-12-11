import type { ModeContext, ModeDefinition, ModeInstance } from '../types'
import { balloonColor, COLORS, DuelRenderer, NAMES } from './DuelRenderer'
import { DuelState, type DuelEvents } from './DuelState'
import { playFreeze, playGold, playHurry, playPop, playSpiky, playTick, playVictory } from './sounds'

/** Stars on the game-over panel, by the winner's score. Real kids pop fewer than the simulator. */
const RATING_SCORES = [15, 35, 60]
/** Solo: one kid has the whole screen and gets more balloons than one side of the battle. */
const SOLO_RATING_SCORES = [20, 45, 75]

export const mode: ModeDefinition = {
  id: 'duel',
  title: 'Balloon Battle',
  description: 'Pop balloons in your color. Beat your friend!',
  art: 'balloon-duo',
  card: { color: '#7FD1FF', deep: '#E0609A', ink: '#2B2D5B' },
  players: 2,
  order: 50,
  findHint: 'Two players: stand side by side, Blue on the left, Pink on the right',
  create: (context) => createDuel(context, false)
}

/** One kid pops balloons on the whole screen for 60 s. Its menu entry is src/modes/duel-solo. */
export const soloMode: ModeDefinition = {
  id: 'duel-solo',
  title: 'Balloon Pop',
  description: 'Pop the blue balloons with your hands or head!',
  art: 'balloon-blue',
  card: { color: '#7FD1FF', deep: '#2569C9', ink: '#2B2D5B' },
  players: 1,
  order: 45,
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
      renderer.popup(balloon.x, balloon.y - balloon.r, points, gold ? '#FFD23F' : COLORS[player], gold)
      renderer.shakeScreen(gold ? 7 : 3, gold ? 220 : 110)
      if (gold) renderer.banner(player, 'Golden!', '#FFD23F', 900)
    },
    spiky(player, balloon) {
      playSpiky(audio)
      renderer.burst(balloon, '#6E4FA8', false)
      renderer.shakeScreen(9, 260)
      renderer.banner(player, 'Ouch! Spiky!', '#C9B5FF', 1100)
    },
    freeze(target, balloon) {
      playFreeze(audio)
      renderer.snowBurst(balloon)
      renderer.shakeScreen(6, 200)
      // The frozen side shows its own countdown, so the cheer goes to the kid who popped it
      renderer.banner((1 - target) as 0 | 1, `You froze ${NAMES[target]}!`, '#8FE3FF', 1400)
    },
    tick(secondsLeft) {
      playTick(audio, secondsLeft)
    },
    finalStretch() {
      playHurry(audio)
      renderer.banner(2, '10 seconds! Faster!', '#FF6B6B', 1600)
    }
  }

  const state = new DuelState(events, solo)

  return {
    resize(viewport) {
      renderer.resize(viewport)
      state.resize(viewport.width, viewport.height)
    },

    reset() {
      state.reset(context.level)
      renderer.clearEffects()
    },

    onPose(frame, now) {
      state.setPeople(frame.players, cameraAspect(), now)
    },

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
          detail: pops === 1 ? '1 balloon popped' : `${pops} balloons popped`,
          rating: SOLO_RATING_SCORES.filter((s) => blue >= s).length as 0 | 1 | 2 | 3,
          headline: 'Time’s up!'
        }
      }

      const top = Math.max(blue, pink)
      const tie = blue === pink
      const winner = tie ? 2 : blue > pink ? 0 : 1
      renderer.celebrate(state, winner)
      playVictory(audio, winner)
      return {
        score: top,
        detail: `Blue ${blue} – Pink ${pink}`,
        rating: RATING_SCORES.filter((s) => top >= s).length as 0 | 1 | 2 | 3,
        headline: winner === 2 ? 'It’s a tie!' : `${NAMES[winner]} wins!`,
        headlineColor: winner === 2 ? undefined : COLORS[winner],
        cheer: top > best() ? 'New high score!' : tie ? 'Super close! Play again?' : 'Great battle, both of you!'
      }
    },

    render(now, debug) {
      state.trackHands(now)
      renderer.render(state, now, debug)
    }
  }
}

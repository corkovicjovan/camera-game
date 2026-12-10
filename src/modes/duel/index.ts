import type { ModeDefinition } from '../types'
import { balloonColor, COLORS, DuelRenderer, NAMES } from './DuelRenderer'
import { DuelState, ROUND_MS, type DuelEvents } from './DuelState'
import { playFreeze, playGold, playHurry, playPop, playSpiky, playTick, playVictory } from './sounds'

/** Stars on the game-over panel, by the winner's score. Real kids pop fewer than the simulator. */
const RATING_SCORES = [15, 35, 60]

export const mode: ModeDefinition = {
  id: 'duel',
  title: 'Balloon Battle',
  description: 'Pop balloons in your color. Beat your friend!',
  art: 'balloon-duo',
  card: { color: '#7FD1FF', deep: '#E0609A', ink: '#2B2D5B' },
  players: 2,
  order: 50,
  findHint: 'Two players: stand side by side, Blue on the left, Pink on the right',

  create({ ctx, audio, body, cameraAspect, best }) {
    const renderer = new DuelRenderer(ctx, body, cameraAspect)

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

    const state = new DuelState(events)

    return {
      resize(viewport) {
        renderer.resize(viewport)
        state.resize(viewport.width, viewport.height)
      },

      reset() {
        state.reset()
        renderer.clearEffects()
      },

      onPose(frame, now) {
        state.setPeople(frame.players, cameraAspect(), now)
      },

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (state.clock < ROUND_MS) return null

        const blue = state.players[0].score
        const pink = state.players[1].score
        const top = Math.max(blue, pink)
        const tie = blue === pink
        const winner = tie ? 2 : blue > pink ? 0 : 1
        state.finish()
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
}

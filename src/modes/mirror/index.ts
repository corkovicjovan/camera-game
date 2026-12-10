import type { ModeDefinition } from '../types'
import { COLORS, MirrorRenderer } from './MirrorRenderer'
import { BOLD_POINTS, GREAT_POINTS, MirrorState, TURNS_EACH, type MirrorEvents } from './MirrorState'
import {
  playBeat, playBold, playCopyStart, playFreeze, playGood, playGreat, playMatched, playTry, playTurn
} from './sounds'

/** Stars on the game-over panel, by the winner's score out of the most possible. */
const BEST_POSSIBLE = TURNS_EACH * (GREAT_POINTS + BOLD_POINTS)
const RATING_SHARES = [0.3, 0.55, 0.8]

export const mode: ModeDefinition = {
  id: 'mirror',
  title: 'Copy Cat',
  description: 'Strike a pose. Your friend has to copy it!',
  art: 'mirror-cats',
  card: { color: '#C9B5FF', deep: '#7F5FD9', ink: '#2B2D5B' },
  players: 2,
  order: 52,
  findHint: 'Two players: stand side by side, Blue on the left, Pink on the right',

  create({ ctx, audio, body, cameraAspect }) {
    const renderer = new MirrorRenderer(ctx, body, cameraAspect)

    const events: MirrorEvents = {
      turnStart(leader) {
        playTurn(audio, leader)
      },
      beat(count) {
        playBeat(audio, count)
      },
      freeze(leader, bold) {
        playFreeze(audio)
        renderer.flash()
        renderer.shakeScreen(6, 220)
        if (bold) {
          playBold(audio, leader)
          renderer.popup(leader, `+${BOLD_POINTS}`, '#FFD23F', state.height * 0.6)
        }
      },
      copyStart(copier) {
        playCopyStart(audio, copier)
      },
      matched() {
        playMatched(audio)
      },
      result(copier, grade, points) {
        if (grade === 'great') {
          playGreat(audio)
          renderer.confetti(copier, 60)
          renderer.shakeScreen(5, 200)
        } else if (grade === 'good') {
          playGood(audio)
          renderer.confetti(copier, 20)
        } else {
          playTry(audio)
        }
        if (points > 0) renderer.popup(copier, `+${points}`, '#FFD23F', state.height * 0.5)
      }
    }

    const state = new MirrorState(events)
    /** activePlayers() answers, by whose turn it is. */
    const turn = [[0], [1]]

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

      // The leader poses while the copier may step away, then the copier copies the frozen pose
      activePlayers() {
        return turn[state.active]
      },

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (!state.finished) return null

        const blue = state.players[0].score
        const pink = state.players[1].score
        const top = Math.max(blue, pink)
        const tie = blue === pink
        return {
          score: top,
          detail: `Blue ${blue} – Pink ${pink}`,
          rating: RATING_SHARES.filter((s) => top >= s * BEST_POSSIBLE).length as 0 | 1 | 2 | 3,
          headline: tie ? 'It’s a tie!' : blue > pink ? 'Blue wins!' : 'Pink wins!',
          headlineColor: tie ? undefined : COLORS[blue > pink ? 0 : 1],
          cheer: tie ? 'Perfect copy cats!' : 'Great posing, both of you!',
          record: false
        }
      },

      render(now, debug) {
        state.trackJoints(now)
        renderer.render(state, now, debug)
      }
    }
  }
}

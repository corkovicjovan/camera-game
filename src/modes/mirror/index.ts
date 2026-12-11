import type { ModeContext, ModeDefinition, ModeInstance } from '../types'
import { COLORS, MirrorRenderer } from './MirrorRenderer'
import { BOLD_POINTS, GREAT_POINTS, MirrorState, type MirrorEvents } from './MirrorState'
import {
  playBeat, playBold, playCopyStart, playFreeze, playGood, playGreat, playMatched, playTry, playTurn
} from './sounds'

/**
 * Stars on the game-over panel, by the winner's score out of the most possible: a great copy
 * and a bold pose in each of the player's turns. Copy the Coach: a great copy of every pose.
 */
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
  create: (context) => createMirror(context, false)
}

/** The coach figure from Dance Party strikes poses, one kid copies them. Its menu entry is src/modes/mirror-solo. */
export const soloMode: ModeDefinition = {
  id: 'mirror-solo',
  title: 'Copy the Coach',
  description: 'Watch the coach strike a pose, then copy it!',
  art: 'mirror-camera',
  card: { color: '#C9B5FF', deep: '#5B47D6', ink: '#2B2D5B' },
  players: 1,
  order: 47,
  create: (context) => createMirror(context, true)
}

function createMirror(context: ModeContext, solo: boolean): ModeInstance {
  const { ctx, audio, body, cameraAspect } = context
  const renderer = new MirrorRenderer(ctx, body, cameraAspect, solo)
  /** Copy the Coach: great copies this round, for the game-over line. */
  let greats = 0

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
        greats++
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

  const state = new MirrorState(events, solo)
  /** activePlayers() answers, by whose turn it is. */
  const turn = [[0], [1]]

  return {
    resize(viewport) {
      renderer.resize(viewport)
      state.resize(viewport.width, viewport.height)
    },

    reset() {
      state.reset(context.level)
      renderer.clearEffects()
      greats = 0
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
      if (solo) {
        const bestPossible = state.turns * GREAT_POINTS
        return {
          score: blue,
          detail: greats === 1 ? '1 great copy' : `${greats} great copies`,
          rating: RATING_SHARES.filter((s) => blue >= s * bestPossible).length as 0 | 1 | 2 | 3,
          headline: 'Well done!'
        }
      }

      // The best is the winner's score: each kid scores by copying, and leads with a bold pose
      const pink = state.players[1].score
      const top = Math.max(blue, pink)
      const tie = blue === pink
      const bestPossible = state.tuning.turnsEach * (GREAT_POINTS + BOLD_POINTS)
      return {
        score: top,
        detail: `Blue ${blue} – Pink ${pink}`,
        rating: RATING_SHARES.filter((s) => top >= s * bestPossible).length as 0 | 1 | 2 | 3,
        headline: tie ? 'It’s a tie!' : blue > pink ? 'Blue wins!' : 'Pink wins!',
        headlineColor: tie ? undefined : COLORS[blue > pink ? 0 : 1],
        cheer: tie ? 'Perfect copy cats!' : 'Great posing, both of you!'
      }
    },

    render(now, debug) {
      state.trackJoints(now)
      renderer.render(state, now, debug)
    }
  }
}

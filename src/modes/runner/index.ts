import type { ModeDefinition } from '../types'
import { PoseInput } from './PoseInput'
import { RunnerRenderer } from './RunnerRenderer'
import { RunnerWorld } from './RunnerState'
import { RunnerSounds } from './sounds'

const COIN_COLORS = ['#FFD700', '#FFA500', '#FFF3A0']
const POOF_COLORS = ['#FFFFFF', '#FFD23F', '#FF9EBB', '#8FD3FE']
const SHIELD_COLORS = ['#4A9BFF', '#BFE0FF', '#FFFFFF']
const AWAY_MS = 1000
const PACE_EASE_MS = 300
const CLEAR_AHEAD = 25     // m of track cleared while the player is away

export const mode: ModeDefinition = {
  id: 'runner',
  title: 'Rainbow Runner',
  description: 'Change lanes, jump and squat to dodge.',
  art: 'coin',
  card: { color: '#FF5D8F', deep: '#C93367' },
  players: 1,
  order: 20,
  findHint: 'Step back so the camera sees all of you',

  create(context) {
    const { ctx, audio, body, best, cameraAspect } = context
    const renderer = new RunnerRenderer(ctx, body, cameraAspect)
    const world = new RunnerWorld()
    const input = new PoseInput()
    const sounds = new RunnerSounds(audio)
    let lastRender = performance.now()
    // When the camera loses the player, the run eases to a stop and waits for them
    let lastPose = performance.now()
    // With ?sim, test scripts can set up a scene, e.g. runner.powers.magnet = 10 or runnerInput.baseHipY
    if (window.sim) Object.assign(window, { runner: world, runnerInput: input })

    return {
      resize(viewport) {
        renderer.resize(viewport)
      },

      reset() {
        world.reset(context.level)
        input.reset()
        lastPose = performance.now()
      },

      onPose({ players: [person], timestamp }) {
        if (!person) return
        input.update(person, timestamp)
        lastPose = performance.now()
      },

      update(deltaTime, now) {
        const away = !world.ending && performance.now() - lastPose > AWAY_MS
        world.pace += ((away ? 0 : 1) - world.pace) * Math.min(1, deltaTime / PACE_EASE_MS)
        if (world.pace > 0 && world.pace < 0.01) {
          // Fully stopped: clear the track just ahead so the player can settle in again
          world.pace = 0
          world.clearAhead(CLEAR_AHEAD)
        }
        const events = world.update(deltaTime * world.pace, input)

        if (events.coins > 0) sounds.coin(now)
        if (events.sparkles.length > 0) renderer.burst(events.sparkles, COIN_COLORS, 8, 7)
        if (events.jumped) sounds.jump()
        if (events.rolled) sounds.roll()
        if (events.landed) sounds.land()
        if (events.laneChanged) sounds.lane()
        if (events.bumped) {
          sounds.bump()
          renderer.triggerShake(5, 150)
        }
        if (events.shieldSaved) {
          sounds.shield()
          renderer.burst(events.poofs, SHIELD_COLORS, 16, 12)
          renderer.triggerShake(8, 200)
        } else if (events.crashed) {
          sounds.crash()
          sounds.bark()
          renderer.burst(events.poofs, POOF_COLORS, 18, 12)
          renderer.triggerShake(14, 320)
          navigator.vibrate?.(200)
        }
        if (events.powerUp) sounds.powerUp()
        if (events.powerEnded) sounds.powerEnd()

        if (!world.finished) return null
        const score = Math.floor(world.score)
        const k = world.tuning.ratingScale
        return {
          score,
          detail: `${Math.floor(world.distance)} m · ${world.coins} coins`,
          rating: score >= 8000 * k ? 3 : score >= 3000 * k ? 2 : score >= 800 * k ? 1 : 0,
          headline: world.madeIt ? 'Finish!' : 'The puppy caught you!'
        }
      },

      render(now, debug) {
        if (!world.running) world.idle(now - lastRender, input)
        lastRender = now
        renderer.render(world, input, now, best(), debug)
      },

      quitScore() {
        return Math.floor(world.score)
      }
    }
  }
}

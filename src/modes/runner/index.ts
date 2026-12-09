import type { ModeDefinition } from '../types'
import { PoseInput } from './PoseInput'
import { RunnerRenderer } from './RunnerRenderer'
import { RunnerWorld } from './RunnerState'
import { RunnerSounds } from './sounds'

const COIN_COLORS = ['#FFD700', '#FFA500', '#FFF3A0']
const POOF_COLORS = ['#FFFFFF', '#FFD23F', '#FF9EBB', '#8FD3FE']
const SHIELD_COLORS = ['#4A9BFF', '#BFE0FF', '#FFFFFF']

export const mode: ModeDefinition = {
  id: 'runner',
  title: 'Rainbow Runner',
  description: 'Step left and right to change lanes. Jump over hurdles and squat under bars.',
  art: 'coin',
  card: { color: '#FF5D8F', deep: '#C93367' },
  players: 1,
  order: 20,
  findHint: 'Step back so the camera sees all of you',

  create({ ctx, audio, body, best, cameraAspect }) {
    const renderer = new RunnerRenderer(ctx, body, cameraAspect)
    const world = new RunnerWorld()
    const input = new PoseInput()
    const sounds = new RunnerSounds(audio)
    let lastRender = performance.now()
    // With ?sim, test scripts can set up a scene, e.g. runner.powers.magnet = 10
    if (window.sim) Object.assign(window, { runner: world })

    return {
      resize(viewport) {
        renderer.resize(viewport)
      },

      reset() {
        world.reset()
        input.reset()
      },

      onPose({ people: [person] }) {
        input.update(person)
      },

      update(deltaTime, now) {
        const events = world.update(deltaTime, input)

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
        return {
          score,
          detail: `${Math.floor(world.distance)} m · ${world.coins} coins`,
          rating: score >= 8000 ? 3 : score >= 3000 ? 2 : score >= 800 ? 1 : 0,
          headline: world.endReason === 'caught' ? 'The puppy caught you!' : 'Out of hearts!'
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

import { LM, type TrackedPerson } from '../../pose/PoseDetector'
import type { ModeDefinition } from '../types'
import { COLORS, RaceRenderer } from './RaceRenderer'
import { PHOTO_FINISH_S, RaceState, TRACK_M, type RaceEvents } from './RaceState'
import { playClear, playFinish, playJump, playPhoto, playStep, playTrip } from './sounds'

/**
 * Test hook, only with `?sim` in the address. The stick figures cannot lift their knees, so
 * this lifts them: `raceSim.run = [3, 2.5]` makes Blue and Pink step 3 and 2.5 times a second
 * (0 stops). The knee points move up in the pose frames, so the real knee-lift code counts the
 * steps. `raceSim.jumpChance = [1, 0.7]` makes each stick figure jump (a real sim jump) before a
 * hurdle with that chance. With `?sim=auto` both run and jump by themselves.
 * Arm pumping needs no hook: set `sim.people[i].leftArm` and `rightArm` from the console.
 */
interface RaceSim {
  run: [number, number]
  jumpChance: [number, number]
}

declare global {
  interface Window {
    raceSim?: RaceSim
  }
}

const SIM = new URLSearchParams(location.search).get('sim')

/** Stars on the game-over panel, by the winner's time in seconds. */
const RATING_TIMES = [60, 45, 36]

function seconds(t: number): string {
  return `${t.toFixed(1)} s`
}

/** Lifts the stick figures' knees in turn, `steps` times a second. */
function liftKnees(person: TrackedPerson, steps: number, now: number): void {
  if (steps <= 0) return
  const lm = person.landmarks
  const phase = Math.sin((now / 1000) * Math.PI * steps)
  for (let leg = 0; leg < 2; leg++) {
    const lift = Math.max(0, leg === 0 ? phase : -phase)
    const hip = lm[leg === 0 ? LM.leftHip : LM.rightHip]
    const knee = lm[leg === 0 ? LM.leftKnee : LM.rightKnee]
    const ankle = lm[leg === 0 ? LM.leftAnkle : LM.rightAnkle]
    const thigh = knee.y - hip.y
    knee.y = hip.y + thigh * (1 - 0.95 * lift)
    ankle.y -= thigh * 0.95 * lift
  }
}

export const mode: ModeDefinition = {
  id: 'race',
  title: 'Sprint Race',
  description: 'Run on the spot. Jump over the hurdles!',
  art: 'race-card',
  card: { color: '#FFD23F', deep: '#E8693F', ink: '#2B2D5B' },
  players: 2,
  order: 53,
  findHint: 'Two players: stand side by side, Blue on the left, Pink on the right',

  create({ ctx, audio, body, cameraAspect }) {
    const renderer = new RaceRenderer(ctx, body, cameraAspect)
    if (SIM !== null) {
      const auto = SIM === 'auto'
      window.raceSim = { run: auto ? [3.2, 3] : [0, 0], jumpChance: auto ? [1, 0.75] : [0, 0] }
    }
    /** Hurdle each sim figure last decided about, so it rolls the dice once per hurdle. */
    const simHurdle = [-1, -1]

    const events: RaceEvents = {
      step(player, leg) {
        const r = state.runners[player]
        playStep(audio, player, r.speed)
        if (leg || r.speed > 0.5) renderer.dust(player, r.speed)
      },
      jump(player) {
        playJump(audio, player)
      },
      clear(player) {
        playClear(audio, player)
        renderer.hurdleSparkle(player)
      },
      trip(player) {
        playTrip(audio)
        renderer.shakeScreen(5, 200)
        renderer.banner(player, 'Oops!', 'white', 800)
      },
      finish(player, place) {
        playFinish(audio, place)
        renderer.cheer(place === 1 ? 3500 : 2000)
        renderer.confetti(place === 1 ? -1 : player, place === 1 ? 120 : 50)
        renderer.shakeScreen(6, 260)
        if (place === 1) renderer.banner(2, `${player === 0 ? 'Blue' : 'Pink'} wins!`, COLORS[player], 2200)
      },
      photo() {
        playPhoto(audio)
        renderer.flash()
      }
    }

    const state = new RaceState(events)
    let lastRender = performance.now()

    /** The sim figures jump a little before each hurdle, if they "decide" to. */
    function simJumps(): void {
      const sim = window.sim
      const hook = window.raceSim
      if (!sim || !hook) return
      for (let i = 0; i < 2; i++) {
        const r = state.runners[i]
        const h = r.nextHurdle
        const ahead = state.hurdles[h] - r.distance
        if (h === simHurdle[i] || !(ahead < 0.45 + r.speed * 0.35)) continue
        simHurdle[i] = h
        if (Math.random() < hook.jumpChance[i]) sim.jump(i)
      }
    }

    return {
      resize(viewport) {
        renderer.resize(viewport)
      },

      reset() {
        state.reset()
        renderer.clearEffects()
        simHurdle[0] = simHurdle[1] = -1
      },

      onPose({ players, timestamp }) {
        const hook = window.raceSim
        if (hook && state.started) {
          for (let i = 0; i < 2; i++) {
            const person = players[i]
            if (person) liftKnees(person, hook.run[i], timestamp)
          }
        }
        state.setPeople(players, timestamp)
      },

      update(deltaTime, now) {
        state.update(deltaTime, now)
        if (window.raceSim) simJumps()
        if (!state.isDone(now)) return null

        const [blue, pink] = state.runners
        const times = [blue.finishTime, pink.finishTime]
        const both = !Number.isNaN(times[0]) && !Number.isNaN(times[1])
        // A finished racer beats one still on the track; else the shorter time, or the longer way
        let winner: number
        if (both) winner = Math.abs(times[0] - times[1]) < 0.05 ? -1 : times[0] < times[1] ? 0 : 1
        else if (!Number.isNaN(times[0])) winner = 0
        else if (!Number.isNaN(times[1])) winner = 1
        else winner = Math.abs(blue.distance - pink.distance) < 0.5 ? -1 : blue.distance > pink.distance ? 0 : 1
        const show = (r: typeof blue) =>
          Number.isNaN(r.finishTime) ? `${Math.min(TRACK_M, Math.floor(r.distance))} m` : seconds(r.finishTime)
        const best = winner < 0 ? Math.min(times[0], times[1]) : times[winner]
        const close = both && Math.abs(times[0] - times[1]) < PHOTO_FINISH_S
        return {
          score: Number.isNaN(best) ? 0 : Math.round(best),
          detail: `Blue ${show(blue)} – Pink ${show(pink)}`,
          rating: (Number.isNaN(best) ? 0 : Math.max(1, RATING_TIMES.filter((t) => best <= t).length)) as 0 | 1 | 2 | 3,
          headline: winner < 0 ? 'It’s a tie!' : winner === 0 ? 'Blue wins!' : 'Pink wins!',
          headlineColor: winner < 0 ? undefined : COLORS[winner],
          cheer: close ? 'What a photo finish!' : 'Great race, both of you!',
          record: false
        }
      },

      render(now, debug) {
        state.track(Math.min(now - lastRender, 50))
        lastRender = now
        renderer.render(state, now, debug)
      }
    }
  }
}

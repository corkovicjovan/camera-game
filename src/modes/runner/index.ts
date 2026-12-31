import { playClock } from '../../game/playClock'
import type { ModeDefinition } from '../types'
import { missionText, Missions } from './missions'
import { PoseInput } from './PoseInput'
import { RunnerMenu } from './RunnerMenu'
import { RunnerRenderer } from './RunnerRenderer'
import { RunnerWorld } from './RunnerState'
import { RunnerSave } from './save'
import { RunnerSounds } from './sounds'
import { themeAt, THEMES } from './themes'
import { t } from './text'
import { simProgress } from '../progress'

const COIN_COLORS = ['#FFD700', '#FFA500', '#FFF3A0']
const POOF_COLORS = ['#FFFFFF', '#FFD23F', '#FF9EBB', '#8FD3FE']
const SHIELD_COLORS = ['#4A9BFF', '#BFE0FF', '#FFFFFF']
const AWAY_MS = 1000
const PACE_EASE_MS = 300
const CLEAR_AHEAD = 25     // m of track cleared while the player is away
/**
 * Arms only turns on by itself when the camera has not seen an ankle for this long (a small
 * room, a phone close up), and off again when it has seen one this long without a break.
 */
const FEET_HIDDEN_MS = 3000
const FEET_SEEN_MS = 4000

const MISSION_DONE = 'Mission done!'
const ALL_MISSIONS_DONE = 'All three missions done!'
const ARMS_ON = 'Arms mode! Lean to change lanes. Hands up to jump. Hands down to duck.'
const ARMS_OFF = 'Full body mode! Step, jump and squat.'

export const mode: ModeDefinition = {
  create(context) {
    const { ctx, audio, voice, body, best, cameraAspect } = context
    const save = new RunnerSave()
    const missions = new Missions(save)
    const renderer = new RunnerRenderer(ctx, body, cameraAspect, save, missions)
    const world = new RunnerWorld()
    const input = new PoseInput(cameraAspect)
    const sounds = new RunnerSounds(audio)
    let lastRender = playClock.now()
    // When the camera loses the player, the run eases to a stop and waits for them
    let lastPose = playClock.now()
    /** Arms only turned on by itself; a tap on the switch turns the automatic switch off for this visit. */
    let autoArms = false
    let autoBlocked = false
    /**
     * "I play sitting down": arms only for the whole round, without the automatic switch. A
     * seated kid cannot step, jump or squat, and the camera sees no moving feet.
     */
    let seated = false
    /** The coins of this run are in the shop bank. */
    let banked = false
    let land = 0
    /** Jumps, rolls and lane changes this run, for the simulator check. */
    let moves = 0
    // With ?sim, test scripts can set up a scene, e.g. runner.powers.magnet = 10 or runnerInput.baseHipY
    if (window.sim) Object.assign(window, { runner: world, runnerInput: input, runnerSave: save })

    /** Uses the arms-only choice of the menu or the automatic switch, and says when it changes. */
    const applyArms = (now: number): void => {
      const on = seated || save.data.armsOnly || autoArms
      menu.refresh(on)
      if (on === input.armsOnly) return
      input.armsOnly = on
      void voice.say(on ? ARMS_ON : ARMS_OFF)
      renderer.banner(t(on ? 'banner.arms' : 'banner.body'), t(on ? 'banner.armsHow' : 'banner.bodyHow'), '#5EC8F2', now)
    }
    const menu = new RunnerMenu(ctx.canvas.parentElement!, save, voice, audio, () => {
      // Seated: the switch is locked on (RunnerMenu disables it)
      if (seated) return
      if (input.armsOnly) {
        save.data.armsOnly = false
        autoArms = false
        autoBlocked = true
      } else {
        save.data.armsOnly = true
      }
      save.write()
      applyArms(playClock.now())
    })

    /** Puts the coins of the run in the shop bank, once. */
    const bankCoins = (): void => {
      if (banked) return
      banked = true
      save.data.bank += world.coins
      save.write()
    }

    return {
      resize(viewport) {
        renderer.resize(viewport)
      },

      reset() {
        world.reset(context.level)
        input.reset()
        seated = context.seated
        renderer.seated = seated
        menu.armsLocked = seated
        input.armsOnly = seated || save.data.armsOnly || autoArms
        menu.refresh(input.armsOnly)
        // Seated: show the arms moves during the countdown, as the switch to arms only does
        if (seated) renderer.banner(t('banner.arms'), t('banner.armsHow'), '#5EC8F2', playClock.now())
        missions.start(context.level, world.tuning)
        banked = false
        land = 0
        moves = 0
        simProgress('jumps, rolls and lane changes', 1, () => moves)
        lastPose = playClock.now()
        renderer.preload()
      },

      onPose({ players: [person], timestamp }, now) {
        if (!person) return
        input.update(person, timestamp)
        lastPose = playClock.now()
        // The camera does not see the feet (a small room, a phone): arms only, by itself
        if (seated || save.data.armsOnly || autoBlocked) return
        if (!autoArms && input.feetHiddenMs > FEET_HIDDEN_MS) {
          autoArms = true
          applyArms(now)
        } else if (autoArms && input.feetSeenMs > FEET_SEEN_MS) {
          autoArms = false
          applyArms(now)
        }
      },

      forgetMoves: () => input.reset(),

      waits: true,

      update(deltaTime, now) {
        const away = !world.ending && playClock.now() - lastPose > AWAY_MS
        world.pace += ((away ? 0 : 1) - world.pace) * Math.min(1, deltaTime / PACE_EASE_MS)
        if (world.pace > 0 && world.pace < 0.01) {
          // Fully stopped: clear the track just ahead so the player can settle in again
          world.pace = 0
          world.clearAhead(CLEAR_AHEAD)
        }
        const events = world.update(deltaTime * world.pace, input)

        if (events.jumped || events.rolled || events.laneChanged) moves++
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
        }
        if (events.powerUp) sounds.powerUp()
        if (events.powerEnded) sounds.powerEnd()

        if (!world.ending) {
          const done = missions.update(world, context.level, now)
          if (done) {
            const all = missions.allDone
            sounds.mission()
            void voice.say(all ? ALL_MISSIONS_DONE : MISSION_DONE)
            renderer.banner(t(all ? 'banner.allMissionsDone' : 'banner.missionDone'),
              `${missionText(done.saved, seated)} · ${t('banner.reward', { n: done.saved.reward })}`, '#3DBE7A', now)
          }
          // A new land every 1000 m
          const next = themeAt(world.distance)
          if (next !== land) {
            land = next
            void voice.say(THEMES[land].arrive)
            if (!done) renderer.banner(t(THEMES[land].sign), '', '#FFD23F', now)
          }
        }

        if (!world.finished) return null
        bankCoins()
        const score = Math.floor(world.score)
        const k = world.tuning.ratingScale
        const missionsDone = missions.doneThisRun
        return {
          score,
          detail: `${Math.floor(world.distance)} m · ${t('coins', { n: world.coins })}` +
            (missionsDone > 0 ? ` · ${t('missionCount', { n: missionsDone })}` : ''),
          rating: score >= 8000 * k ? 3 : score >= 3000 * k ? 2 : score >= 800 * k ? 1 : 0,
          headline: {
            say: world.madeIt ? 'Finish!' : 'The puppy caught you!',
            text: world.madeIt ? t('result.finish') : t('caught')
          }
        }
      },

      render(now, debug) {
        if (!world.running) world.idle(now - lastRender, input)
        lastRender = now
        renderer.render(world, input, now, best(), debug)
        // The shop and the arms-only switch, between runs only
        menu.frame(!world.running || world.finished, input.armsOnly)
      },

      quitScore() {
        bankCoins()
        return Math.floor(world.score)
      }
    }
  }
}

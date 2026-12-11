import { FRAME_MS } from '../../game/types'
import type { ModeDefinition } from '../types'
import { ForestScene } from './forest'
import { PlayroomRenderer } from './PlayroomRenderer'
import { MAX_PEOPLE, PlayroomState } from './PlayroomState'
import type { Scene, SceneEvents } from './scene'
import { SnowScene } from './snow'
import { playKick, playLand, playPop, playScene, playShake } from './sounds'
import { SpaceScene } from './space'

/** A shake sound no sooner than this after the last one, ms. */
const SHAKE_SOUND_MS = 400
/** The voice cheers only a big shake-off, of this many bits or more. */
const SHAKE_CHEER_COUNT = 8
/** The voice cheers a shake-off no sooner than this, ms. */
const SHAKE_CHEER_MS = 15000
const SHAKE_CHEER = 'Whoosh! Shake, shake, shake!'
const LAND_CHEER = 'A butterfly! Hold still!'
/** The butterfly line no sooner than this, ms. */
const LAND_CHEER_MS = 20000
/** What the voice says when each scene starts, in the order of the scenes. */
const INTROS = [
  'Let it snow! Stand still and catch the snow. Then shake it off!',
  'Hold out your hand and stay still. A butterfly may land on it!',
  'Pop the space bubbles! Every bubble sings a note.'
] as const

declare global {
  interface Window {
    /** The running Magic Playroom, in the simulator (`?sim`), for test scripts. */
    playroom?: PlayroomState
  }
}

export const mode: ModeDefinition = {
  id: 'playroom',
  title: 'Magic Playroom',
  description: 'Snow, leaves and bubbles play with you. Move, wiggle and shake!',
  art: 'snowflake',
  card: { color: '#7FD3FF', deep: '#4F7FD9', ink: '#2B2D5B' },
  players: 1,
  maxPeople: MAX_PEOPLE,
  order: 13,
  findHint: 'Step back so the camera sees you. Friends can play too!',

  create({ ctx, audio, voice, body, cameraAspect }) {
    let lastShake = 0
    const events: SceneEvents = {
      shake(count) {
        const now = performance.now()
        if (now - lastShake < SHAKE_SOUND_MS) return
        lastShake = now
        playShake(audio)
        if (count >= SHAKE_CHEER_COUNT) void voice.say(SHAKE_CHEER, { repeatAfter: SHAKE_CHEER_MS })
      },
      pop(note) {
        playPop(audio, note)
      },
      land() {
        playLand(audio)
        void voice.say(LAND_CHEER, { repeatAfter: LAND_CHEER_MS })
      },
      kick() {
        playKick(audio)
      }
    }
    const scenes: Scene[] = [new SnowScene(events), new ForestScene(events), new SpaceScene(events)]
    const state = new PlayroomState()
    const renderer = new PlayroomRenderer(ctx, body, cameraAspect, scenes)
    let introduced = false
    if (window.sim) window.playroom = state

    return {
      resize(view) {
        state.resize(view.width, view.height)
        renderer.resize(view)
        scenes[state.scene].reset(state.world)
      },

      reset() {
        state.reset()
        scenes[0].reset(state.world)
        introduced = false
      },

      onPose(frame, now) {
        state.setPlayers(frame.players, body, cameraAspect(), now)
      },

      update(deltaTime, now) {
        if (!introduced) {
          introduced = true
          void voice.say(INTROS[state.scene])
        }
        if (state.update(deltaTime, now, scenes.length)) {
          scenes[state.scene].reset(state.world)
          playScene(audio)
          void voice.say(INTROS[state.scene], { interrupt: true })
        }
        scenes[state.scene].update(state.world, deltaTime / FRAME_MS, now)
        // Free play: no score, no fail, no end. Back goes to the menu.
        return null
      },

      render(now) {
        state.trackPoints(now)
        renderer.render(state, now)
      }
    }
  }
}

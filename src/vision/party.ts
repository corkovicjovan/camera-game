import { settings } from '../game/settings.ts'

/*
 * Party mode: 5 or 6 kids on a laptop or a TV computer. A Settings switch, off by default, shown
 * only on a device that looks able: a laptop or a desktop with WebGL2, not a phone or a tablet.
 * When it is on, Simon Says, Freeze Dance and Magic Playroom let up to PARTY_PEOPLE kids play
 * (their `maxPeople`), and the camera runs MoveNet MultiPose (pose/MoveNet) instead of the
 * MediaPipe pose model: MediaPipe costs more time with each person, MoveNet finds 6 people in
 * one run. The other games keep MediaPipe.
 *
 * No DOM at import time, so `node --test` can test it (scripts/party.test.mjs).
 */

/** Kids in a Party mode game. */
export const PARTY_PEOPLE = 6
/** The most people a game asks the MediaPipe pose model for; a game that asks for more gets MoveNet. */
export const MEDIAPIPE_MAX_PEOPLE = 4

/** What the browser tells about the device, for `partyFits`. */
export interface PartyDevice {
  /** The main pointer is a finger (`pointer: coarse`): a phone or a tablet. */
  coarsePointer: boolean
  /** The browser gives a WebGL2 context: TF.js runs MoveNet with it. */
  webgl2: boolean
}

/**
 * True on a laptop or a desktop (also a computer on a TV) with WebGL2: a mouse, a touchpad or a
 * remote is the main pointer. False on phones and tablets, whose main pointer is a finger.
 */
export function partyFits({ coarsePointer, webgl2 }: PartyDevice): boolean {
  return !coarsePointer && webgl2
}

/** Party mode applies: the switch is on and the device fits. */
export function partyOn(switchOn: boolean, device: () => PartyDevice): boolean {
  return switchOn && partyFits(device())
}

/** True when the game asks for more people than MediaPipe looks for: MoveNet runs. */
export function usesMoveNet(people: number): boolean {
  return people > MEDIAPIPE_MAX_PEOPLE
}

let device: PartyDevice | null = null

/** This browser, read once. */
export function browserDevice(): PartyDevice {
  device ??= {
    coarsePointer: matchMedia('(pointer: coarse)').matches,
    webgl2: hasWebGL2()
  }
  return device
}

/** A WebGL2 context of a small canvas, let go at once. */
function hasWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return gl !== null
  } catch {
    return false
  }
}

/** The Settings switch shows on this device. */
export function partyAvailable(): boolean {
  return partyFits(browserDevice())
}

/** Party mode applies now. Reads the device only when the switch is on. */
export function partyActive(): boolean {
  return partyOn(settings.get().party, browserDevice)
}

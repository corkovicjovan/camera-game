import type { ObjectLabel } from '../../pose/objects'
import type { SpriteName } from '../../renderer/sprites'
import type { en } from './text'

/** One thing that the voice can ask for: an object label of the model, with its words. */
export interface Thing {
  label: ObjectLabel
  /** The voice asks for it. */
  ask: string
  /** The voice, at half time: look in the room, never "go to the kitchen". */
  remind: string
  /** The voice, when a kid holds this thing up but another one is asked. */
  that: string
  /** The screen line that asks for it (text.ts). */
  text: keyof typeof en
  /** The sticker of the thing: a sprite, or an emoji. */
  sprite?: SpriteName
  icon: string
}

/**
 * The things of the game, all from OBJECT_LABELS (pose/objects): everyday things that are in
 * most homes and that a kid of 3 can carry safely. The voice asks only for things in reach
 * ("look around the room").
 */
export const THINGS: readonly Thing[] = [
  { label: 'cup', ask: 'Find a cup!', remind: 'Look around the room for a cup!', that: 'That is a cup!', text: 'cup', icon: '🥤' },
  { label: 'book', ask: 'Find a book!', remind: 'Look around the room for a book!', that: 'That is a book!', text: 'book', icon: '📖' },
  {
    label: 'teddy bear', // i18n-ignore: a label of the model
    ask: 'Find a teddy bear!', remind: 'Look around the room for a teddy bear!', that: 'That is a teddy bear!', text: 'teddy', icon: '🧸'
  },
  {
    label: 'banana', ask: 'Find a banana!', remind: 'Look around the room for a banana!', that: 'That is a banana!', text: 'banana',
    sprite: 'slice-banana', icon: '🍌'
  },
  {
    label: 'apple', ask: 'Find an apple!', remind: 'Look around the room for an apple!', that: 'That is an apple!', text: 'apple',
    sprite: 'slice-apple', icon: '🍎'
  },
  {
    label: 'orange', ask: 'Find an orange!', remind: 'Look around the room for an orange!', that: 'That is an orange!', text: 'orange',
    sprite: 'slice-orange', icon: '🍊'
  },
  {
    label: 'sports ball', // i18n-ignore: a label of the model
    ask: 'Find a ball!', remind: 'Look around the room for a ball!', that: 'That is a ball!', text: 'ball', icon: '⚽'
  }
]

/** The thing of a label. */
export function thingOf(label: ObjectLabel): Thing {
  return THINGS.find((thing) => thing.label === label) ?? THINGS[0]
}

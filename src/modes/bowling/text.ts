import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Bowling Party and Solo Bowling; see src/i18n/index.ts. */
export const en = {
  strike: 'STRIKE!',
  spare: 'SPARE!',
  gutter: 'Gutter!',
  soClose: 'So close!',
  pins: { one: '{n} pin!', other: '{n} pins!' },
  'turn.you': 'Your turn',
  'turn.name': "{name}'s turn",
  you: 'You',
  'frame.last': 'Last frame!',
  frame: 'Frame {n}',
  again: 'Again!',
  skipTurn: 'Skip turn',
  'release.auto': 'Here it goes!',
  speed: '{n} km/h',
  strikes: { one: '{n} strike', other: '{n} strikes' },
  'cheer.close': 'Super close! Play again?',
  'cheer.both': 'Great bowling, both of you!'
} satisfies Table

export const sr: Translation<typeof en> = {
  strike: 'STRAJK!',
  spare: 'SPER!',
  gutter: 'Kanal!',
  soClose: 'Skoro!',
  pins: { one: '{n} čunj!', few: '{n} čunja!', other: '{n} čunjeva!' },
  'turn.you': 'Ti si na redu',
  'turn.name': 'Na redu: {name}',
  you: 'Ti',
  'frame.last': 'Poslednja runda!',
  frame: 'Runda {n}',
  again: 'Još jednom!',
  skipTurn: 'Preskoči potez',
  'release.auto': 'Ide!',
  speed: '{n} km/h',
  strikes: { one: '{n} strajk', few: '{n} strajka', other: '{n} strajkova' },
  'cheer.close': 'Tesno! Još jednom?',
  'cheer.both': 'Bravo, oboje!'
}

export const t = gameText(en, sr)

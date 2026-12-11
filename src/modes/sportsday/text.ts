import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Sports Day; see src/i18n/index.ts. */
export const en = {
  'event.longjump': 'Long jump',
  'event.javelin': 'Javelin',
  'cue.longjump': 'Jump!',
  'cue.javelin': 'Throw!',
  medals: 'Medals!',
  try: 'Try {n} of {total}',
  best: 'Best {d} m',
  meters: '{d} m',
  runHint: 'Run on the spot!',
  newBest: 'New best!',
  goodTry: 'Good try!',
  detail: '{name} {d} m',
  headline: 'Sports Day!',
  champion: 'What a champion!'
} satisfies Table

export const sr: Translation<typeof en> = {
  'event.longjump': 'Skok u dalj',
  'event.javelin': 'Koplje',
  'cue.longjump': 'Skoči!',
  'cue.javelin': 'Baci!',
  medals: 'Medalje!',
  try: 'Pokušaj {n} od {total}',
  best: 'Rekord {d} m',
  meters: '{d} m',
  runHint: 'Trči u mestu!',
  newBest: 'Novi rekord!',
  goodTry: 'Dobar pokušaj!',
  detail: '{name} {d} m',
  headline: 'Sportski dan!',
  champion: 'Svaka čast!'
}

export const t = gameText(en, sr)

/** The name of an event, e.g. "Long jump". */
export function eventName(id: 'longjump' | 'javelin'): string {
  return t(`event.${id}`)
}

/** The word to jump or throw, in capitals. */
export function cue(id: 'longjump' | 'javelin'): string {
  return t(`cue.${id}`).toUpperCase()
}

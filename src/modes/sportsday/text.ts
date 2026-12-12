import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Sports Day; see src/i18n/index.ts. */
export const en = {
  'event.longjump': 'Long jump',
  'event.javelin': 'Javelin',
  'cue.longjump': 'Jump!',
  'cue.javelin': 'Throw!',
  // Seated play: both hands up is the jump, and the arms do the running
  'cue.longjumpSeated': 'Hands up!',
  runHintSeated: 'Pump your arms to run!',
  medals: 'Medals!',
  try: 'Try {n} of {total}',
  best: 'Best {d} m',
  meters: '{d} m',
  runHint: 'Run on the spot!',
  newBest: 'New best!',
  goodTry: 'Good try!',
  // A no-break space: the "m" never goes alone to the next line on a narrow panel
  detail: '{name} {d}\u00A0m',
  headline: 'Sports Day!',
  champion: 'What a champion!'
} satisfies Table

export const sr: Translation<typeof en> = {
  'event.longjump': 'Skok u dalj',
  'event.javelin': 'Koplje',
  'cue.longjump': 'Skoči!',
  'cue.javelin': 'Baci!',
  'cue.longjumpSeated': 'Ruke gore!',
  runHintSeated: 'Mahni rukama da trčiš!',
  medals: 'Medalje!',
  try: 'Pokušaj {n} od {total}',
  best: 'Rekord {d} m',
  meters: '{d} m',
  runHint: 'Trči u mestu!',
  newBest: 'Novi rekord!',
  goodTry: 'Dobar pokušaj!',
  // A no-break space: the "m" never goes alone to the next line on a narrow panel
  detail: '{name} {d}\u00A0m',
  headline: 'Sportski dan!',
  champion: 'Svaka čast!'
}

export const t = gameText(en, sr)

/** The name of an event, e.g. "Long jump". */
export function eventName(id: 'longjump' | 'javelin'): string {
  return t(`event.${id}`)
}

/** The word to jump or throw, in capitals. Seated: "Hands up!" for the long jump. */
export function cue(id: 'longjump' | 'javelin', seated = false): string {
  return t(seated && id === 'longjump' ? 'cue.longjumpSeated' : `cue.${id}`).toUpperCase()
}

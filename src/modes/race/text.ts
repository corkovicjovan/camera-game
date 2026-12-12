import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Sprint Race and Race the Clock; see src/i18n/index.ts. */
export const en = {
  'hint.run': 'Run on the spot!',
  'hint.knees': 'Lift your knees!',
  'hint.ready': 'Get ready to run!',
  jump: 'Jump!',
  // Seated play: the arms do the running and the jumping
  'hint.runSeated': 'Pump your arms to run!',
  'hint.pump': 'Pump your arms!',
  handsUp: 'Hands up!',
  ghost: 'Best',
  done: 'Done!',
  first: '1st',
  second: '2nd',
  seconds: '{t} s',
  meters: '{d} m',
  left: 'Left',
  right: 'Right',
  comeBack: 'Come back!',
  photoFinish: 'Photo finish!',
  oops: 'Oops!',
  newBest: 'New best time!',
  'detail.before': 'Your best before: {time}',
  'detail.first': 'Your first time: now beat it!',
  'cheer.photo': 'What a photo finish!',
  'cheer.both': 'Great race, both of you!'
} satisfies Table

export const sr: Translation<typeof en> = {
  'hint.run': 'Trči u mestu!',
  'hint.knees': 'Podiži kolena!',
  'hint.ready': 'Spremi se za trku!',
  jump: 'Skoči!',
  'hint.runSeated': 'Mahni rukama da trčiš!',
  'hint.pump': 'Mahni rukama!',
  handsUp: 'Ruke gore!',
  ghost: 'Rekord',
  done: 'Gotovo!',
  first: '1.',
  second: '2.',
  seconds: '{t} s',
  meters: '{d} m',
  left: 'Levo',
  right: 'Desno',
  comeBack: 'Vrati se!',
  photoFinish: 'Foto-finiš!',
  oops: 'Ups!',
  newBest: 'Novi rekord!',
  'detail.before': 'Stari rekord: {time}',
  'detail.first': 'Prvo vreme: sad ga obori!',
  'cheer.photo': 'Kakav foto-finiš!',
  'cheer.both': 'Bravo, super trka!'
}

export const t = gameText(en, sr)

/** A key of the race's own table. */
export type TextKey = keyof typeof en

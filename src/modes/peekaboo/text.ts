import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Peekaboo; see src/i18n/index.ts. Serbian: "Ku-ku". */
export const en = {
  hide: 'Hide your face!',
  hideNamed: '{name}, hide your face!',
  whereAreYou: 'Where are you?',
  whereIs: 'Where is {name}?',
  peekaboo: 'Peekaboo!',
  detail: { one: '{n} peekaboo', other: '{n} peekaboos' },
  detailDuo: '{blueName} {blue} · {pinkName} {pink}',
  headline: 'Peekaboo!',
  cheer: 'What a great game of peekaboo!'
} satisfies Table

export const sr: Translation<typeof en> = {
  hide: 'Sakrij lice!',
  hideNamed: '{name}, sakrij lice!',
  whereAreYou: 'Gde si?',
  whereIs: 'Gde je {name}?',
  peekaboo: 'Ku-ku!',
  detail: { one: '{n} ku-ku', few: '{n} ku-ku', other: '{n} ku-ku' },
  detailDuo: '{blueName} {blue} · {pinkName} {pink}',
  headline: 'Ku-ku!',
  cheer: 'Baš lepa igra ku-ku!'
}

export const t = gameText(en, sr)

import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Funny Faces; see src/i18n/index.ts. Serbian: "Smešna lica". */
export const en = {
  calm: 'Make a calm face',
  mouth: 'Open your mouth!',
  smile: 'Big smile!',
  puff: 'Puff your cheeks!',
  eyes: 'Close your eyes!',
  brows: 'Eyebrows up!',
  surprise: 'Surprised face!',
  great: 'Great face!',
  next: 'Next face!',
  detail: { one: '{n} funny face', other: '{n} funny faces' },
  detailDuo: '{blueName} {blue} · {pinkName} {pink}',
  headline: 'What funny faces!',
  cheer: 'You are a funny face champion!'
} satisfies Table

export const sr: Translation<typeof en> = {
  calm: 'Napravi mirno lice',
  mouth: 'Otvori usta!',
  smile: 'Veliki osmeh!',
  puff: 'Naduvaj obraze!',
  eyes: 'Zatvori oči!',
  brows: 'Podigni obrve!',
  surprise: 'Iznenađeno lice!',
  great: 'Super lice!',
  next: 'Sledeće lice!',
  detail: { one: '{n} smešno lice', few: '{n} smešna lica', other: '{n} smešnih lica' },
  detailDuo: '{blueName} {blue} · {pinkName} {pink}',
  headline: 'Kakva smešna lica!',
  cheer: 'Ti si šampion smešnih lica!'
}

export const t = gameText(en, sr)

import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Show and Find; see src/i18n/index.ts. Serbian: "Pokaži i nađi". */
export const en = {
  cup: 'Find a cup!',
  book: 'Find a book!',
  teddy: 'Find a teddy bear!',
  banana: 'Find a banana!',
  apple: 'Find an apple!',
  orange: 'Find an orange!',
  ball: 'Find a ball!',
  holdUp: 'Hold it up to the camera!',
  found: 'You found it!',
  next: 'Let’s find something else!',
  skip: 'Skip',
  detail: { one: '{n} thing found', other: '{n} things found' },
  headline: 'Great finding!',
  cheer: 'You are a super finder!'
} satisfies Table

export const sr: Translation<typeof en> = {
  cup: 'Nađi šolju!',
  book: 'Nađi knjigu!',
  teddy: 'Nađi medu!',
  banana: 'Nađi bananu!',
  apple: 'Nađi jabuku!',
  orange: 'Nađi pomorandžu!',
  ball: 'Nađi loptu!',
  holdUp: 'Podigni je pred kameru!',
  found: 'Bravo, nađeno!',
  next: 'Hajde da nađemo nešto drugo!',
  skip: 'Dalje',
  detail: { one: 'Nađena {n} stvar', few: 'Nađene {n} stvari', other: 'Nađeno {n} stvari' },
  headline: 'Super traženje!',
  cheer: 'Ti si super tragač!'
}

export const t = gameText(en, sr)

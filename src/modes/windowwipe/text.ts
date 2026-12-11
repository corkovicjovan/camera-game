import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Window Wipe; see src/i18n/index.ts. */
export const en = {
  detail: { one: '{n} hidden picture found', other: '{n} hidden pictures found' },
  headline: 'All clean!',
  cheer: 'You found them all!'
} satisfies Table

export const sr: Translation<typeof en> = {
  detail: { one: 'Nađena {n} skrivena slika', few: 'Nađene {n} skrivene slike', other: 'Nađeno {n} skrivenih slika' },
  headline: 'Sve je čisto!',
  cheer: 'Sve slike su nađene!'
}

export const t = gameText(en, sr)

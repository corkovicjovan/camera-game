import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Magic Playroom; see src/i18n/index.ts. */
export const en = {
  hint: 'Both hands up: a new place!'
} satisfies Table

export const sr: Translation<typeof en> = {
  hint: 'Obe ruke gore: novo mesto!'
}

export const t = gameText(en, sr)

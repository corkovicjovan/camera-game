import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Body Bop; see src/i18n/index.ts. */
export const en = {
  'part.hand': 'Hand',
  'part.head': 'Head',
  'part.elbow': 'Elbow',
  'part.knee': 'Knee',
  'part.foot': 'Foot',
  combo: '{n} in a row',
  detail: { one: '{n} bubble · best run {combo} in a row', other: '{n} bubbles · best run {combo} in a row' },
  cheer: 'Great bopping!'
} satisfies Table

export const sr: Translation<typeof en> = {
  'part.hand': 'Ruka',
  'part.head': 'Glava',
  'part.elbow': 'Lakat',
  'part.knee': 'Koleno',
  'part.foot': 'Stopalo',
  combo: '{n} zaredom',
  detail: {
    one: '{n} mehurić · najduži niz {combo}',
    few: '{n} mehurića · najduži niz {combo}',
    other: '{n} mehurića · najduži niz {combo}'
  },
  cheer: 'Super pucanje!'
}

export const t = gameText(en, sr)

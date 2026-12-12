import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Space Flap; see src/i18n/index.ts. */
export const en = {
  banner: 'Flap your arms!',
  bannerPuff: 'Puff your cheeks!',
  level: 'Level {n}',
  combo: '{n} in a row',
  detail: { one: '{n} star · best run {combo}', other: '{n} stars · best run {combo}' },
  headline: 'Time!',
  cheer: 'Star catcher!'
} satisfies Table

export const sr: Translation<typeof en> = {
  banner: 'Maši rukama!',
  bannerPuff: 'Naduvaj obraze!',
  level: 'Nivo {n}',
  combo: '{n} zaredom',
  detail: {
    one: '{n} zvezda · najduži niz {combo}',
    few: '{n} zvezde · najduži niz {combo}',
    other: '{n} zvezda · najduži niz {combo}'
  },
  headline: 'Kraj!',
  cheer: 'Zvezdani ulov!'
}

export const t = gameText(en, sr)

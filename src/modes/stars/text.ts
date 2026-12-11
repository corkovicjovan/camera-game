import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Catch the Stars and Star Rush; see src/i18n/index.ts. */
export const en = {
  best: 'Best {n}',
  level: 'Level {n}',
  combo: '{n}x combo!',
  detail: 'Level {level} · Best combo {combo}'
} satisfies Table

export const sr: Translation<typeof en> = {
  best: 'Rekord {n}',
  level: 'Nivo {n}',
  combo: '{n}x kombo!',
  detail: 'Nivo {level} · Najbolji kombo {combo}'
}

export const t = gameText(en, sr)

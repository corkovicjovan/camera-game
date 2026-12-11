import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Fruit Slice; see src/i18n/index.ts. */
export const en = {
  best: 'Best {n}',
  warmUp: 'Warm-up {n}',
  dontDrop: 'Do not drop the fruit!',
  combo: '{n} fruit combo! +{n}',
  bomb: 'Oops, a bomb!',
  party: 'Fruit party!',
  slowmo: 'Slow motion!',
  heart: '+1 heart!',
  safe: 'Safe!',
  time: 'Time!',
  missed: 'Missed one!',
  'detail.combo': '{sliced} fruit, best combo {combo}',
  'detail.sliced': '{n} fruit sliced'
} satisfies Table

export const sr: Translation<typeof en> = {
  best: 'Rekord {n}',
  warmUp: 'Zagrevanje {n}',
  dontDrop: 'Ne daj voću da padne!',
  combo: 'Kombo x{n}! +{n}',
  bomb: 'Ups, bomba!',
  party: 'Voćna žurka!',
  slowmo: 'Usporeno!',
  heart: '+1 srce!',
  safe: 'Spaseno!',
  time: 'Kraj!',
  missed: 'Palo je!',
  'detail.combo': 'Voće: {sliced} · najbolji kombo {combo}',
  'detail.sliced': 'Isečeno voća: {n}'
}

export const t = gameText(en, sr)

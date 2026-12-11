import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Beat Blocks; see src/i18n/index.ts. */
export const en = {
  perfect: 'Perfect! +{n}',
  good: 'Good +{n}',
  miss: 'Miss',
  combo: '{n} in a row',
  'part.everyWay': 'Now every way!',
  'part.faster': 'Faster!',
  'part.both': 'Both hands!',
  /** n: blocks in the song. */
  detail: {
    one: '{cuts} of {n} block · {perfects} perfect · best run {combo}',
    other: '{cuts} of {n} blocks · {perfects} perfect · best run {combo}'
  },
  headline: 'Song over!',
  cheer: 'Great rhythm!'
} satisfies Table

export const sr: Translation<typeof en> = {
  perfect: 'Savršeno! +{n}',
  good: 'Dobro +{n}',
  miss: 'Promašaj',
  combo: '{n} zaredom',
  'part.everyWay': 'Sad na sve strane!',
  'part.faster': 'Brže!',
  'part.both': 'Obe ruke!',
  detail: {
    one: '{cuts} od {n} bloka · savršeno: {perfects} · najduži niz {combo}',
    few: '{cuts} od {n} bloka · savršeno: {perfects} · najduži niz {combo}',
    other: '{cuts} od {n} blokova · savršeno: {perfects} · najduži niz {combo}'
  },
  headline: 'Kraj pesme!',
  cheer: 'Super ritam!'
}

export const t = gameText(en, sr)

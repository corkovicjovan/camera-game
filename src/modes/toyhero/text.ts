import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/**
 * On-screen text of Toy Hero; see src/i18n/index.ts. The panel after the "Wow!" and the
 * "My toy" screen (src/game/ToyScreen.ts) use it too.
 */
export const en = {
  raise: 'Hold your toy up high!',
  still: 'Hold still!',
  magic: 'Magic…',
  wow: 'Wow!',
  miss: 'I can’t see a toy. Try again!',
  tap: 'Grown-ups: tap the toy on the screen',
  hero: 'Your toy is a hero!',
  keep: 'Keep it',
  again: 'Try again',
  keepHint: 'Both hands up to keep it',
  note: 'The toy picture stays on this device, in memory only. It is gone when you close the game.',
  toyAlt: 'Your toy',
  myToy: 'My toy',
  inGames: 'My toy in the games',
  on: 'On',
  off: 'Off',
  where: 'Your toy flies in Space Flap and Space Flap: Puff.',
  makeNew: 'Make a new toy',
  forget: 'Forget my toy'
} satisfies Table

export const sr: Translation<typeof en> = {
  raise: 'Podigni igračku visoko!',
  still: 'Ne mrdaj!',
  magic: 'Čarolija…',
  wow: 'Vau!',
  miss: 'Ne vidim igračku. Probaj opet!',
  tap: 'Odrasli: dodirnite igračku na ekranu',
  hero: 'Tvoja igračka je heroj!',
  keep: 'Zadrži je',
  again: 'Probaj opet',
  keepHint: 'Obe ruke gore da je zadržiš',
  note: 'Slika igračke ostaje na ovom uređaju, samo u memoriji. Nestaje kad zatvoriš igru.',
  toyAlt: 'Tvoja igračka',
  myToy: 'Moja igračka',
  inGames: 'Moja igračka u igrama',
  on: 'Uključeno',
  off: 'Isključeno',
  where: 'Tvoja igračka leti u Svemirskom letu i u Svemirskom letu: duvaj.',
  makeNew: 'Napravi novu igračku',
  forget: 'Zaboravi moju igračku'
}

export const t = gameText(en, sr)

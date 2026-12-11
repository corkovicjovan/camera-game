import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Freeze Dance; see src/i18n/index.ts. */
export const en = {
  out: 'OUT',
  moved: 'Moved!',
  dance: 'Dance!',
  freeze: 'Freeze!',
  round: 'Round {n} of {total}',
  greatFreeze: 'Great freeze!',
  everyoneFroze: 'Everyone froze!',
  youMoved: 'You moved!',
  nameMoved: '{name} moved!',
  namesMoved: '{names} and {last} moved!',
  held: '{held} of {total} freezes held',
  madeIt: 'You made it!',
  iceCold: 'Ice cold freezing!',
  greatDancing: 'Great dancing, everyone!',
  bestFreezer: 'Best freezer on the floor!'
} satisfies Table

export const sr: Translation<typeof en> = {
  out: 'VAN',
  moved: 'Mrda!',
  dance: 'Pleši!',
  freeze: 'Stani!',
  round: 'Runda {n} od {total}',
  greatFreeze: 'Kao kip!',
  everyoneFroze: 'Svi kao kipovi!',
  youMoved: 'Mrdaš se!',
  nameMoved: '{name} mrda!',
  namesMoved: '{names} i {last} mrdaju!',
  held: 'Kip: {held} od {total} puta',
  madeIt: 'Uspeh!',
  iceCold: 'Ledeni kip!',
  greatDancing: 'Svi super plešete!',
  bestFreezer: 'Najbolji kip na podijumu!'
}

export const t = gameText(en, sr)

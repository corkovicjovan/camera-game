import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of the puppet game; see src/i18n/index.ts. */
export const en = {
  bravo: 'Bravo!',
  snacks: 'Snacks {n}',
  snacksCombo: 'Snacks {n}, best combo {combo}',
  // Speech bubbles
  'say.bleh': 'Bleh!',
  'say.wow': 'Wow!',
  'say.yumYum': 'Yum yum!',
  'say.yummy': 'Yummy!',
  'say.yum': 'Yum!',
  'say.roar': 'Roar!',
  'say.rawr': 'Rawr!',
  'say.grr': 'Grr!',
  'say.blah': 'Blah!',
  'say.boo': 'Boo!',
  'say.nom': 'Nom?',
  'say.hee': 'Hee!',
  'say.ribbit': 'Ribbit!',
  'say.croak': 'Croak!',
  'say.blub': 'Blub!',
  'say.ooh': 'Ooh!',
  'say.meow': 'Meow!',
  'say.mew': 'Mew?',
  'say.purr': 'Purr!',
  'say.nya': 'Nya!'
} satisfies Table

export const sr: Translation<typeof en> = {
  bravo: 'Bravo!',
  snacks: 'Zalogaji {n}',
  snacksCombo: 'Zalogaji {n}, najbolji kombo {combo}',
  'say.bleh': 'Fuj!',
  'say.wow': 'Opa!',
  'say.yumYum': 'Njam njam!',
  'say.yummy': 'Mmm, fino!',
  'say.yum': 'Njam!',
  'say.roar': 'Ruaaa!',
  'say.rawr': 'Rrrr!',
  'say.grr': 'Grrr!',
  'say.blah': 'Bla!',
  'say.boo': 'Bu!',
  'say.nom': 'Njam?',
  'say.hee': 'Hi-hi!',
  'say.ribbit': 'Kre-kre!',
  'say.croak': 'Kreket!',
  'say.blub': 'Blub!',
  'say.ooh': 'Uuu!',
  'say.meow': 'Mjau!',
  'say.mew': 'Mjau?',
  'say.purr': 'Mrrr!',
  'say.nya': 'Mijau!'
}

/** A speech bubble: the key of its text. */
export type Bubble = keyof typeof en & `say.${string}`

export const t = gameText(en, sr)

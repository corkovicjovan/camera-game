import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Balloon Battle and Balloon Pop; see src/i18n/index.ts. */
export const en = {
  golden: 'Golden!',
  spiky: 'Ouch! Spiky!',
  froze: 'You froze {name}!',
  hurry: '10 seconds! Faster!',
  frozen: 'Frozen! {n}',
  standHere: '{name}, stand here!',
  comeBack: 'Come back!',
  winner: 'Winner!',
  popBlue: 'Pop blue ones!',
  popPink: 'Pop pink ones!',
  popped: { one: '{n} balloon popped', other: '{n} balloons popped' },
  close: 'Super close! Play again?',
  greatBattle: 'Great battle, both of you!'
} satisfies Table

export const sr: Translation<typeof en> = {
  golden: 'Zlatni!',
  spiky: 'Au! Bodlje!',
  froze: '{name} je u ledu!',
  hurry: '10 sekundi! Brže!',
  frozen: 'U ledu! {n}',
  standHere: '{name}, dođi ovamo!',
  comeBack: 'Vrati se!',
  winner: 'Pobeda!',
  popBlue: 'Buši plave!',
  popPink: 'Buši roze!',
  popped: { one: '{n} pukao balon', few: '{n} pukla balona', other: '{n} puklih balona' },
  close: 'Tesno! Još jednom?',
  greatBattle: 'Super borba, bravo oboma!'
}

export const t = gameText(en, sr)

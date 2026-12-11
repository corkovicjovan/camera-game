import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Archery; see src/i18n/index.ts. */
export const en = {
  letGo: 'Let go!',
  'hud.round': 'Round {n} of {total}',
  'wind.none': 'No wind',
  wind: 'Wind',
  'hint.armOut': 'Hold one arm out to the side',
  'hint.otherHand': 'Bring your other hand to it',
  'hint.pull': 'Pull back to your cheek!',
  'banner.round': 'Round {n}',
  'notice.wait': 'Wait for the next arrow!',
  'notice.armUp': 'Keep your bow arm up!',
  'notice.holdStill': 'Hold still, then let go!',
  'over.great': 'Great shooting!',
  'over.done': 'All done!',
  'hit.bullseye': 'Bullseye!',
  'hit.golden': 'Golden!',
  'hit.apple': 'Apple!',
  oops: 'Oops!',
  pullMore: 'Pull more!',
  miss: 'Miss',
  detail: 'Bullseyes {bullseyes}, hits {hits} of {shots}'
} satisfies Table

export const sr: Translation<typeof en> = {
  letGo: 'Pusti!',
  'hud.round': 'Runda {n} od {total}',
  'wind.none': 'Bez vetra',
  wind: 'Vetar',
  'hint.armOut': 'Ispruži jednu ruku u stranu',
  'hint.otherHand': 'Prinesi joj drugu ruku',
  'hint.pull': 'Povuci do obraza!',
  'banner.round': 'Runda {n}',
  'notice.wait': 'Čekaj sledeću strelu!',
  'notice.armUp': 'Drži ruku sa lukom gore!',
  'notice.holdStill': 'Umiri se, pa pusti!',
  'over.great': 'Super gađanje!',
  'over.done': 'Gotovo!',
  'hit.bullseye': 'Centar!',
  'hit.golden': 'Zlatno!',
  'hit.apple': 'Jabuka!',
  oops: 'Ups!',
  pullMore: 'Povuci jače!',
  miss: 'Promašaj',
  detail: 'Centar {bullseyes}, pogoci {hits} od {shots}'
}

export const t = gameText(en, sr)

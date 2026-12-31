import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Beach Volley and Keep It Up; see src/i18n/index.ts. */
export const en = {
  'cheer.nice': 'Nice!',
  'cheer.super': 'Super!',
  'cheer.amazing': 'Amazing!',
  'cheer.wow': 'Wow!',
  'cheer.legends': 'Legends!',
  'cheer.unstoppable': 'Unstoppable!',
  'banner.party': 'Party ball!',
  'banner.point': 'Point {name}!',
  'banner.inARow': '{n} in a row!',
  'banner.oops': 'Oops! Again!',
  'banner.tryAgain': 'Try again!',
  'banner.yourServe': 'Your serve!',
  'banner.tenSeconds': '10 seconds!',
  comeBack: 'Come back!',
  'hud.best': 'Best',
  'hud.hits': 'Hits',
  'detail.solo': { one: 'Most hits in a row · {n} hit in all', other: 'Most hits in a row · {n} hits in all' },
  'detail.duo': 'Longest rally · {score}',
  'end.bestRally': 'New best rally!',
  'end.rally': { one: 'Longest rally: {n} time over the net!', other: 'Longest rally: {n} times over the net!' },
  'end.bothOfYou': 'Great game, both of you!'
} satisfies Table

export const sr: Translation<typeof en> = {
  'cheer.nice': 'Lepo!',
  'cheer.super': 'Super!',
  'cheer.amazing': 'Neverovatno!',
  'cheer.wow': 'Vau!',
  'cheer.legends': 'Legende!',
  'cheer.unstoppable': 'Nezaustavljivi!',
  'banner.party': 'Šarena lopta!',
  'banner.point': 'Poen: {name}!',
  'banner.inARow': '{n} zaredom!',
  'banner.oops': 'Ups! Još jednom!',
  'banner.tryAgain': 'Probaj opet!',
  'banner.yourServe': 'Ti serviraš!',
  'banner.tenSeconds': 'Još 10 s!',
  comeBack: 'Vrati se!',
  'hud.best': 'Rekord',
  'hud.hits': 'Udarci',
  'detail.solo': {
    one: 'Najviše udaraca zaredom · ukupno {n} udarac',
    few: 'Najviše udaraca zaredom · ukupno {n} udarca',
    other: 'Najviše udaraca zaredom · ukupno {n} udaraca'
  },
  'detail.duo': 'Najduža razmena · {score}',
  'end.bestRally': 'Nova najduža razmena!',
  'end.rally': {
    one: 'Najduža razmena: {n} put preko mreže!',
    few: 'Najduža razmena: {n} puta preko mreže!',
    other: 'Najduža razmena: {n} puta preko mreže!'
  },
  'end.bothOfYou': 'Bravo za oboje!'
}

export const t = gameText(en, sr)

import type { ModeInfo } from '../modes/types.ts'
import { lang } from './index.ts'

/**
 * The menu text of each game in Serbian. The English text is in the game's meta.ts, where the
 * voice reads it too (the voice says the English title and description when a game starts).
 * `findHint` is needed exactly for the games whose meta.ts has one. `poster` is a shorter how-to
 * for the menu poster, for the games whose full line does not fit there (see modePoster).
 */
export const MODE_TEXT_SR: Readonly<Record<string, { title: string; description: string; poster?: string; findHint?: string }>> = {
  archery: {
    title: 'Streličar',
    description: 'Ispruži ruku, povuci i pusti strelu!',
    findHint: 'Odmakni se da ti kamera vidi obe ruke'
  },
  beatblocks: {
    title: 'Beat Blocks',
    description: 'Preseci svaki blok kako strelica pokazuje. Leva ruka plava, desna roze!',
    poster: 'Seci uz strelice. Leva plava, desna roze!',
    findHint: 'Odmakni se da te kamera vidi, i obe ruke'
  },
  bodybop: {
    title: 'Body Bop',
    description: 'Probuši mehurić delom tela koji je na njemu!',
    findHint: 'Odmakni se da te kamera vidi od glave do pete'
  },
  'bowling-solo': {
    title: 'Kuglanje',
    description: 'Korakom nišani, zamahni rukom nisko i kotrljaj!',
    poster: 'Korakom nišani, zamahni nisko i kotrljaj!'
  },
  bowling: {
    title: 'Kuglanje u dvoje',
    description: 'Zamahni rukom nisko i kotrljaj. Obori sve čunjeve!',
    poster: 'Zamahni nisko i kotrljaj. Obori čunjeve!',
    findHint: 'Dva igrača: stanite jedno pored drugog, Plavi levo, Roze desno'
  },
  rps: {
    title: 'Kamen, papir, makaze',
    description: 'Kamen, papir, makaze, sad! Pobedi robota.',
    findHint: 'Sedi blizu i podigni jednu ruku kod kamere'
  },
  'rps-duo': {
    title: 'Dvoboj: kamen, papir, makaze',
    description: 'Kamen, papir, makaze, sad! Pobedi drugara.',
    findHint: 'Dva igrača: sedite jedno pored drugog, Plavi levo, Roze desno. Svako podigne jednu ruku'
  },
  boxing: {
    title: 'Robot boks',
    description: 'Udari svetle tačke. Blokiraj ili izmakni se!',
    findHint: 'Odmakni se da ti kamera vidi ruke i glavu'
  },
  dance: {
    title: 'Plesna žurka',
    description: 'Ponavljaj pokrete plesača u ritmu.',
    findHint: 'Odmakni se dok te kamera ne vidi od glave do kolena'
  },
  'duel-solo': {
    title: 'Baloni',
    description: 'Buši plave balone rukama ili glavom!'
  },
  duel: {
    title: 'Bitka balona',
    description: 'Buši balone svoje boje. Pobedi druga!',
    findHint: 'Dva igrača: stanite jedno pored drugog, Plavi levo, Roze desno'
  },
  freeze: {
    title: 'Ples i kip',
    description: 'Pleši uz muziku. Kad stane, budi kip!',
    findHint: 'Odmakni se da te kamera vidi. I drugari mogu da plešu!'
  },
  simon: {
    title: 'Jakov kaže',
    description: 'Uradi pokret, ali samo kad Jakov kaže!',
    findHint: 'Odmakni se da te kamera vidi od glave do pete. I drugari mogu da igraju!'
  },
  goalie: {
    title: 'Golman',
    description: 'Brani lopte rukama, glavom ili telom!',
    findHint: 'Odmakni se da te kamera vidi. I drug može da igra!'
  },
  'mirror-solo': {
    title: 'Ponovi za trenerom',
    description: 'Gledaj trenerovu pozu, pa je ponovi!'
  },
  mirror: {
    title: 'Ponovi pozu',
    description: 'Napravi pozu. Drug mora da je ponovi!',
    findHint: 'Dva igrača: stanite jedno pored drugog, Plavi levo, Roze desno'
  },
  playroom: {
    title: 'Čarobna igraonica',
    description: 'Sneg, lišće i mehurići se igraju s tobom. Mrdaj se i tresi!',
    poster: 'Sneg, lišće i mehurići se igraju s tobom!',
    findHint: 'Odmakni se da te kamera vidi. I drugari mogu da se igraju!'
  },
  puppets: {
    title: 'Lutke',
    description: 'Tvoje ruke su lutke. Otvori šaku i njam!',
    findHint: 'Podigni ruke da ih kamera vidi'
  },
  'race-solo': {
    title: 'Trka sa satom',
    description: 'Trči u mestu. Obori svoj rekord!'
  },
  race: {
    title: 'Trka',
    description: 'Trči u mestu. Preskoči prepone!',
    findHint: 'Dva igrača: stanite jedno pored drugog, Plavi levo, Roze desno'
  },
  runner: {
    title: 'Metro jurnjava',
    description: 'Menjaj staze, skači i čučni da izbegneš prepreke.',
    poster: 'Skači, čučni i menjaj staze oko prepreka!',
    findHint: 'Odmakni se da te kamera vidi od glave do pete'
  },
  shapewall: {
    title: 'Zid oblika',
    description: 'Stiže zid sa rupom! Napravi isti oblik da prođeš.',
    poster: 'Napravi oblik rupe u zidu da prođeš!',
    findHint: 'Odmakni se da te kamera vidi. I drug može da se pridruži!'
  },
  slice: {
    title: 'Seci voće',
    description: 'Zamahni i iseci voće. Pazi na bombe!',
    findHint: 'Odmakni se da ti kamera vidi ruke'
  },
  spaceflap: {
    title: 'Svemirski let',
    description: 'Mahni rukama da letiš. Nagni se da skreneš. Skupljaj zvezde!',
    poster: 'Mahni da letiš, nagni se. Skupljaj zvezde!',
    findHint: 'Odmakni se da ti kamera vidi obe ruke'
  },
  sportsday: {
    title: 'Sportski dan',
    description: 'Trči u mestu, pa skoči daleko ili baci daleko. Osvoji medalje!',
    poster: 'Trči u mestu, pa skoči ili baci daleko!',
    findHint: 'Odmakni se da te kamera vidi od glave do pete'
  },
  'stars-rush': {
    title: 'Zvezdana trka',
    description: 'Uhvati što više zvezda za 90 sekundi.'
  },
  stars: {
    title: 'Hvataj zvezde',
    description: 'Hvataj zvezde i srca. Izbegavaj oblake i crvene iksove.',
    poster: 'Hvataj zvezde i srca. Pazi na oblake i X!'
  },
  'volley-solo': {
    title: 'Lopta gore',
    description: 'Odbijaj loptu za plažu gore. Ne daj joj da padne!',
    poster: 'Odbijaj loptu gore. Ne daj da padne!'
  },
  volley: {
    title: 'Odbojka na plaži',
    description: 'Prebaci loptu preko mreže!',
    findHint: 'Dva igrača: stanite jedno pored drugog, Plavi levo, Roze desno'
  },
  peekaboo: {
    title: 'Ku-ku',
    description: 'Sakrij se iza ruku, pa proviri!',
    findHint: 'Stani tako da ti kamera vidi lice i ruke. I drugar može da se igra!'
  },
  funnyfaces: {
    title: 'Smešna lica',
    description: 'Ponovi smešna lica: osmeh, obrazi, usta!',
    findHint: 'Stani tako da ti kamera vidi lice. I drugar može da se igra!'
  },
  showfind: {
    title: 'Pokaži i nađi',
    description: 'Nađi stvar koju glas traži i podigni je!',
    poster: 'Nađi šta glas traži i podigni!',
    findHint: 'Stani tako da ti kamera vidi tebe i ruke. I drugar može da pomogne!'
  },
  feedmonster: {
    title: 'Nahrani čudovište',
    description: 'Prinesi pravu bananu, jabuku ili pomorandžu ustima čudovišta!',
    poster: 'Prinesi voće ustima čudovišta!',
    findHint: 'Stani tako da ti kamera vidi tebe i ruke'
  },
  'spaceflap-puff': {
    title: 'Svemirski let: duvaj',
    description: 'Naduvaj obraze da letiš. Nagni se da skreneš. Skupljaj zvezde!',
    poster: 'Naduvaj obraze, nagni se. Skupljaj zvezde!',
    findHint: 'Stani tako da ti kamera vidi lice i ramena'
  },
  toyhero: {
    title: 'Igračka heroj',
    description: 'Podigni igračku visoko i ne mrdaj. Tvoja igračka postaje heroj igre!',
    poster: 'Podigni igračku visoko. Ona postaje heroj!',
    findHint: 'Stani tako da te kamera vidi, i tvoju igračku'
  },
  windowwipe: {
    title: 'Čist prozor',
    description: 'Obriši prozor rukama. Šta se krije iza?',
    findHint: 'Odmakni se da te kamera vidi. Odrasli mogu da pomognu u brisanju!'
  }
}

/** The title of a game in the language of the screen. */
export function modeTitle(mode: Pick<ModeInfo, 'id' | 'title'>): string {
  return lang() === 'sr' ? MODE_TEXT_SR[mode.id]?.title ?? mode.title : mode.title
}

/** The how-to line of a game in the language of the screen. */
export function modeDescription(mode: Pick<ModeInfo, 'id' | 'description'>): string {
  return lang() === 'sr' ? MODE_TEXT_SR[mode.id]?.description ?? mode.description : mode.description
}

/**
 * Shorter English how-to lines for the menu posters, where at most three short lines fit. The
 * start screen and the voice keep the full line of meta.ts (it has a voice recording).
 */
const POSTER_EN: Readonly<Record<string, string>> = {
  beatblocks: 'Swipe with the arrows. Left blue, right pink!',
  feedmonster: 'Hold a real fruit up to the monster’s mouth!',
  playroom: 'Snow, leaves and bubbles play with you!',
  shapewall: 'Make the shape of the hole in the wall!',
  showfind: 'Find what the voice asks for. Hold it up!',
  spaceflap: 'Flap to fly, lean to steer. Pop the stars!',
  'spaceflap-puff': 'Puff to fly, lean to steer. Pop the stars!',
  sportsday: 'Run on the spot, then jump or throw far!',
  toyhero: 'Hold your toy up high. It becomes a hero!',
  stars: 'Catch stars and hearts. Dodge clouds and Xs!',
  windowwipe: 'Wipe the window. What is hiding behind?'
}

/** The how-to line of a game on its menu poster: the short line when the full one is too long. */
export function modePoster(mode: Pick<ModeInfo, 'id' | 'description'>): string {
  if (lang() === 'sr') {
    const text = MODE_TEXT_SR[mode.id]
    return text?.poster ?? text?.description ?? mode.description
  }
  return POSTER_EN[mode.id] ?? mode.description
}

/** The game's own hint while the shell waits for the players; undefined for the default hint. */
export function modeFindHint(mode: Pick<ModeInfo, 'id' | 'findHint'>): string | undefined {
  if (mode.findHint === undefined) return undefined
  return lang() === 'sr' ? MODE_TEXT_SR[mode.id]?.findHint ?? mode.findHint : mode.findHint
}

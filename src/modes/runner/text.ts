import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Puppy Run; see src/i18n/index.ts. */
export const en = {
  // HUD
  best: 'Best {n}',
  'hint.jump': 'Jump!',
  'hint.duck': 'Duck!',
  'hint.runUp': 'Run up!',
  'hint.move': 'Move!',
  'hint.handsUp': 'Hands up!',
  'hint.handsDown': 'Hands down!',
  'power.magnet': 'Coin magnet!',
  'power.double': 'Double points!',
  'power.sneakers': 'Super jump!',
  'power.shield': 'Shield!',

  // Banners
  'banner.arms': 'Arms mode!',
  'banner.armsHow': 'Lean · hands up · hands down',
  'banner.body': 'Full body mode!',
  'banner.bodyHow': 'Step · jump · squat',
  'banner.missionDone': 'Mission done!',
  'banner.allMissionsDone': 'All missions done!',
  'banner.reward': { one: '+{n} coin', other: '+{n} coins' },
  'land.city': 'Back to the city!',
  'land.beach': 'Welcome to the beach!',
  'land.snow': 'Snow land! Brr!',

  // Missions
  missions: 'Missions',
  'mission.coins': { one: 'Collect {n} coin', other: 'Collect {n} coins' },
  'mission.hurdles': { one: 'Jump {n} hurdle', other: 'Jump {n} hurdles' },
  'mission.bars': { one: 'Duck under {n} bar', other: 'Duck under {n} bars' },
  'mission.hurdlesSeated': { one: 'Clear {n} hurdle', other: 'Clear {n} hurdles' },
  'mission.barsSeated': { one: 'Pass under {n} bar', other: 'Pass under {n} bars' },
  'mission.trains': { one: 'Ride {n} train', other: 'Ride {n} trains' },
  'mission.meters': 'Run {n} m',
  'mission.powers': { one: 'Grab {n} power-up', other: 'Grab {n} power-ups' },

  // Game over
  coins: { one: '{n} coin', other: '{n} coins' },
  missionCount: { one: '{n} mission', other: '{n} missions' },
  caught: 'The puppy caught you!',

  // Menu and shop
  'menu.shop': 'Shop',
  'menu.shopLabel': { one: 'Runner shop, {n} coin', other: 'Runner shop, {n} coins' },
  'menu.arms': 'Arms only',
  'menu.armsOn': 'Arms only: on',
  'menu.armsOff': 'Arms only: off',
  'shop.title': 'Runner shop',
  'shop.costumes': 'Costumes',
  'shop.glow': 'Glow',
  'shop.noCostume': 'No costume',
  'shop.whiteGlow': 'White glow',
  'shop.done': 'Done',
  'shop.worn': '✓ On',
  'shop.wear': 'Wear',
  'item.catEars': 'Cat ears',
  'item.cape': 'Cape',
  'item.crown': 'Crown',
  'item.helmet': 'Space helmet',
  'item.goldGlow': 'Gold glow',
  'item.pinkGlow': 'Pink glow',
  'item.mintGlow': 'Mint glow',
  'item.purpleGlow': 'Purple glow',
  'item.skyGlow': 'Sky glow'
} satisfies Table

export const sr: Translation<typeof en> = {
  best: 'Rekord {n}',
  'hint.jump': 'Skoči!',
  'hint.duck': 'Čučni!',
  'hint.runUp': 'Trči gore!',
  'hint.move': 'Skloni se!',
  'hint.handsUp': 'Ruke gore!',
  'hint.handsDown': 'Ruke dole!',
  'power.magnet': 'Magnet za novčiće!',
  'power.double': 'Dupli poeni!',
  'power.sneakers': 'Super skok!',
  'power.shield': 'Štit!',

  'banner.arms': 'Samo ruke!',
  'banner.armsHow': 'Nagni se · ruke gore · ruke dole',
  'banner.body': 'Celo telo!',
  'banner.bodyHow': 'Korak · skok · čučanj',
  'banner.missionDone': 'Zadatak gotov!',
  'banner.allMissionsDone': 'Svi zadaci gotovi!',
  'banner.reward': { one: '+{n} novčić', few: '+{n} novčića', other: '+{n} novčića' },
  'land.city': 'Nazad u grad!',
  'land.beach': 'Stižemo na plažu!',
  'land.snow': 'Snežna zemlja! Brr!',

  missions: 'Zadaci',
  'mission.coins': { one: 'Skupi {n} novčić', few: 'Skupi {n} novčića', other: 'Skupi {n} novčića' },
  'mission.hurdles': { one: 'Preskoči {n} prepreku', few: 'Preskoči {n} prepreke', other: 'Preskoči {n} prepreka' },
  'mission.bars': { one: 'Čučni ispod {n} šipke', few: 'Čučni ispod {n} šipke', other: 'Čučni ispod {n} šipki' },
  'mission.hurdlesSeated': { one: 'Pređi {n} prepreku', few: 'Pređi {n} prepreke', other: 'Pređi {n} prepreka' },
  'mission.barsSeated': { one: 'Prođi ispod {n} šipke', few: 'Prođi ispod {n} šipke', other: 'Prođi ispod {n} šipki' },
  'mission.trains': { one: 'Popni se na {n} voz', few: 'Popni se na {n} voza', other: 'Popni se na {n} vozova' },
  'mission.meters': 'Pretrči {n} m',
  'mission.powers': { one: 'Uhvati {n} moć', few: 'Uhvati {n} moći', other: 'Uhvati {n} moći' },

  coins: { one: '{n} novčić', few: '{n} novčića', other: '{n} novčića' },
  missionCount: { one: '{n} zadatak', few: '{n} zadatka', other: '{n} zadataka' },
  caught: 'Kuče te je uhvatilo!',

  'menu.shop': 'Prodavnica',
  'menu.shopLabel': { one: 'Prodavnica, {n} novčić', few: 'Prodavnica, {n} novčića', other: 'Prodavnica, {n} novčića' },
  'menu.arms': 'Samo ruke',
  'menu.armsOn': 'Samo ruke: uključeno',
  'menu.armsOff': 'Samo ruke: isključeno',
  'shop.title': 'Prodavnica',
  'shop.costumes': 'Kostimi',
  'shop.glow': 'Sjaj',
  'shop.noCostume': 'Bez kostima',
  'shop.whiteGlow': 'Beli sjaj',
  'shop.done': 'Gotovo',
  'shop.worn': '✓ Nosiš',
  'shop.wear': 'Obuci',
  'item.catEars': 'Mačje uši',
  'item.cape': 'Ogrtač',
  'item.crown': 'Kruna',
  'item.helmet': 'Svemirski šlem',
  'item.goldGlow': 'Zlatni sjaj',
  'item.pinkGlow': 'Roze sjaj',
  'item.mintGlow': 'Mint sjaj',
  'item.purpleGlow': 'Ljubičasti sjaj',
  'item.skyGlow': 'Nebeski sjaj'
}

export const t = gameText(en, sr)

/** A key of the runner's own table. */
export type TextKey = keyof typeof en

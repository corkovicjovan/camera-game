import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Robot Boxing; see src/i18n/index.ts. */
export const en = {
  combo: '{n} combo!',
  'hud.ko': 'KO',
  'banner.power': 'Power punch!',
  'banner.pow': 'POW!',
  'banner.ko': 'K.O.!',
  'banner.champion': 'Champion!',
  'banner.time': 'Time!',
  'banner.dodge': 'Dodge!',
  'banner.block': 'Block!',
  'headline.knockout': 'Knockout!',
  'detail.champion': 'All {n} robots KO in {clock}',
  'detail.kos': { one: '{kos} KO, {n} hit', other: '{kos} KO, {n} hits' },
  'detail.hits': { one: '{n} hit', other: '{n} hits' },
  'cheer.dodging': 'Great dodging: {n} saves!'
} satisfies Table

export const sr: Translation<typeof en> = {
  combo: '{n} kombo!',
  'hud.ko': 'KO',
  'banner.power': 'Super udarac!',
  'banner.pow': 'BUM!',
  'banner.ko': 'K.O.!',
  'banner.champion': 'Pobeda!',
  'banner.time': 'Kraj!',
  'banner.dodge': 'Izmak!',
  'banner.block': 'Blok!',
  'headline.knockout': 'Nokaut!',
  'detail.champion': 'Svi roboti KO za {clock}',
  'detail.kos': { one: '{kos} KO, {n} udarac', few: '{kos} KO, {n} udarca', other: '{kos} KO, {n} udaraca' },
  'detail.hits': { one: '{n} udarac', few: '{n} udarca', other: '{n} udaraca' },
  'cheer.dodging': 'Super odbrana: {n} puta!'
}

export const t = gameText(en, sr)

export type BannerKey = 'banner.power' | 'banner.pow' | 'banner.ko' | 'banner.champion' | 'banner.time' | 'banner.dodge' | 'banner.block'

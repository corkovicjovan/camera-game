import type { ModeInfo } from '../modes/types'
import { artUrl } from './art'
import { LEVEL_INFO, type Level, type PerLevel } from './level'
import { displayName, escapeHtml, type Profile } from './profiles'
import { t, type ShellKey } from '../i18n'
import { modeTitle } from '../i18n/modes'

/*
 * Sticker book: one sticker per game and age level, bronze, silver or gold for 1, 2 or 3
 * stars. The stars of a round come from the game's own thresholds (the rating on the
 * game-over panel, see src/modes/<id>). Games without an end give their stars from the score
 * at Back, with the thresholds below. The book shows the stickers of the current level.
 */

export type Medal = 1 | 2 | 3

/** The medal art for 1, 2 and 3 stars (public/art/objects). */
export const MEDALS = ['', 'objects/medal-bronze.webp', 'objects/medal-silver.webp', 'objects/medal-gold.webp'] as const
const MEDAL_NAMES: readonly ShellKey[] = ['book.medal.0', 'book.medal.1', 'book.medal.2', 'book.medal.3']

/** Games without an end: the score at Back for 1, 2 and 3 stars, per level [Little, Big kid, Grown-up]. */
const QUIT_STARS: Readonly<Record<string, PerLevel<readonly [number, number, number]>>> = {
  stars: [[8, 20, 35], [10, 25, 45], [15, 35, 60]]
}

/** Games with no score: their place in the book says so instead of an empty sticker. */
const FREE_PLAY: Readonly<Record<string, true>> = { playroom: true }

/** The stars of a round that was left with Back, for a game without an end; 0 for other games. */
export function quitStars(id: string, level: Level, score: number): number {
  return QUIT_STARS[id]?.[level].filter((at) => score >= at).length ?? 0
}

export type BookGame = Pick<ModeInfo, 'id' | 'title'>

export interface BookView {
  games: readonly BookGame[]
  profile: Profile
  level: Level
  medal(id: string): Medal | 0
  /** The picture of a game, as HTML. */
  art(id: string): string
  dailyCount: number
}

/** The sticker book panel. Its Close button has `data-dwell`, so a held hand closes it. */
export function stickerBookHtml(view: BookView): string {
  let stars = 0
  const tiles = view.games.map((game) => {
    const medal = view.medal(game.id)
    stars += medal
    const free = FREE_PLAY[game.id] ?? false
    const sticker = medal > 0
      ? `<img class="book-medal" src="${artUrl(MEDALS[medal])}" alt="">`
      : `<span class="book-slot">${free ? '🎈' : ''}</span>`
    const title = modeTitle(game)
    const label = free ? t('book.freePlay', { game: title }) : t('book.tile', { game: title, medal: t(MEDAL_NAMES[medal]) })
    return `
      <div class="book-tile${medal > 0 ? ' has-medal' : ''}" role="listitem" aria-label="${escapeHtml(label)}">
        ${view.art(game.id)}
        ${sticker}
        <span class="book-name">${title}</span>
      </div>`
  }).join('')
  const rated = view.games.filter((g) => !FREE_PLAY[g.id]).length
  const { icon, name } = LEVEL_INFO[view.level]
  const daily = view.dailyCount > 0
    ? `<p class="book-daily"><img class="book-daily-medal" src="${artUrl(MEDALS[3])}" alt="">
        ${t('book.daily', { n: view.dailyCount })}</p>`
    : `<p class="book-daily">${t('book.dailyTip')}</p>`
  return `
    <div class="panel book">
      <div class="book-head">
        <h1 class="title card-title">${t('book.title')}</h1>
        <button class="game-over-button play-again-button book-close" data-dwell>${t('book.close')}</button>
      </div>
      <p class="book-who">
        <span class="profile-dot" style="--profile: ${view.profile.color}"></span>${escapeHtml(displayName(view.profile))}
        · ${icon} ${name} · ${t('book.count', { n: stars, total: rated * 3 })}
      </p>
      <div class="book-grid" role="list">${tiles}</div>
      ${daily}
      <p class="hands-hint">${t('book.hint')}</p>
    </div>
  `
}

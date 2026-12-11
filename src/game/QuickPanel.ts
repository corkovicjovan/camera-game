import { displayMode, type DisplayMode } from '../renderer/player'
import { lookTiles } from './SettingsScreen'
import { t } from '../i18n'

/**
 * The quick settings panel: it opens from the toy gear button in the corner during play (a
 * touch, or one hand held on it, see HandsFree), and from P. The game stands still behind
 * it. The panel holds the Look (Camera, Shadow, Avatar), sound on or off, Go on, More games
 * and Menu, all as big buttons that a held hand can press.
 */

export interface QuickActions {
  look(mode: DisplayMode): void
  /** Mutes or unmutes; returns true when the sound is now off. */
  toggleSound(): boolean
  goOn(): void
  moreGames(): void
  menu(): void
}

function soundLabel(muted: boolean): string {
  return muted ? t('quick.soundOff') : t('quick.soundOn')
}

export function quickPanelHtml(muted: boolean): string {
  return `
    <div class="panel quick-panel">
      <h1 class="title">${t('quick.title')}</h1>
      <div class="look-tiles quick-looks" role="group" aria-label="${t('quick.looks')}">${lookTiles()}</div>
      <div class="quick-buttons">
        <button class="game-over-button play-again-button go-on-button" data-dwell>${t('quick.goOn')}</button>
        <button class="game-over-button change-game-button quick-sound" data-dwell aria-pressed="${!muted}">${soundLabel(muted)}</button>
        <button class="game-over-button change-game-button more-games-button" data-dwell>${t('quick.moreGames')}</button>
        <button class="game-over-button change-game-button quick-menu" data-dwell>${t('quick.menu')}</button>
      </div>
      <p class="hands-hint">${t('quick.hint')}</p>
    </div>
  `
}

/** Connects the buttons of the panel in `root`; returns Go on, for "hands up". */
export function wireQuickPanel(root: HTMLElement, actions: QuickActions): HTMLButtonElement {
  const looks = root.querySelector<HTMLElement>('.quick-looks')!
  looks.addEventListener('click', (event) => {
    const tile = (event.target as Element).closest<HTMLButtonElement>('.look-tile')
    if (!tile) return
    actions.look(tile.dataset.display as DisplayMode)
    for (const other of looks.querySelectorAll<HTMLButtonElement>('.look-tile')) {
      other.setAttribute('aria-pressed', String(other.dataset.display === displayMode()))
    }
  })
  const sound = root.querySelector<HTMLButtonElement>('.quick-sound')!
  sound.addEventListener('click', () => {
    const muted = actions.toggleSound()
    sound.textContent = soundLabel(muted)
    sound.setAttribute('aria-pressed', String(!muted))
  })
  root.querySelector('.more-games-button')!.addEventListener('click', () => actions.moreGames())
  root.querySelector('.quick-menu')!.addEventListener('click', () => actions.menu())
  const goOn = root.querySelector<HTMLButtonElement>('.go-on-button')!
  goOn.addEventListener('click', () => actions.goOn())
  return goOn
}

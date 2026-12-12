import { t } from '../modes/toyhero/text'
import { toyBox } from './toyBox'

/*
 * The panels of Toy Hero in the shell: the panel after the "Wow!" (Keep it, Try again) and the
 * "My toy" screen of the menu (the switch that puts the toy in the games, a new toy, forget
 * it). A file of its own, loaded when one of them opens, so the menu does not download it
 * (scripts/size-budget.json). The toy picture shows on a canvas, never as a data URL or a
 * file: it stays in memory only (game/toyBox, PRIVACY.md).
 */

/** A copy of the toy picture for the page: one canvas cannot show in two places. */
function toyView(picture: HTMLCanvasElement): HTMLCanvasElement {
  const view = document.createElement('canvas')
  view.className = 'toy-picture'
  view.width = picture.width
  view.height = picture.height
  view.getContext('2d')?.drawImage(picture, 0, 0)
  view.setAttribute('role', 'img')
  view.setAttribute('aria-label', t('toyAlt'))
  return view
}

/** The panel after the "Wow!"; the shell shows it as a scrim panel over the game. */
export function toyResultHtml(): string {
  return `
    <div class="panel toy-result">
      <h1 class="title">${t('wow')}</h1>
      <div class="toy-frame"></div>
      <p class="cheer">${t('hero')}</p>
      <div class="over-actions">
        <div class="game-over-buttons">
          <button class="game-over-button play-again-button toy-keep" data-dwell>${t('keep')}</button>
          <button class="game-over-button change-game-button toy-again" data-dwell>${t('again')}</button>
          <button class="game-over-button change-game-button toy-more" data-dwell>${t('over.moreGames')}</button>
        </div>
        <p class="hands-hint"><span class="ready-ring" aria-hidden="true"></span>${t('keepHint')}</p>
        <p class="card-note">${t('note')}</p>
      </div>
    </div>
  `
}

export interface ToyResultActions {
  keep(): void
  again(): void
  more(): void
}

/** Puts the toy on the panel of `toyResultHtml` and wires its buttons; gives "Keep it", for the hands. */
export function wireToyResult(root: HTMLElement, picture: HTMLCanvasElement, actions: ToyResultActions): HTMLButtonElement {
  root.querySelector('.toy-frame')!.append(toyView(picture))
  const keep = root.querySelector<HTMLButtonElement>('.toy-keep')!
  keep.addEventListener('click', () => actions.keep())
  root.querySelector('.toy-again')!.addEventListener('click', () => actions.again())
  root.querySelector('.toy-more')!.addEventListener('click', () => actions.more())
  return keep
}

/** The "My toy" screen, from the menu while a toy is kept. */
export function myToyHtml(): string {
  return `
    <div class="settings my-toy">
      <header class="settings-head">
        <h1 class="title settings-title">${t('myToy')}</h1>
      </header>
      <section class="settings-section">
        <div class="toy-frame"></div>
        <button class="settings-pick toy-switch" data-dwell></button>
        <p class="card-note">${t('where')}</p>
        <button class="settings-pick toy-new" data-dwell><span class="settings-icon" aria-hidden="true">🧸</span>${t('makeNew')}</button>
        <button class="settings-pick toy-forget" data-dwell><span class="settings-icon" aria-hidden="true">🗑️</span>${t('forget')}</button>
        <p class="card-note">${t('note')}</p>
      </section>
    </div>
  `
}

export interface MyToyActions {
  /** Starts Toy Hero for a new toy. */
  make(): void
  /** The toy is forgotten: close the screen. */
  forgotten(): void
}

/** Shows the kept toy on the screen of `myToyHtml` and wires the switch and the buttons. */
export function wireMyToy(root: HTMLElement, actions: MyToyActions): void {
  const picture = toyBox.picture
  if (picture) root.querySelector('.toy-frame')!.append(toyView(picture))
  const toggle = root.querySelector<HTMLButtonElement>('.toy-switch')!
  const show = (): void => {
    toggle.setAttribute('aria-pressed', String(toyBox.on))
    toggle.innerHTML = `<span class="settings-icon" aria-hidden="true">${toyBox.on ? '✅' : '⬜'}</span>${t('inGames')}: <b>${t(toyBox.on ? 'on' : 'off')}</b>`
  }
  show()
  toggle.addEventListener('click', () => {
    toyBox.on = !toyBox.on
    show()
  })
  root.querySelector('.toy-new')!.addEventListener('click', () => actions.make())
  root.querySelector('.toy-forget')!.addEventListener('click', () => {
    toyBox.forget()
    actions.forgotten()
  })
}

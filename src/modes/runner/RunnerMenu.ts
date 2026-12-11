import './menu.css'
import type { AudioManager } from '../../audio/AudioManager'
import type { Voice } from '../../audio/Voice'
import { artUrl } from '../../game/art'
import { nav, type Screen } from '../../game/nav'
import type { RunnerSave } from './save'
import { costumePath, GLOWS, SHOP, type ShopItem } from './wardrobe'

const NEW_COSTUME = 'New costume!'
const MORE_COINS = 'You need more coins!'
/** The menu hides when the runner has not drawn a frame for this long (back to the menu, page hidden). */
const HIDE_MS = 300

/**
 * The runner's own menu between runs, at the bottom of the screen: the shop (costumes and glow
 * colors bought with coins) and the arms-only switch. It shows while the runner waits for the
 * countdown and behind the game-over panel, and hides during a run.
 */
export class RunnerMenu {
  private readonly bar: HTMLDivElement
  private readonly shopButton: HTMLButtonElement
  private readonly armsButton: HTMLButtonElement
  private readonly shop: HTMLDivElement
  private readonly bank: HTMLParagraphElement
  private readonly tiles = new Map<ShopItem | 'no-hat' | 'white', HTMLButtonElement>()
  private shown = false
  private armsOnly = false
  private hideTimer = 0
  /** The open shop is a screen (game/nav.ts): Back, Escape and Done close it. */
  private readonly shopScreen: Screen = { name: 'shop', leave: () => { this.shop.hidden = true } }

  constructor(
    parent: HTMLElement,
    private readonly save: RunnerSave,
    private readonly voice: Voice,
    private readonly audio: AudioManager,
    /** Tapped the arms-only switch. */
    private readonly onArms: () => void
  ) {
    this.bar = document.createElement('div')
    this.bar.className = 'rr-bar'
    this.bar.hidden = true
    this.bar.innerHTML = `
      <button class="rr-chip rr-shop-button"></button>
      <button class="rr-chip rr-arms-button"></button>`
    this.shopButton = this.bar.querySelector('.rr-shop-button')!
    this.armsButton = this.bar.querySelector('.rr-arms-button')!
    this.shopButton.addEventListener('click', () => this.openShop())
    this.armsButton.addEventListener('click', () => this.onArms())

    this.shop = document.createElement('div')
    this.shop.className = 'rr-shop'
    this.shop.hidden = true
    const tile = (picture: string, label: string) =>
      `<button class="rr-item">${picture}<span>${label}</span><span class="rr-price"></span></button>`
    const hats = SHOP.filter((item) => item.costume)
    const glows = SHOP.filter((item) => item.glow)
    this.shop.innerHTML = `
      <div class="rr-shop-panel" role="dialog" aria-label="Runner shop">
        <h2 class="rr-shop-title">Runner shop</h2>
        <p class="rr-bank"></p>
        <p class="rr-group">Costumes</p>
        <div class="rr-items rr-hats">
          ${tile('<span class="rr-none">👕</span>', 'No costume')}
          ${hats.map((item) => tile(`<img src="${artUrl(costumePath(item.costume!))}" alt="">`, item.label)).join('')}
        </div>
        <p class="rr-group">Glow</p>
        <div class="rr-items rr-glows">
          ${tile(`<span class="rr-swatch" style="--swatch: ${GLOWS.white}"></span>`, 'White glow')}
          ${glows.map((item) => tile(`<span class="rr-swatch" style="--swatch: ${GLOWS[item.glow!]}"></span>`, item.label)).join('')}
        </div>
        <button class="rr-done">Done</button>
      </div>`
    this.bank = this.shop.querySelector('.rr-bank')!
    const [noHat, ...hatTiles] = this.shop.querySelectorAll<HTMLButtonElement>('.rr-hats .rr-item')
    const [white, ...glowTiles] = this.shop.querySelectorAll<HTMLButtonElement>('.rr-glows .rr-item')
    this.tiles.set('no-hat', noHat)
    this.tiles.set('white', white)
    hats.forEach((item, i) => this.tiles.set(item, hatTiles[i]))
    glows.forEach((item, i) => this.tiles.set(item, glowTiles[i]))
    for (const [item, button] of this.tiles) button.addEventListener('click', () => this.pick(item, button))
    this.shop.querySelector('.rr-done')!.addEventListener('click', () => nav.back())
    // A tap on the dim edge around the panel closes the shop too
    this.shop.addEventListener('click', (event) => {
      if (event.target === this.shop) nav.back()
    })

    parent.append(this.bar, this.shop)
  }

  /**
   * Call on every frame that the runner draws. `open`: the runner is between runs and the menu
   * shows. When the frames stop (back to the game menu, page hidden), the menu hides by itself.
   */
  frame(open: boolean, armsOnly: boolean): void {
    if (!open) {
      this.hide()
      return
    }
    if (!this.shown) {
      this.shown = true
      this.bar.hidden = false
      this.refresh(armsOnly)
    }
    clearTimeout(this.hideTimer)
    this.hideTimer = window.setTimeout(() => this.hide(), HIDE_MS)
  }

  /** Shows the current coins, wardrobe and arms-only state. */
  refresh(armsOnly: boolean = this.armsOnly): void {
    this.armsOnly = armsOnly
    const { bank, hat, glow, owned } = this.save.data
    this.shopButton.innerHTML = `👕<span class="rr-chip-label"> Shop</span> 🪙 ${bank}`
    this.shopButton.setAttribute('aria-label', `Runner shop, ${bank} coins`)
    this.armsButton.innerHTML = `🙌<span class="rr-chip-label"> Arms only</span>`
    this.armsButton.setAttribute('aria-pressed', String(armsOnly))
    this.armsButton.setAttribute('aria-label', `Arms only: ${armsOnly ? 'on' : 'off'}`)
    this.bank.textContent = `🪙 ${bank}`
    for (const [item, button] of this.tiles) {
      const worn = item === 'no-hat' ? hat === null : item === 'white' ? glow === 'white'
        : item.costume ? hat === item.costume : glow === item.glow
      const mine = typeof item === 'string' || owned.includes(item.id)
      const price = typeof item === 'string' ? 0 : item.price
      button.classList.toggle('worn', worn)
      button.classList.toggle('locked', !mine && bank < price)
      button.querySelector('.rr-price')!.textContent = worn ? '✓ On' : mine ? 'Wear' : `🪙 ${price}`
    }
  }

  private hide(): void {
    clearTimeout(this.hideTimer)
    if (!this.shown) return
    this.shown = false
    this.bar.hidden = true
    nav.close(this.shopScreen)
  }

  private openShop(): void {
    this.refresh()
    this.shop.hidden = false
    nav.push(this.shopScreen)
    this.shop.querySelector<HTMLButtonElement>('.rr-done')!.focus({ preventScroll: true })
  }

  /** Wears an item; buys it first when it is not owned and the coins are enough. */
  private pick(item: ShopItem | 'no-hat' | 'white', button: HTMLButtonElement): void {
    const data = this.save.data
    if (item === 'no-hat') data.hat = null
    else if (item === 'white') data.glow = 'white'
    else {
      if (!data.owned.includes(item.id)) {
        if (data.bank < item.price) {
          button.classList.remove('nope')
          void button.offsetWidth
          button.classList.add('nope')
          this.audio.playBadCatch()
          void this.voice.say(MORE_COINS)
          return
        }
        data.bank -= item.price
        data.owned.push(item.id)
        this.audio.playPowerUpCollect()
        void this.voice.say(NEW_COSTUME)
      }
      if (item.costume) data.hat = data.hat === item.costume ? null : item.costume
      else if (item.glow) data.glow = item.glow
    }
    this.save.write()
    this.refresh()
  }
}

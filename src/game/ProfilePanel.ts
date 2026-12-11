import { nav } from './nav'
import {
  displayName, escapeHtml, MAX_NAME, MAX_PROFILES, PROFILE_COLORS, SPOKEN_NAMES, type Profile, type Profiles
} from './profiles'
import { t } from '../i18n'

/*
 * The menu panel "Who is playing?": a tap picks a player. A grown-up adds a player, or edits
 * one, with a typed name and a color. No picture is ever taken: the camera only learns two
 * body-shape numbers the next time this player plays.
 */

export class ProfilePanel {
  /** `root` is the overlay. `onSwitch` runs after the player who plays changed. */
  constructor(
    private readonly root: HTMLElement,
    private readonly profiles: Profiles,
    private readonly onSwitch: () => void
  ) {}

  /** Opens the list as a screen (nav.ts); Back, Done and a pick go back to the menu. */
  open(): void {
    nav.push({ name: 'profiles', show: () => this.showList() })
    this.showList()
  }

  /** The list of players, the chosen one marked. */
  private showList(): void {
    const active = this.profiles.active
    const chips = this.profiles.list.map((p) => `
      <div class="profile-row">
        <button class="profile-chip" data-id="${p.id}" aria-pressed="${p.id === active.id}" style="--profile: ${p.color}">
          <span class="profile-dot"></span>${escapeHtml(displayName(p))}
        </button>
        <button class="profile-edit-button" data-id="${p.id}" aria-label="${t('profiles.change', { name: escapeHtml(displayName(p)) })}">✏️</button>
      </div>`).join('')
    this.root.innerHTML = `
      <div class="panel card profiles">
        <h1 class="title card-title">${t('profiles.title')}</h1>
        <div class="profile-list">${chips}</div>
        ${this.profiles.list.length < MAX_PROFILES ? `<button class="game-over-button change-game-button profile-add">${t('profiles.add')}</button>` : ''}
        <button class="game-over-button play-again-button profile-done">${t('profiles.done')}</button>
        <p class="card-note">${t('profiles.note')}</p>
      </div>
    `
    for (const chip of this.root.querySelectorAll<HTMLButtonElement>('.profile-chip')) {
      chip.addEventListener('click', () => {
        this.profiles.setActive(chip.dataset.id!)
        this.onSwitch()
        nav.back()
      })
    }
    for (const edit of this.root.querySelectorAll<HTMLButtonElement>('.profile-edit-button')) {
      edit.addEventListener('click', () => this.openEdit(this.profiles.list.find((p) => p.id === edit.dataset.id) ?? null))
    }
    this.root.querySelector('.profile-add')?.addEventListener('click', () => this.openEdit(null))
    this.root.querySelector('.profile-done')!.addEventListener('click', () => nav.back())
  }

  /** Opens the form as a screen; Back, Cancel and Save go back to the list. */
  private openEdit(profile: Profile | null): void {
    nav.push({ name: 'profile-edit' })
    this.showEdit(profile)
  }

  /** The name and color form; `profile` null adds a new player. */
  private showEdit(profile: Profile | null): void {
    const used = new Set(this.profiles.list.map((p) => p.color))
    let color = profile?.color ?? PROFILE_COLORS.find((c) => !used.has(c.color))?.color ?? PROFILE_COLORS[0].color
    const colors = PROFILE_COLORS.map((c) => `
      <button class="color-pick" data-color="${c.color}" aria-pressed="${c.color === color}" aria-label="${c.name}"
        style="--profile: ${c.color}"></button>`).join('')
    const canRemove = profile && this.profiles.list.length > 1
    this.root.innerHTML = `
      <div class="panel card profile-form">
        <h1 class="title card-title">${profile ? t('profiles.edit') : t('profiles.new')}</h1>
        <label class="profile-label">${t('profiles.nameLabel')}
          <input class="profile-name" type="text" maxlength="${MAX_NAME}" autocomplete="off" spellcheck="false"
            list="spoken-names" value="${escapeHtml(profile?.name ?? '')}" placeholder="${t('profiles.namePlaceholder')}">
        </label>
        <datalist id="spoken-names">${SPOKEN_NAMES.map((n) => `<option value="${n}"></option>`).join('')}</datalist>
        <p class="card-note">${t('profiles.voiceNote')}</p>
        <div class="color-picks" role="group" aria-label="${t('profiles.color')}">${colors}</div>
        <button class="game-over-button play-again-button profile-save">${t('profiles.save')}</button>
        <button class="game-over-button change-game-button profile-cancel">${t('profiles.cancel')}</button>
        ${profile?.shape ? `<button class="text-button profile-forget">${t('profiles.forget')}</button>` : ''}
        ${canRemove ? `<button class="text-button profile-remove">${t('profiles.remove')}</button>` : ''}
      </div>
    `
    const input = this.root.querySelector<HTMLInputElement>('.profile-name')!
    for (const pick of this.root.querySelectorAll<HTMLButtonElement>('.color-pick')) {
      pick.addEventListener('click', () => {
        color = pick.dataset.color!
        for (const other of this.root.querySelectorAll('.color-pick')) other.setAttribute('aria-pressed', String(other === pick))
      })
    }
    this.root.querySelector('.profile-save')!.addEventListener('click', () => {
      if (profile) {
        this.profiles.update(profile.id, input.value, color)
      } else {
        this.profiles.add(input.value, color)
        this.onSwitch()
      }
      nav.back()
    })
    this.root.querySelector('.profile-cancel')!.addEventListener('click', () => nav.back())
    this.root.querySelector('.profile-forget')?.addEventListener('click', () => {
      this.profiles.forgetShape(profile!.id)
      nav.back()
    })
    this.root.querySelector('.profile-remove')?.addEventListener('click', () => {
      if (!confirm(t('profiles.confirmRemove', { name: displayName(profile!) }))) return
      this.profiles.remove(profile!.id)
      this.onSwitch()
      nav.back()
    })
    if (!profile) input.focus()
  }
}

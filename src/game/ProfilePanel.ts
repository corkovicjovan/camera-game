import { nav } from './nav'
import {
  displayName, escapeHtml, MAX_NAME, MAX_PROFILES, PROFILE_COLORS, SPOKEN_NAMES, type Profile, type Profiles
} from './profiles'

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
        <button class="profile-edit-button" data-id="${p.id}" aria-label="Change ${escapeHtml(displayName(p))}">✏️</button>
      </div>`).join('')
    this.root.innerHTML = `
      <div class="panel card profiles">
        <h1 class="title card-title">Who is playing?</h1>
        <div class="profile-list">${chips}</div>
        ${this.profiles.list.length < MAX_PROFILES ? '<button class="game-over-button change-game-button profile-add">+ New player</button>' : ''}
        <button class="game-over-button play-again-button profile-done">Done</button>
        <p class="card-note">Each player has their own best scores and stickers. The camera knows a player again by body shape. It saves two numbers, never a picture.</p>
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
        <h1 class="title card-title">${profile ? 'Change player' : 'New player'}</h1>
        <label class="profile-label">Name (typed by a grown-up)
          <input class="profile-name" type="text" maxlength="${MAX_NAME}" autocomplete="off" spellcheck="false"
            list="spoken-names" value="${escapeHtml(profile?.name ?? '')}" placeholder="Name">
        </label>
        <datalist id="spoken-names">${SPOKEN_NAMES.map((n) => `<option value="${n}"></option>`).join('')}</datalist>
        <p class="card-note">The voice says the names in the list, for example “Welcome back, Mia!”. It says other names only on the screen.</p>
        <div class="color-picks" role="group" aria-label="Color">${colors}</div>
        <button class="game-over-button play-again-button profile-save">Save</button>
        <button class="game-over-button change-game-button profile-cancel">Cancel</button>
        ${profile?.shape ? '<button class="text-button profile-forget">Learn the body shape again</button>' : ''}
        ${canRemove ? '<button class="text-button profile-remove">Remove this player and the scores</button>' : ''}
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
      if (!confirm(`Remove ${displayName(profile!)} and all the scores and stickers of this player?`)) return
      this.profiles.remove(profile!.id)
      this.onSwitch()
      nav.back()
    })
    if (!profile) input.focus()
  }
}

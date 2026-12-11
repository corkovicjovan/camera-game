/**
 * The screen stack: one way back for every screen.
 *
 * The menu is the bottom screen. A screen that opens on top of another calls `nav.push`, and
 * every way back calls `nav.back`: the Back button in the top left corner, the browser Back
 * button and the Android back gesture (through `popstate`), the Escape key, and the screen's
 * own Done, Close or Cancel button. Each screen on the stack has one entry in the browser
 * history, so the browser Back button goes back one screen. On the menu it leaves the site.
 * A reload starts on the menu.
 *
 * See "Back navigation" in the README for how a new screen uses it.
 */

export interface Screen {
  /** A short name, for the tests and for debugging. */
  readonly name: string
  /**
   * Runs first on Back. Return true to stay on this screen: for example a game asks
   * "Leave the game?" first, and pushes that question as a screen of its own.
   */
  back?(): boolean | void
  /** Runs when the screen closes, by Back or by `home`/`close`: stop what it started. */
  leave?(): void
  /** Runs when the screen shows again, because the screen on top of it closed. */
  show?(): void
}

/** The parts of `window` that the stack uses; the tests give a fake. */
export interface NavHost {
  readonly history: {
    readonly state: unknown
    pushState(data: unknown, unused: string): void
    go(delta: number): void
  }
  addEventListener(type: 'popstate' | 'keydown', listener: (event: Event) => void): void
}

/** The key of the stack depth in `history.state`. */
const DEPTH_KEY = 'navDepth'

function depthOf(state: unknown): number {
  const depth = state && typeof state === 'object' ? (state as Record<string, unknown>)[DEPTH_KEY] : 0
  return typeof depth === 'number' && depth >= 0 ? depth : 0
}

export class Nav {
  private stack: Screen[] = []
  private host: NavHost | null = null
  /** The stack depth of the browser's current history entry. */
  private entry = 0
  /** A `history.go` of ours has not arrived yet; its `popstate` ends it. */
  private moving = false
  private changed: (screen: Screen) => void = () => {}

  /**
   * Starts with `root` (the menu) as the only screen. `onChange` runs after each change of
   * the top screen.
   */
  start(host: NavHost, root: Screen, onChange: (screen: Screen) => void = () => {}): void {
    this.host = host
    this.stack = [root]
    this.changed = onChange
    host.addEventListener('popstate', (event) => this.arrive(depthOf((event as PopStateEvent).state)))
    host.addEventListener('keydown', (event) => {
      const key = event as KeyboardEvent
      if (key.key === 'Escape' && !key.repeat && !key.defaultPrevented) this.back()
    })
    // A reload keeps the history entry of the screen before it: go back to the menu entry
    this.entry = depthOf(host.history.state)
    this.sync()
    onChange(root)
  }

  /** The screen on top. */
  get current(): Screen {
    return this.stack[this.stack.length - 1]
  }

  /** 0 on the menu, 1 on a screen opened from the menu, and so on. */
  get depth(): number {
    return this.stack.length - 1
  }

  /** True while `screen` is on the stack. */
  has(screen: Screen): boolean {
    return this.stack.includes(screen)
  }

  /** Opens `screen` on top. The caller shows it. */
  push(screen: Screen): void {
    this.stack.push(screen)
    this.sync()
    this.changed(screen)
  }

  /** Goes back one screen. On the menu it does nothing. */
  back(): void {
    this.backOnce()
    this.sync()
  }

  /** Closes every screen above the menu and shows the menu. */
  home(): void {
    if (this.stack.length > 1) this.close(this.stack[1])
  }

  /** Closes `screen` and every screen above it, without asking; nothing when it is not open. */
  close(screen: Screen): void {
    const index = this.stack.indexOf(screen)
    if (index < 1) return
    while (this.stack.length > index) this.stack.pop()!.leave?.()
    this.current.show?.()
    this.sync()
    this.changed(this.current)
  }

  /** One Back; false when the screen stayed (it asked first, or it is the menu). */
  private backOnce(): boolean {
    if (this.stack.length <= 1) return false
    const top = this.current
    if (top.back?.() === true) return false
    // back() of the top screen may have closed it already (home)
    if (this.current !== top) return true
    this.stack.pop()
    top.leave?.()
    this.current.show?.()
    this.changed(this.current)
    return true
  }

  /** The browser moved to the history entry of `depth`. */
  private arrive(depth: number): void {
    const ours = this.moving
    this.moving = false
    this.entry = depth
    // The browser Back button: one Back per entry it went back. A screen that stays ends it
    if (!ours) {
      for (let steps = this.depth - depth; steps > 0; steps--) {
        if (!this.backOnce()) break
      }
    }
    this.sync()
  }

  /**
   * Moves the browser history to the stack depth: new entries for new screens, `history.go`
   * back for closed ones. One `history.go` at a time, since it arrives later.
   */
  private sync(): void {
    const host = this.host
    if (!host || this.moving) return
    if (this.entry > this.depth) {
      this.moving = true
      host.history.go(this.depth - this.entry)
      return
    }
    while (this.entry < this.depth) {
      this.entry++
      host.history.pushState({ [DEPTH_KEY]: this.entry }, '')
    }
  }
}

/** The one stack of the app. */
export const nav = new Nav()

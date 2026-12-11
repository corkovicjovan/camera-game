// Unit tests of the screen stack (src/game/nav.ts) with a fake browser history.
//
//   npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Nav } from '../src/game/nav.ts'

/** A browser history: pushState cuts the forward entries, go() arrives later (flush). */
function fakeHost(state = null) {
  const listeners = { popstate: [], keydown: [] }
  const entries = [state]
  let index = 0
  const pending = []
  const pop = () => { for (const listener of listeners.popstate) listener({ state: entries[index] }) }
  const host = {
    history: {
      get state() { return entries[index] },
      pushState(data) {
        entries.splice(index + 1, entries.length, data)
        index++
      },
      go(delta) { pending.push(delta) }
    },
    addEventListener(type, listener) { listeners[type].push(listener) },
    /** Delivers the history.go() calls of the app. */
    flush() {
      while (pending.length > 0) {
        index = Math.max(0, Math.min(entries.length - 1, index + pending.shift()))
        pop()
      }
    },
    /** The browser Back button (or the Android back gesture). */
    browserBack() {
      if (index === 0) return 'left the site'
      index--
      pop()
    },
    browserForward() {
      if (index === entries.length - 1) return
      index++
      pop()
    },
    key(key) { for (const listener of listeners.keydown) listener({ key, repeat: false, defaultPrevented: false }) },
    get index() { return index },
    get length() { return entries.length }
  }
  return host
}

/** A screen that writes what happens to it into `log`. */
function screen(name, log, extra = {}) {
  return {
    name,
    show: () => log.push(`show ${name}`),
    leave: () => log.push(`leave ${name}`),
    ...extra
  }
}

function setup() {
  const host = fakeHost()
  const log = []
  const nav = new Nav()
  const menu = screen('menu', log)
  nav.start(host, menu)
  return { host, log, nav, menu }
}

test('push adds a screen and a history entry; back closes it and shows the screen below', () => {
  const { host, log, nav } = setup()
  const guide = screen('guide', log)
  nav.push(guide)
  assert.equal(nav.current, guide)
  assert.equal(nav.depth, 1)
  assert.equal(host.index, 1)

  nav.back()
  assert.equal(nav.depth, 0)
  assert.deepEqual(log, ['leave guide', 'show menu'])
  // The browser history follows: one go(-1), which arrives later
  host.flush()
  assert.equal(host.index, 0)
})

test('back on the menu does nothing', () => {
  const { host, log, nav, menu } = setup()
  nav.back()
  host.key('Escape')
  assert.equal(nav.current, menu)
  assert.deepEqual(log, [])
  assert.equal(host.index, 0)
})

test('the browser Back button goes back one screen, and from the menu it leaves the site', () => {
  const { host, log, nav, menu } = setup()
  const guide = screen('guide', log)
  const room = screen('room', log)
  nav.push(guide)
  nav.push(room)
  assert.equal(host.index, 2)

  host.browserBack()
  assert.equal(nav.current, guide)
  host.browserBack()
  assert.equal(nav.current, menu)
  assert.deepEqual(log, ['leave room', 'show guide', 'leave guide', 'show menu'])
  assert.equal(host.browserBack(), 'left the site')
})

test('Escape is Back', () => {
  const { host, log, nav } = setup()
  nav.push(screen('stickers', log))
  host.key('Escape')
  assert.equal(nav.depth, 0)
  assert.deepEqual(log, ['leave stickers', 'show menu'])
})

test('a game asks "Leave the game?" first; No and Back stay in the game, Yes goes to the menu', () => {
  const { host, log, nav, menu } = setup()
  let stage = 'play'
  const game = screen('game', log, {
    // In a round, Back pauses and pushes the question; else Back leaves
    back: () => {
      if (stage !== 'play' && stage !== 'paused') return false
      stage = 'paused'
      nav.push(screen('leave-game', log, { back: () => { stage = 'play' } }))
      return true
    }
  })
  nav.push(game)

  // Browser Back during play: the game stays, paused, with the question on top
  host.browserBack()
  assert.equal(nav.current.name, 'leave-game')
  assert.equal(stage, 'paused')
  // ...and the history has an entry again for the next browser Back
  assert.equal(host.index, 2)

  // Back again is No: the round goes on
  host.browserBack()
  assert.equal(nav.current, game)
  assert.equal(stage, 'play')
  assert.equal(host.index, 1)

  // The Back button asks again; Yes goes to the menu without asking more
  nav.back()
  assert.equal(nav.current.name, 'leave-game')
  log.length = 0
  nav.home()
  assert.equal(nav.current, menu)
  assert.deepEqual(log, ['leave leave-game', 'leave game', 'show menu'])
  host.flush()
  assert.equal(host.index, 0)

  // On the game-over panel, Back goes straight to the menu
  nav.push(game)
  stage = 'over'
  nav.back()
  assert.equal(nav.current, menu)
})

test('a push while a history.go() is on its way waits for it', () => {
  const { host, log, nav, menu } = setup()
  const game = screen('game', log)
  const picker = screen('picker', log)
  nav.push(game)
  nav.push(picker)
  // "Start another game" from the game list: home, then a new game at once
  nav.home()
  const next = screen('next game', log)
  nav.push(next)
  assert.equal(host.index, 2, 'nothing moves before the go(-2) arrives')
  host.flush()
  assert.equal(host.index, 1)
  assert.equal(host.length, 2, 'the forward entries are gone')
  assert.equal(nav.current, next)

  host.browserBack()
  assert.equal(nav.current, menu)
})

test('close() closes a screen and the screens above it; nothing when it is not open', () => {
  const { host, log, nav } = setup()
  const game = screen('game', log)
  const shop = screen('shop', log)
  nav.push(game)
  nav.push(shop)
  nav.close(shop)
  assert.equal(nav.current, game)
  assert.deepEqual(log, ['leave shop', 'show game'])
  nav.close(shop)
  assert.equal(nav.current, game)
  host.flush()
  assert.equal(host.index, 1)
})

test('the browser Forward button cannot open a closed screen again', () => {
  const { host, log, nav, menu } = setup()
  nav.push(screen('guide', log))
  host.browserBack()
  host.browserForward()
  host.flush()
  assert.equal(nav.current, menu)
  assert.equal(host.index, 0)
})

test('a reload starts on the menu and goes back to the first history entry', () => {
  const host = fakeHost({ navDepth: 0 })
  host.history.pushState({ navDepth: 1 })
  host.history.pushState({ navDepth: 2 })
  const nav = new Nav()
  const changes = []
  nav.start(host, { name: 'menu' }, (s) => changes.push(s.name))
  assert.equal(nav.depth, 0)
  assert.deepEqual(changes, ['menu'])
  host.flush()
  assert.equal(host.index, 0)
  nav.push({ name: 'guide' })
  assert.equal(host.index, 1)
  assert.equal(host.length, 2)
})

test('onChange reports the top screen after each change', () => {
  const host = fakeHost()
  const nav = new Nav()
  const changes = []
  nav.start(host, { name: 'menu' }, (s) => changes.push(s.name))
  nav.push({ name: 'profiles' })
  nav.push({ name: 'profile-edit' })
  nav.back()
  nav.home()
  assert.deepEqual(changes, ['menu', 'profiles', 'profile-edit', 'profiles', 'menu'])
})

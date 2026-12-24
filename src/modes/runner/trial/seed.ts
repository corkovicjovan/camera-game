// This module runs only on metro.html, before RunnerState captures Math.random and before
// player.ts reads the page-only avatar overrides. Never change the game's saved settings.
const url = new URL(location.href)
url.searchParams.set('display', 'avatar')
url.searchParams.set('costume', 'none')
history.replaceState(null, '', url)

let state = 1
export function seed(frame: number) {
  state = 76143 + frame
}
Math.random = () => (state = state * 16807 % 2147483647) / 2147483647

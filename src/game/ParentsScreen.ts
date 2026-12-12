import { parentsText as t, type ParentsKey } from '../i18n/parents'

/**
 * The "For parents" screen, from Settings: what the game does with the camera and the data.
 * It and its text (i18n/parents) are a chunk of their own: the menu does not download them.
 * Each line states only what the code does; change a line when the code changes:
 * - camera: CameraManager asks for video only (`audio: false`); pose/ and segmentation/ run
 *   the models in the browser (MediaPipe WASM), and no code sends or saves a frame.
 * - downloads: every request gets a file of the game's own origin (code, art, music, voice, the
 *   MediaPipe WASM in /mediapipe/ and the models in /models/). netlify.toml blocks requests to
 *   other sites, and scripts/privacy-check.mjs fails the build on such a URL (PRIVACY.md).
 * - saved: localStorage only (settings, level, scores, stickers, profiles in game/profiles).
 * - toy: the Toy Hero cut-out lives in game/toyBox (memory only); nothing writes it to storage,
 *   and `forgetOnLeave` drops it on `pagehide`.
 * - shirts: the clothes masks of "Paint my shirt" and "Team shirts" live in the vision worker
 *   and segmentation/ClothesPainter (memory only); the camera closing clears them.
 */

/** The code of the game, for the link. */
export const REPO_URL = 'https://github.com/corkovicjovan/camera-game'

const LINES: readonly [icon: string, key: ParentsKey][] = [
  ['🎁', 'parents.free'],
  ['📷', 'parents.camera'],
  ['🚫', 'parents.noRecording'],
  ['👕', 'parents.shirts'],
  ['🧸', 'parents.toy'],
  ['🙈', 'parents.noTracking'],
  ['💾', 'parents.saved'],
  ['⬇️', 'parents.downloads'],
  ['🔓', 'parents.openSource']
]

/** The screen, in the language of the screen; the shell's Back button closes it. */
export function parentsHtml(): string {
  return `
    <div class="settings parents">
      <header class="settings-head">
        <h1 class="title settings-title">${t('parents.title')}</h1>
      </header>
      <section class="settings-section parents-card">
        <ul class="parents-list">
          ${LINES.map(([icon, key]) => `<li><span class="settings-icon" aria-hidden="true">${icon}</span><span>${t(key)}</span></li>`).join('')}
        </ul>
        <a class="settings-pick parents-link" href="${REPO_URL}" target="_blank" rel="noopener" data-dwell>
          <span class="settings-icon" aria-hidden="true">💻</span>${t('parents.source')}</a>
      </section>
    </div>
  `
}

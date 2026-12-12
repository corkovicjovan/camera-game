import { t, type ShellKey } from '../i18n'
import { BlurNotice } from './controls'

/** Time the note stays on the screen. */
const NOTE_MS = 9000

type BlurSystem = 'ios' | 'mac' | 'windows' | 'other'

const STEPS: Record<BlurSystem, ShellKey> = {
  ios: 'camera.blurOff.ios',
  mac: 'camera.blurOff.mac',
  windows: 'camera.blurOff.windows',
  other: 'camera.blurOff.other'
}

/** Where the blur comes from: iPhone and iPad camera effects, macOS, Windows Studio Effects. */
function blurSystem(): BlurSystem {
  const agent = navigator.userAgent
  // iPadOS reports a Mac; a Mac has no touch screen
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Macintosh/.test(agent)) return 'mac'
  if (/Windows/.test(agent)) return 'windows'
  return 'other'
}

/**
 * A short note at the top of the screen: the OS blurs the background of the camera picture,
 * and tracking works better with the effect off. It never blocks play: it takes no taps and
 * goes away by itself. Uses the look of the welcome note (`.toast` in styles.css).
 */
function showBlurNote(): void {
  const note = document.createElement('div')
  note.className = 'toast'
  note.setAttribute('role', 'status')
  // Two lines of text: a rounded box, not a pill, and below the welcome note
  note.style.cssText = 'top:calc(88px + var(--sat));border-radius:24px;font-size:calc(clamp(16px,3vw,22px) * var(--text))'
  note.textContent = `${t('camera.blurNote')} ${t(STEPS[blurSystem()])}`
  ;(document.getElementById('app') ?? document.body).appendChild(note)
  requestAnimationFrame(() => note.classList.add('visible'))
  setTimeout(() => {
    note.classList.remove('visible')
    setTimeout(() => note.remove(), 400)
  }, NOTE_MS)
}

/** The blur note of the page: it shows once, at the first camera start with the blur on. */
export const blurNotice = new BlurNotice(showBlurNote)

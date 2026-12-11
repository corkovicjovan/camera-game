import { t, type ShellKey } from '../i18n'
import type { Tour } from './tour'

/**
 * The tour of the app: how to set up, pick a game, play hands-free, go back and find the
 * settings. The Help button in the bar of the menu opens it, and it opens by itself on the
 * first visit. The screen text is in src/i18n (`tour.app.*`); `say` is the English voice line.
 */
export const APP_TOUR: Tour<ShellKey> = {
  id: 'app',
  t,
  steps: [
    {
      text: 'tour.app.place',
      say: 'Stand the phone or laptop up at waist height, then take two big steps back.',
      target: '.overlay.menu .tip-button, .overlay.menu .tip',
      demo: { art: 'screens/onboarding-phone.webp', icon: '📱' }
    },
    {
      text: 'tour.app.pick',
      say: 'Tap a poster to pick a game.',
      target: '.shelf:first-child .mode-card:first-child'
    },
    {
      text: 'tour.app.hands',
      say: 'In a game, hold one hand still on a button to press it, and put both hands up to play again.',
      demo: { poses: ['reach-r', 'hands-up'] }
    },
    {
      text: 'tour.app.back',
      say: 'Tap Back, or the Back button of the browser, to go back or to leave a game.',
      target: '.back-button'
    },
    {
      text: 'tour.app.gear',
      say: 'During a game, tap the gear or hold your hand on it to pause and change quick settings.',
      demo: { art: 'settings/quick-button.webp', icon: '⚙️' }
    },
    {
      text: 'tour.app.settings',
      say: 'In Settings, pick Camera, Shadow or Avatar, and change the sound, the camera, how hard the games are, and which games show.',
      target: '.bar .settings-button'
    },
    {
      text: 'tour.app.player',
      say: 'Tap your name to change the player, and the star to see your stickers.',
      target: '.bar .profile-button, .bar .stickers-button'
    },
    {
      text: 'tour.app.daily',
      say: 'Play today’s challenge to win a gold sticker.',
      target: '.daily-card'
    },
    {
      text: 'tour.app.help',
      say: 'Tap the question mark any time to see this again.',
      target: '.bar .help-button'
    }
  ]
}

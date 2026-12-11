import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Magic Playroom: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'playroom',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'playroom.goal', say: 'Snow, leaves and bubbles play with you.', demo: { art: 'cards/playroom.webp', icon: '❄️' } },
    { text: 'playroom.move', say: 'Wiggle, wave and shake your whole body!', demo: { poses: ['disco-l', 'disco-r'] } },
    { text: 'playroom.tip', say: 'Put both hands up for a new place.', demo: { poses: ['hands-up'] } }
  ]
}

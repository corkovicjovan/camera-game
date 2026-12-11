import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Super Slice: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'slice',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'slice.goal', say: 'Slice the flying fruit with your hands.', demo: { art: 'cards/slice.webp', icon: '🍉' } },
    { text: 'slice.move', say: 'Swipe fast, like a sword!', demo: { poses: ['disco-r', 'disco-l'] } },
    { text: 'slice.tip', say: 'Do not touch the bombs!', demo: { icons: ['💣', '🚫'] } }
  ]
}

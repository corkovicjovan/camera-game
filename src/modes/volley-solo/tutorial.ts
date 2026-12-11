import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Keep It Up: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'volley-solo',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'volley-solo.goal', say: 'Keep the beach ball up in the air.', demo: { art: 'cards/volley-solo.webp', icon: '🏐' } },
    { text: 'volley-solo.move', say: 'Bump it up with your hands or your head.', demo: { poses: ['hands-up', 'reach-r'] } },
    { text: 'volley-solo.tip', say: 'Do not let it land in the sand!', demo: { icons: ['🏖️', '🚫'] } }
  ]
}

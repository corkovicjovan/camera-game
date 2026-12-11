import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Beach Volley: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'volley',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'volley.goal', say: 'Bump the ball over the net to your friend’s side.', demo: { art: 'cards/volley.webp', icon: '🏐' } },
    { text: 'volley.move', say: 'Bump it up with your hands or your head.', demo: { poses: ['hands-up', 'reach-r'] } },
    { text: 'volley.tip', say: 'If it lands on your side, your friend gets a point.', demo: { icons: ['🏐', '⭐'] } }
  ]
}

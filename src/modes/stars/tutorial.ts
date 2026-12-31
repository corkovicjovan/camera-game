import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Catch the Stars: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'stars',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'stars.goal', say: 'Catch the falling stars and hearts with your body.', demo: { art: 'cards/stars.webp', icon: '⭐' } },
    { text: 'stars.reach', say: 'Reach out with your hands, or use your head.', demo: { poses: ['reach-l', 'reach-r'] } },
    {
      text: 'stars.move', say: 'Step left and right to get under them.', demo: { poses: ['step-l', 'step-r'] },
      seated: { text: 'stars.move.seated', say: 'Lean left and right to get under them.', demo: { poses: ['lean-l', 'lean-r'] } }
    },
    { text: 'stars.tip', say: 'Dodge the storm clouds and the red Xs.', demo: { icons: ['⛈️', '❌'] } }
  ]
}

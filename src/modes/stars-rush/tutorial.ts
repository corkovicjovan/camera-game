import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Star Rush: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'stars-rush',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'stars-rush.goal', say: 'Catch as many stars as you can in 90 seconds.', demo: { art: 'cards/stars-rush.webp', icon: '🌟' } },
    { text: 'stars-rush.reach', say: 'Reach out with your hands, or use your head.', demo: { poses: ['reach-l', 'reach-r'] } },
    {
      text: 'stars-rush.move', say: 'Step left and right to get under them.', demo: { poses: ['step-l', 'step-r'] },
      seated: { text: 'stars-rush.move.seated', say: 'Lean left and right to get under them.', demo: { poses: ['lean-l', 'lean-r'] } }
    },
    { text: 'stars-rush.tip', say: 'When the clock turns red, hurry up!', demo: { icons: ['⏱️', '🔴'] } }
  ]
}

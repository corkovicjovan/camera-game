import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Metro Dash: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'runner',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'runner.goal', say: 'Run along the train tracks and collect coins.', demo: { art: 'cards/runner.webp', icon: '🚇' } },
    { text: 'runner.move', say: 'Step left or right to change lanes.', demo: { poses: ['step-l', 'step-r'] } },
    { text: 'runner.tip', say: 'Jump over hurdles and squat under bars.', demo: { poses: ['star', 'squat'] } }
  ]
}

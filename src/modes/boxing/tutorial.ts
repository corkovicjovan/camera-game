import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Robot Boxing: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'boxing',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'boxing.goal', say: 'Punch the glowing spots on the robot.', demo: { art: 'cards/boxing.webp', icon: '🥊' } },
    { text: 'boxing.move', say: 'Punch with one hand, then the other.', demo: { poses: ['punch-l', 'punch-r'] } },
    { text: 'boxing.tip', say: 'When the robot swings, block or lean away.', demo: { poses: ['block', 'step-l'] } }
  ]
}

import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Goalie: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'goalie',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'goalie.goal', say: 'Stop the balls before they reach the goal.', demo: { art: 'cards/goalie.webp', icon: '⚽' } },
    { text: 'goalie.move', say: 'Put a hand, your head or your body on the ring.', demo: { poses: ['reach-l', 'reach-r'] } },
    {
      text: 'goalie.tip', say: 'Some balls go far, so take a big step!', demo: { poses: ['step-l', 'step-r'] },
      seated: { text: 'goalie.tip.seated', say: 'Some balls go wide, so reach out far!', demo: { poses: ['reach-l', 'reach-r'] } }
    }
  ]
}

import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Bowling Party: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'bowling',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'bowling.goal', say: 'Take turns, and knock down all the pins.', demo: { art: 'cards/bowling.webp', icon: '🎳' } },
    {
      text: 'bowling.move', say: 'Step left or right to aim.', demo: { poses: ['step-l', 'step-r'] },
      seated: { text: 'bowling.move.seated', say: 'Lean left or right to aim.', demo: { poses: ['lean-l', 'lean-r'] } }
    },
    { text: 'bowling.tip', say: 'Swing your arm back and forward to roll.', demo: { poses: ['swing-back', 'swing-low'] } }
  ]
}

import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Solo Bowling: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'bowling-solo',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'bowling-solo.goal', say: 'Roll the ball and knock down all the pins.', demo: { art: 'cards/bowling-solo.webp', icon: '🎳' } },
    {
      text: 'bowling-solo.move', say: 'Step left or right to aim.', demo: { poses: ['step-l', 'step-r'] },
      seated: { text: 'bowling-solo.move.seated', say: 'Lean left or right to aim.', demo: { poses: ['lean-l', 'lean-r'] } }
    },
    { text: 'bowling-solo.tip', say: 'Swing your arm back and forward to roll.', demo: { poses: ['swing-back', 'swing-low'] } }
  ]
}

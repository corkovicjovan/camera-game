import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Feed the Monster: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'feedmonster',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'feedmonster.goal', say: 'The monster is hungry!', demo: { icons: ['👾', '😋'] } },
    { text: 'feedmonster.move', say: 'Hold a banana, an apple or an orange up to its mouth.', demo: { icons: ['🍌', '🍎', '🍊'] } },
    { text: 'feedmonster.tip', say: 'The monster eats just for pretend. You keep the fruit!', demo: { icons: ['👾', '🍌'] } }
  ]
}

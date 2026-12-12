import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Body Bop: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'bodybop',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'bodybop.goal', say: 'Pop the bubbles with the body part they show.', demo: { art: 'cards/bodybop.webp', icon: '🫧' } },
    {
      text: 'bodybop.move', say: 'Listen: hand, head, elbow, knee or foot!', demo: { poses: ['reach-r', 'flamingo-l'] },
      seated: { text: 'bodybop.move.seated', say: 'Listen: hand, head or elbow!', demo: { poses: ['reach-r', 'head'] } }
    },
    { text: 'bodybop.tip', say: 'Pop many in a row for double points.', demo: { icons: ['🫧', '✨'] } }
  ]
}

import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Shape Wall: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'shapewall',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'shapewall.goal', say: 'A wall with a hole comes toward you.', demo: { art: 'objects/wall-panel.webp', icon: '🧱' } },
    {
      text: 'shapewall.move', say: 'Make the same shape with your body to fit through.', demo: { poses: ['t-pose', 'flamingo-l'] },
      seated: { text: 'shapewall.move.seated', say: 'Make the same shape with your arms to fit through.', demo: { poses: ['t-pose', 'hands-up'] } }
    },
    { text: 'shapewall.tip', say: 'Parts that turn green fit, so fix the rest.', demo: { icons: ['🟢', '👍'] } }
  ]
}

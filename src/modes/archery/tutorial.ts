import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Bow Hero: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'archery',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'archery.goal', say: 'Shoot arrows at the targets and balloons.', demo: { art: 'cards/archery.webp', icon: '🏹' } },
    { text: 'archery.move', say: 'Hold one arm out, and pull the other hand back to your cheek.', demo: { poses: ['draw-bow'] } },
    { text: 'archery.tip', say: 'Hold still, then let go to shoot!', demo: { poses: ['draw-bow', 't-pose'] } }
  ]
}

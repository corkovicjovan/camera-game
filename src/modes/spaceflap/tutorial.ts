import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Space Flap: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'spaceflap',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'spaceflap.goal', say: 'Fly the space bird and catch the stars.', demo: { art: 'objects/flap-bird.webp', icon: '🐦' } },
    { text: 'spaceflap.move', say: 'Flap your arms down to fly up.', demo: { poses: ['t-pose'] } },
    { text: 'spaceflap.tip', say: 'Lean to the side to steer.', demo: { poses: ['airplane-l', 'airplane-r'] } }
  ]
}

import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Space Flap: Puff: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'spaceflap-puff',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'spaceflap-puff.goal', say: 'Fly the space bird and catch the stars.', demo: { art: 'objects/flap-bird.webp', icon: '🐦' } },
    { text: 'spaceflap-puff.move', say: 'Puff your cheeks to fly up. Keep them puffed to glide.', demo: { icons: ['😐', '🐡'] } },
    { text: 'spaceflap-puff.tip', say: 'Lean to the side to steer.', demo: { poses: ['airplane-l', 'airplane-r'] } }
  ]
}

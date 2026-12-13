import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Toy Hero: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'toyhero',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'toyhero.goal', say: 'Bring your favorite toy. It becomes a game hero!', demo: { art: 'cards/toyhero.webp', icon: '🧸' } },
    { text: 'toyhero.move', say: 'Hold your toy up high and keep still.', demo: { poses: ['reach-r'] } },
    { text: 'toyhero.tip', say: 'Keep your toy, and it flies in Space Flap!', demo: { art: 'objects/flap-bird.webp', icon: '🚀' } }
  ]
}

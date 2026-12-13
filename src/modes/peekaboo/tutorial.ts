import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Peekaboo: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'peekaboo',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'peekaboo.goal', say: 'Hide your face behind your hands.', demo: { art: 'cards/peekaboo.webp', icon: '🙈' } },
    { text: 'peekaboo.move', say: 'Then open your hands and say peekaboo!', demo: { icons: ['🙈', '😀'] } },
    { text: 'peekaboo.tip', say: 'A friend can play too. The chick finds you one by one.', demo: { icons: ['🐥', '👫'] } }
  ]
}

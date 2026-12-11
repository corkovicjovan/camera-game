import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Sprint Race: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'race',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'race.goal', say: 'Race your friend to the finish line.', demo: { art: 'cards/race.webp', icon: '🏁' } },
    { text: 'race.move', say: 'Run on the spot, and lift your knees high.', demo: { poses: ['flamingo-l', 'flamingo-r'] } },
    { text: 'race.tip', say: 'Jump over the hurdles!', demo: { poses: ['star'] } }
  ]
}

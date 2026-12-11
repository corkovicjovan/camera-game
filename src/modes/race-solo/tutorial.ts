import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Race the Clock: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'race-solo',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'race-solo.goal', say: 'Run 100 meters as fast as you can.', demo: { art: 'cards/race-solo.webp', icon: '⏱️' } },
    { text: 'race-solo.move', say: 'Run on the spot, and lift your knees high.', demo: { poses: ['flamingo-l', 'flamingo-r'] } },
    { text: 'race-solo.tip', say: 'Jump over the hurdles!', demo: { poses: ['star'] } }
  ]
}

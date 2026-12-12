import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Race the Clock: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'race-solo',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'race-solo.goal', say: 'Run 100 meters as fast as you can.', demo: { art: 'cards/race-solo.webp', icon: '⏱️' } },
    {
      text: 'race-solo.move', say: 'Run on the spot, and lift your knees high.', demo: { poses: ['flamingo-l', 'flamingo-r'] },
      seated: { text: 'race-solo.move.seated', say: 'Pump your arms fast to run.', demo: { poses: ['pump-l', 'pump-r'] } }
    },
    {
      text: 'race-solo.tip', say: 'Jump over the hurdles!', demo: { poses: ['star'] },
      seated: { text: 'race-solo.tip.seated', say: 'Put both hands up to jump the hurdles!', demo: { poses: ['hands-up'] } }
    }
  ]
}

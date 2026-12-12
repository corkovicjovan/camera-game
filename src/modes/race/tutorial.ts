import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Sprint Race: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'race',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'race.goal', say: 'Race your friend to the finish line.', demo: { art: 'cards/race.webp', icon: '🏁' } },
    {
      text: 'race.move', say: 'Run on the spot, and lift your knees high.', demo: { poses: ['flamingo-l', 'flamingo-r'] },
      seated: { text: 'race.move.seated', say: 'Pump your arms fast to run.', demo: { poses: ['pump-l', 'pump-r'] } }
    },
    {
      text: 'race.tip', say: 'Jump over the hurdles!', demo: { poses: ['star'] },
      seated: { text: 'race.tip.seated', say: 'Put both hands up to jump the hurdles!', demo: { poses: ['hands-up'] } }
    }
  ]
}

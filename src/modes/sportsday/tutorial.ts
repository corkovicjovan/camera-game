import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Sports Day: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'sportsday',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'sportsday.goal', say: 'Win a medal in the long jump and the javelin.', demo: { art: 'objects/medal-gold.webp', icon: '🥇' } },
    {
      text: 'sportsday.move', say: 'Run on the spot as fast as you can.', demo: { poses: ['flamingo-l', 'flamingo-r'] },
      seated: { text: 'sportsday.move.seated', say: 'Pump your arms as fast as you can.', demo: { poses: ['pump-l', 'pump-r'] } }
    },
    {
      text: 'sportsday.tip', say: 'In the yellow zone, jump up or throw your arm up high.', demo: { poses: ['star', 'reach-r'] },
      seated: { text: 'sportsday.tip.seated', say: 'In the yellow zone, throw both hands up high.', demo: { poses: ['hands-up'] } }
    }
  ]
}

import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Dance Party: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'dance',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'dance.goal', say: 'Copy each move when its card reaches the ring.', demo: { art: 'cards/dance.webp', icon: '💃' } },
    {
      text: 'dance.move', say: 'Use your arms and legs, just like the dancer.', demo: { poses: ['hands-up', 'flamingo-l'] },
      seated: { text: 'dance.move.seated', say: 'Use your arms, just like the dancer.', demo: { poses: ['hands-up', 'disco-r'] } }
    },
    { text: 'dance.tip', say: 'Some moves are holds, so keep still!', demo: { poses: ['star'] } }
  ]
}

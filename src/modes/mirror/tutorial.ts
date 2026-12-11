import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Copy Cat: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'mirror',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'mirror.goal', say: 'Take turns: the leader strikes a pose.', demo: { poses: ['muscles', 'flamingo-r'] } },
    { text: 'mirror.move', say: 'The other player copies it, fast!', demo: { poses: ['muscles'] } },
    { text: 'mirror.tip', say: 'A bold pose gives the leader a bonus point.', demo: { poses: ['star'] } }
  ]
}

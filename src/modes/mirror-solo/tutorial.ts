import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Copy the Coach: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'mirror-solo',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'mirror-solo.goal', say: 'Watch the coach strike a pose.', demo: { poses: ['hero'] } },
    { text: 'mirror-solo.move', say: 'Then copy it before the time runs out.', demo: { poses: ['hero'] } },
    { text: 'mirror-solo.tip', say: 'A close copy gives more points.', demo: { icons: ['⭐', '⭐⭐', '⭐⭐⭐'] } }
  ]
}

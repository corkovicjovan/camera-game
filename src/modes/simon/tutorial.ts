import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Simon Says: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'simon',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'simon.goal', say: 'Simon says a move. Do it and hold it!', demo: { poses: ['hands-up', 'head'] } },
    { text: 'simon.move', say: 'Hold the move until you get a green tick.', demo: { poses: ['t-pose'] } },
    { text: 'simon.tip', say: 'If Simon did not say it, do not move!', demo: { icons: ['🤫', '🧍'] } }
  ]
}

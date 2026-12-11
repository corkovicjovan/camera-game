import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Balloon Pop: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'duel-solo',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'duel-solo.goal', say: 'Pop as many balloons as you can.', demo: { art: 'cards/duel-solo.webp', icon: '🎈' } },
    { text: 'duel-solo.move', say: 'Reach out with your hands, or use your head.', demo: { poses: ['reach-l', 'reach-r'] } },
    { text: 'duel-solo.tip', say: 'Stay away from the spiky balloon!', demo: { icons: ['⚠️', '🎈'] } }
  ]
}

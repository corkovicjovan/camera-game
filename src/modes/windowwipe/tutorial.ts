import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Window Wipe: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'windowwipe',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'windowwipe.goal', say: 'A picture hides behind the foggy window.', demo: { art: 'cards/windowwipe.webp', icon: '🪟' } },
    { text: 'windowwipe.move', say: 'Wipe with your hands in big circles.', demo: { poses: ['reach-l', 'reach-r'] } },
    { text: 'windowwipe.tip', say: 'A grown-up or a friend can wipe too.', demo: { icons: ['🧽', '🙌'] } }
  ]
}

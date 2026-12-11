import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Freeze Dance: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'freeze',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'freeze.goal', say: 'Dance while the music plays.', demo: { poses: ['disco-l', 'disco-r'] } },
    { text: 'freeze.move', say: 'When the music stops, freeze like a statue!', demo: { poses: ['star'] } },
    { text: 'freeze.tip', say: 'If you move in the freeze, you lose a heart.', demo: { icons: ['❤️', '💔'] } }
  ]
}

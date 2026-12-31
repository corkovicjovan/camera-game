import { currentLevel } from '../../game/level.ts'
import { LEVELS } from './levels.ts'
import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Balloon Battle: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'duel',
  t: tutorialText,
  auto: true,
  get steps() {
    return LEVELS.spiky[currentLevel] ? steps : steps.slice(0, 3)
  }
}

const steps: Tour<TutorialKey>['steps'] = [
  { text: 'duel.goal', say: 'Blue on the left, Pink on the right: pop the balloons on your side.', demo: { art: 'cards/duel.webp', icon: '🎈' } },
  { text: 'duel.move', say: 'Reach out with your hands, or use your head.', demo: { poses: ['reach-l', 'reach-r'] } },
  { text: 'duel.tip', say: 'Balloons in your own color give two points.', demo: { icons: ['🔵', '💗'] } },
  { text: 'duel.tip2', say: 'Stay away from the spiky balloon!', demo: { icons: ['⚠️', '🎈'] } }
]

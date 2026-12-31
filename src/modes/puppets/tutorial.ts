import { currentLevel } from '../../game/level.ts'
import { LEVELS } from './levels.ts'
import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Puppet Show: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'puppets',
  t: tutorialText,
  auto: true,
  get steps() {
    return LEVELS.socks[currentLevel] ? steps : steps.slice(0, 2)
  }
}

const steps: Tour<TutorialKey>['steps'] = [
  { text: 'puppets.goal', say: 'Your hands are puppets on a little stage.', demo: { art: 'cards/puppets.webp', icon: '🐉' } },
  { text: 'puppets.move', say: 'Open and close your hand to eat the snacks.', demo: { icons: ['🖐️', '✊'] } },
  { text: 'puppets.tip', say: 'Do not eat the stinky sock!', demo: { icons: ['🧦', '🤢'] } }
]

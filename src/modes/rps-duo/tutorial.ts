import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Rock Paper Scissors Duel: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'rps-duo',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'rps-duo.goal', say: 'Sit side by side: Blue on the left, Pink on the right.', demo: { art: 'cards/rps-duo.webp', icon: '✊' } },
    { text: 'rps-duo.move', say: 'Make a fist for rock, a flat hand for paper, or two fingers for scissors.', demo: { icons: ['✊', '✋', '✌️'] } },
    { text: 'rps-duo.tip', say: 'The first to win three times wins the game.', demo: { icons: ['🥇', '✊'] } }
  ]
}

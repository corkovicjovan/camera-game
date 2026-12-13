import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Rock Paper Scissors: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'rps',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'rps.goal', say: 'Sit close and hold one hand up to the camera.', demo: { art: 'cards/rps.webp', icon: '✋' } },
    { text: 'rps.move', say: 'Make a fist for rock, a flat hand for paper, or two fingers for scissors.', demo: { icons: ['✊', '✋', '✌️'] } },
    { text: 'rps.tip', say: 'Rock breaks scissors, paper covers rock, scissors cut paper.', demo: { icons: ['✊', '✌️', '✋'] } }
  ]
}

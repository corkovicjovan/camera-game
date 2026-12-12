import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Show and Find: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'showfind',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'showfind.goal', say: 'Listen! The voice asks for a thing.', demo: { icons: ['👂', '🧸'] } },
    { text: 'showfind.move', say: 'Find it in the room and hold it up to the camera.', demo: { icons: ['🥤', '🙌'] } },
    { text: 'showfind.tip', say: 'Put your hand on the arrow to skip a thing.', demo: { icons: ['✋', '⏭️'] } }
  ]
}

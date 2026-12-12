import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Funny Faces: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'funnyfaces',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'funnyfaces.goal', say: 'Listen, and make the funny face.', demo: { icons: ['😮', '😁', '🐡'] } },
    { text: 'funnyfaces.move', say: 'Hold the face for a moment to get a star.', demo: { icons: ['😝', '⭐'] } },
    { text: 'funnyfaces.tip', say: 'Look at the camera, so it sees your face. A friend can play too!', demo: { icons: ['🙂', '👫'] } }
  ]
}

import type { Tour } from '../../game/tour.ts'
import { tutorialText, type TutorialKey } from '../../i18n/tutorials.ts'

/** The tutorial of Beat Blocks: see "Game Tutorials" in README.md. */
export const TUTORIAL: Tour<TutorialKey> = {
  id: 'beatblocks',
  t: tutorialText,
  auto: true,
  steps: [
    { text: 'beatblocks.goal', say: 'Cut the blocks on the beat of the music.', demo: { art: 'cards/beatblocks.webp', icon: '🎵' } },
    { text: 'beatblocks.move', say: 'Blue circles with your left hand, pink triangles with your right.', demo: { poses: ['reach-l', 'reach-r'] } },
    { text: 'beatblocks.tip', say: 'Swipe the way the arrow points.', demo: { icons: ['⬇️', '⬆️', '⬅️', '➡️'] } }
  ]
}

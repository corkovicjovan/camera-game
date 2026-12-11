import type { TutorialKey } from '../i18n/tutorials'
import type { Tour } from './tour'

/**
 * The tutorial of each game: src/modes/<id>/tutorial.ts. Each one becomes a small file of its
 * own (with the shared text table), downloaded when the game starts, like the game code.
 */
const TUTORIALS = import.meta.glob<Tour<TutorialKey>>('../modes/*/tutorial.ts', { import: 'TUTORIAL' })

/** The tutorial of a game; null for a game without one, or when the file cannot load. */
export function loadTutorial(id: string): Promise<Tour<TutorialKey> | null> {
  const load = TUTORIALS[`../modes/${id}/tutorial.ts`]
  return load ? load().catch(() => null) : Promise.resolve(null)
}

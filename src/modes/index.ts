import type { ModeDefinition, ModeInfo } from './types'

// The menu cards: every game folder with a meta.ts, loaded with the menu (a few kB)
const INFOS = import.meta.glob<ModeInfo>('./*/meta.ts', { eager: true, import: 'meta' })
// The game code: each index.ts and what only it imports become a file of their own,
// downloaded and run when the game starts
const CODE = import.meta.glob<ModeDefinition>('./*/index.ts', { import: 'mode' })

const loaders = new Map<string, () => Promise<ModeDefinition>>()

/** Every game, in menu order. */
export const MODES: ModeInfo[] = Object.entries(INFOS).map(([path, info]) => {
  const folder = path.slice(2, path.indexOf('/', 2))
  const load = CODE[`./${folder}/index.ts`]
  if (info.id !== folder || !load) throw new Error(`src/modes/${folder}: meta.ts needs id '${folder}' and an index.ts next to it`)
  loaders.set(info.id, load)
  return info
}).sort((a, b) => a.order - b.order)

/**
 * Loads the code of a game. It rejects when the file cannot load, for example offline
 * without a cache, or after a deploy that removed the old file.
 */
export function loadMode(info: ModeInfo): Promise<ModeDefinition> {
  return loaders.get(info.id)!()
}

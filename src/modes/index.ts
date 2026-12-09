import type { ModeDefinition } from './types'

/** Every game folder with an index.ts that exports `mode`, in menu order. */
export const MODES: ModeDefinition[] = Object.values(
  import.meta.glob<ModeDefinition>('./*/index.ts', { eager: true, import: 'mode' })
).sort((a, b) => a.order - b.order)

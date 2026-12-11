import type { VoiceClip } from './voiceLines.generated'

/** Recorded clips by line key, as in voiceLines.generated.ts. */
export type VoiceLines = Readonly<Record<string, readonly VoiceClip[]>>

interface LineIndex {
  exact: Map<string, readonly VoiceClip[]>
  /** Keys with {n}: "great dodging: {n} saves" matches "great dodging: 4 saves". */
  patterns: { match: RegExp; clips: readonly VoiceClip[] }[]
}

const indexes = new WeakMap<VoiceLines, LineIndex>()

/**
 * The lookup key of a text: lower case, curly quotes made straight, and no end . ! or ?.
 * normalize_key in scripts/voice/generate.py must give the same result.
 */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '')
}

function indexOf(lines: VoiceLines): LineIndex {
  let index = indexes.get(lines)
  if (index) return index
  index = { exact: new Map(), patterns: [] }
  for (const [key, clips] of Object.entries(lines)) {
    if (key.includes('{n}')) {
      const source = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{n\\\}/g, '\\d+')
      index.patterns.push({ match: new RegExp(`^${source}$`), clips })
    } else {
      index.exact.set(key, clips)
    }
  }
  indexes.set(lines, index)
  return index
}

function lookup(index: LineIndex, text: string): readonly VoiceClip[] | null {
  const key = normalize(text)
  return index.exact.get(key) ?? index.patterns.find((p) => p.match.test(key))?.clips ?? null
}

/**
 * The clips to play for a text, in order: one group of variants per part. The whole text is
 * tried first. Else the text is cut into sentences, and each part is the longest run of
 * sentences that has a recording ("Game over. Great try!" is "Game over" + "Great try!").
 * Null when a part has no recording.
 */
export function findClips(text: string, lines: VoiceLines): (readonly VoiceClip[])[] | null {
  const index = indexOf(lines)
  const whole = lookup(index, text)
  if (whole) return [whole]
  const sentences = text.match(/[^.!?]+[.!?]*/g) ?? []
  const parts: (readonly VoiceClip[])[] = []
  for (let start = 0; start < sentences.length;) {
    let end = sentences.length
    let clips: readonly VoiceClip[] | null = null
    while (end > start && !(clips = lookup(index, sentences.slice(start, end).join(' ')))) end--
    if (!clips) return null
    parts.push(clips)
    start = end
  }
  return parts.length > 0 ? parts : null
}

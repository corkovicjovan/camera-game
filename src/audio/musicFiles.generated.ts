// Made by scripts/music/build.mjs from scripts/music/tracks.mjs. Do not edit.

/** One recorded loop: the file in public/, and the loop points in seconds. */
export interface MusicFile {
  readonly file: string
  readonly loopStart: number
  readonly loopEnd: number
}

export const MUSIC_FILES = {
  menu: { file: 'music/menu.6c2b9a5c.mp3', loopStart: 0.25, loopEnd: 52.250000 },
  calm: { file: 'music/calm.d6305614.mp3', loopStart: 0.25, loopEnd: 38.650000 },
  upbeat: { file: 'music/upbeat.2852c42c.mp3', loopStart: 0.25, loopEnd: 64.250000 },
  dance: { file: 'music/dance.0b65e260.mp3', loopStart: 0.25, loopEnd: 44.557596 },
  sports: { file: 'music/sports.0b5a48d5.mp3', loopStart: 0.25, loopEnd: 32.250000 },
  final: { file: 'music/final.415073b9.mp3', loopStart: 0.25, loopEnd: 35.942222 },
  space: { file: 'music/space.09b6beab.mp3', loopStart: 0.25, loopEnd: 44.387937 },
  underwater: { file: 'music/underwater.c18d8f34.mp3', loopStart: 0.25, loopEnd: 78.811066 },
  win: { file: 'music/win.2a3f9a20.mp3', loopStart: 0.25, loopEnd: 53.582993 }
} as const satisfies Record<string, MusicFile>

/** A recorded loop, by its mood. */
export type MusicTrack = keyof typeof MUSIC_FILES

/** Short recorded win sounds. */
export const WIN_JINGLES: readonly string[] = [
  'music/jingle-nes00.ff162569.mp3',
  'music/jingle-nes13.25124e12.mp3',
  'music/jingle-pizzi03.d1ef6c86.mp3',
  'music/jingle-pizzi07.fe029001.mp3',
  'music/jingle-steel07.f6c95fa4.mp3'
]

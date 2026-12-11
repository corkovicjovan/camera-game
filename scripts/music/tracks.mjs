// The music of the game: one entry per file in public/music. scripts/music/build.mjs makes the
// files from the downloaded sources, and writes MUSIC-CREDITS.md and
// src/audio/musicFiles.generated.ts from this list.
//
// Times are in samples at 44100 Hz, after the source is decoded to mono at 44100 Hz (and after
// `filter`, when a track has one). How the loop points were found:
//
// - A loop that the author made to loop (the whole file, or the file and a short ring-out at
//   its end): `tail`. The loop is `length` samples from `start`; the sound after the loop end
//   (the ring-out of the last notes) is added onto the loop start, so the notes ring on across
//   the seam. The length is a whole number of bars: the bar length comes from the repeats in
//   the music, and the beat grid at the end of the loop lines up with the grid at the start.
// - A loop cut from a longer piece: `repeat`. The music at start + length repeats the music at
//   start (found by comparing the sound spectrum of every pair of points 30 to 80 s apart, then
//   matched to the sample by cross-correlation). The loop is the music from start to
//   start + length; over the first `fade` samples it cross-fades from the repeat into the
//   start, so the seam continues the music that would come next.

/** The licenses that the repo takes, as SPDX IDs; PD is public domain. */
export const LICENSES = {
  'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  PD: 'https://creativecommons.org/publicdomain/mark/1.0/',
  'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/'
}

const RETRIEVED = '2026-12-11'
const POUPI = 'https://opengameart.org/content/poupis-incredible-adventures-full-album'

/** The loops. `slot` is the name the game uses (src/audio/music.ts). */
export const LOOPS = [
  {
    slot: 'menu', source: '01.mp3', sha256: '8b11e4bcd6b47cb12faaed873c36a4a518dc972e6d48b1bf99fc732da1c95897',
    title: 'Poupi’s Theme (track 02 of “Poupi’s incredible adventures”)', author: 'Komiku (Loyalty Freak Music)',
    license: 'CC0-1.0', url: POUPI,
    // A loop of 26 bars at 120 BPM: the whole file
    mode: 'tail', start: 0, length: 2293200
  },
  {
    slot: 'calm', source: '04.mp3', sha256: '9fa0b0e96860eace536fa36f4e9c2c1284db894a8df3cdaa19ddae429b1bfd42',
    title: 'Happy Lullaby (song17)', author: 'cynicmusic',
    license: 'CC0-1.0', url: 'https://opengameart.org/content/happy-lullaby-song17',
    // 16 bars at 100 BPM (38.4 s); the 1.1 s ring-out after them goes onto the loop start
    mode: 'tail', start: 0, length: 1693440
  },
  {
    slot: 'upbeat', source: '08.mp3', sha256: '5f3948419dc9b9f15ead808fa2d5da901efd1b806f4369fcd60f45c0501e07fc',
    title: 'Children’s March Theme', author: 'Cleyton Kauffman (https://soundcloud.com/cleytonkauffman)',
    license: 'CC0-1.0', url: 'https://opengameart.org/content/childrens-march-theme',
    // 24 bars at 90 BPM (64.0 s), after 1064 samples of silence at the file start
    mode: 'tail', start: 1064, length: 2822400
  },
  {
    slot: 'dance', source: '11.wav', sha256: 'f346c6be82bc498a5aafa01891c7d38db70741f5c9eddc3beb4bd03556233697',
    title: 'Bouncy Hamster Dancing (Menu Music?)', author: 'cynicmusic',
    license: 'CC0-1.0', url: 'https://opengameart.org/content/bouncy-hamster-dancing-menu-music',
    // The file fades out at its end, so the loop is cut from the middle: 24 bars at 130 BPM
    mode: 'repeat', start: 611622, length: 1953965, fade: 6615
  },
  {
    slot: 'sports', source: '14.ogg', sha256: '45b2d7d397c70f42483daa9ac6b95673a0b9dd59fa48166ce68aeccc011c096e',
    title: 'Beach Sports Theme (Loop)', author: 'Trex0n (Cal McEachern)',
    license: 'CC0-1.0', url: 'https://opengameart.org/content/beach-sports-theme-loop',
    // 16 bars at 120 BPM are 32.000 s, but the file is 31.979 s: its beats are on time, and
    // the loop would come back 21 ms early. Slowing it down by 0.066 % (1 cent lower) makes it
    // 32.000 s, so the beat goes on across the seam.
    filter: 'asetrate=44071,aresample=44100',
    mode: 'tail', start: 0, length: 1411200
  },
  {
    slot: 'final', source: '16.ogg', sha256: '3bfa7424d3a148f1482a44688b77eb9138a7cea6cff7474799f1329181ab3342',
    title: 'In the Hall of the Mountain King (Peer Gynt Suite No. 1)', author: 'Edvard Grieg, performed by the Czech National Symphony Orchestra (Musopen)',
    license: 'PD', url: 'https://commons.wikimedia.org/wiki/File:Musopen_-_In_the_Hall_Of_The_Mountain_King.ogg',
    // The piece gets faster to its end, so only its steady first part repeats: the theme
    // comes back after 35.69 s. An orchestra never plays a repeat the same, so the cross-fade
    // is long (0.4 s).
    mode: 'repeat', start: 577710, length: 1574027, fade: 17640
  },
  {
    slot: 'space', source: '18.mp3', sha256: 'ae5fd9d79be7062f117b6d9a51aad346d4f428749411d6328c6962bb187eef93',
    title: 'Space Bicycle (track 25 of “Poupi’s incredible adventures”)', author: 'Komiku (Loyalty Freak Music)',
    license: 'CC0-1.0', url: POUPI,
    // 16 bars at 87 BPM: the whole file
    mode: 'tail', start: 0, length: 1946483
  },
  {
    slot: 'underwater', source: '21.mp3', sha256: 'c2e7cb7a4c9bb350e12054001b78f53eccdee6411d91662a820d96201a0e4e97',
    title: 'Underwater Theme', author: 'Cleyton Kauffman (https://soundcloud.com/cleytonkauffman)',
    license: 'CC0-1.0', url: 'https://opengameart.org/content/underwater-theme',
    // The file plays its 78.56 s theme twice: one time through, from 15.7 s
    mode: 'repeat', start: 692370, length: 3464543, fade: 2205
  },
  {
    slot: 'win', source: '24.ogg', sha256: '5fbdda4198eccbc4ab2ce4543dd02bc393f9c59a6ccc54f06f608ce7267855f1',
    title: '8-Bit Victory Loop', author: 'Wolfgang_',
    license: 'CC0-1.0', url: 'https://opengameart.org/content/8-bit-victory-loop',
    // 40 bars at 180 BPM: the whole file
    mode: 'tail', start: 0, length: 2351985
  }
]

/** Short win sounds: 5 of the 85 jingles of the Kenney "Music Jingles" pack, with the SHA-256 of each source. */
const JINGLE_SOURCES = {
  NES00: '1010c9b566d6c090ff03a4aaaf7439e26eb4cc4f20373800d0b7e6a9057b795d',
  NES13: 'da3b3d2334dcd7713f06dd3c0af28e224d1df8ee8792d9907f5a77c1630807d7',
  PIZZI03: '88da900ec74a79fb845f2dcf2068383998833a9ee1b87a23f074924781af5700',
  PIZZI07: '91870588924e0e498c6eb8d4f4ccf8595c9e7dc51fb553797b551062e642ce7c',
  STEEL07: '206b5cb18870c1faa393047cb857eda28441b9682380c9eb5910119ea04c2ece'
}
export const JINGLES = Object.entries(JINGLE_SOURCES).map(([name, sha256]) => ({
  slot: `jingle-${name.toLowerCase()}`, source: `25-jingles_${name}.ogg`, sha256,
  title: `Music Jingles: jingles_${name}`, author: 'Kenney (www.kenney.nl)',
  license: 'CC0-1.0', url: 'https://kenney.nl/assets/music-jingles'
}))

export { RETRIEVED }

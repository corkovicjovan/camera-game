/**
 * Which music plays where: the one map from the menu and each game to a recorded loop
 * (public/music, made by scripts/music/build.mjs, credits in MUSIC-CREDITS.md).
 *
 * `null` keeps the music that AudioManager makes in code. The games that move on its beat
 * use it: Dance Party and Beat Blocks time their moves to its tempo, and Freeze Dance stops and
 * speeds it up each round. No recorded loop has a tempo that the code can follow.
 */
import type { MusicTrack } from './musicFiles.generated'

/** The menu and the screens around it (Settings, players, stickers). */
export const MENU_TRACK: MusicTrack = 'menu'

/** The loop of each game, by its mood; keyed by the game id (src/modes/<id>). */
export const GAME_TRACKS: Readonly<Record<string, MusicTrack | null>> = {
  // Beat games: the code-made music
  dance: null,
  beatblocks: null,
  freeze: null,
  // Calm: slow games and games for looking and posing
  playroom: 'calm',
  windowwipe: 'calm',
  peekaboo: 'calm',
  funnyfaces: 'calm',
  showfind: 'calm',
  feedmonster: 'calm',
  toyhero: 'calm',
  'mirror-solo': 'calm',
  mirror: 'calm',
  simon: 'calm',
  // Upbeat: a march for aiming, rolling and running games
  archery: 'upbeat',
  'bowling-solo': 'upbeat',
  bowling: 'upbeat',
  puppets: 'upbeat',
  rps: 'upbeat',
  'rps-duo': 'upbeat',
  runner: 'upbeat',
  shapewall: 'upbeat',
  // Dance: bouncy music for popping and slicing
  'duel-solo': 'dance',
  duel: 'dance',
  slice: 'dance',
  // Sports: ball games and races
  volley: 'sports',
  'volley-solo': 'sports',
  goalie: 'sports',
  race: 'sports',
  sportsday: 'sports',
  // Final round: games against the clock, and the boss fight
  'race-solo': 'final',
  'stars-rush': 'final',
  boxing: 'final',
  // Space: flying and the night sky
  spaceflap: 'space',
  'spaceflap-puff': 'space',
  stars: 'space',
  // Underwater: bubbles
  bodybop: 'underwater'
}

/** The loop of a game; a game that is not in the map gets the upbeat loop. */
export function gameTrack(id: string): MusicTrack | null {
  const track = GAME_TRACKS[id]
  return track === undefined ? 'upbeat' : track
}

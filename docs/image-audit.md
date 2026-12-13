# Image audit

Date: 2026-12-13. Branch `image-audit`, base `main` at `f5284a9`.

## How this audit was done

- Menu, Settings, sticker book, app tour, Player panel and the camera screens were opened in Chrome (dev server, 1100 px wide, sound muted). Every `img` on those screens was checked for `naturalWidth` 0, and the network list showed no failed art request. No broken image URL exists today.
- The Chrome that was available had the camera blocked, so no game could start. The in-game screens (intro and tutorial cards, play, result, Shadow and Avatar looks, Party, Toy Hero) were audited by reading the code: `src/modes/*/meta.ts`, `tutorial.ts`, `src/game/Game.ts`, `art.ts`, `SettingsScreen.ts`, `ToyScreen.ts`, `ParentsScreen.ts`, `menuGroups.ts` and the Metro Dash files. Rows from code reading say so.
- The art queue in `ART.md` was checked against the code. Result: all six cards named there (Jakov kaže = Simon Says, Rock Paper Scissors, RPS Duel, Peekaboo, Funny Faces, Space Flap: Puff) lacked art; only the Metro Dash props are in `ART.md` and the other card gaps were not queued anywhere. `scripts/art/assets.json` has no card entry for them either. The Metro Dash props (hurdle, bar, lamp, 3 trees) are still missing.

Status column: **done** = fixed in this branch with a new image.

## Broken or missing

No image URL is broken. These are the places where a picture is missing while the neighbours have one.

| # | Screen | File:line | What is missing | Suggested image | Priority | Status |
|---|---|---|---|---|---|---|
| 1 | Menu card, Simon Says | `src/modes/simon/meta.ts:14`, `src/game/art.ts` `CARDS` | No card picture. The card shows the plain `star` sprite. | `cards/simon` (toy kid with arms up, star above) | high | done |
| 2 | Menu card, Toy Hero | `src/modes/toyhero/meta.ts:7` | No card picture. Shows the same `star` sprite as Star Rush and Simon Says, so three cards look alike. | `cards/toyhero` (caped teddy on a hand) | high | done |
| 3 | Menu card, Space Flap: Puff | `src/modes/spaceflap-puff/meta.ts:7` | No card picture. Same `spaceflap-card` sprite as Space Flap, so two cards in a row are identical. | `cards/spaceflap-puff` (bird with puffed cheeks) | high | done |
| 4 | Menu card, Rock Paper Scissors | `src/modes/rps/meta.ts:7` | No card picture. Shows `boxing-robot-1`, which is the Robot Boxing picture. | `cards/rps` (rock, paper, scissors hands and a robot) | high | done |
| 5 | Menu card, RPS Duel | `src/modes/rps-duo/meta.ts:7` | No card picture. Shows `boxing-glove-player`, a boxing glove. | `cards/rps-duo` (blue fist and pink hand) | high | done |
| 6 | Menu card, Peekaboo | `src/modes/peekaboo/meta.ts:7` | No card picture. Shows the `mirror-cats` sprite, which is the Copy Cat picture. | `cards/peekaboo` (chick behind hands) | high | done |
| 7 | Menu card, Funny Faces | `src/modes/funnyfaces/meta.ts:7` | No card picture. Shows the `rr-pup` sprite (a pup), which also is in Window Wipe's card. Reads fine, but nothing shows a face game. | Pup pulling a funny face, or a row of 3 toy faces | medium | open (6-image limit) |
| 8 | Menu card, Show and Find | `src/modes/showfind/meta.ts:7` | No card. Shows `mirror-camera` sprite, also used by Solo Mirror's art. | A held-up toy and a magnifier | medium | open |
| 9 | Menu card, Feed the Monster | `src/modes/feedmonster/meta.ts:7` | No card. Shows the `slice-banana` sprite, a banana from Super Slice. No monster. | The monster with open mouth and a fruit | medium | open |
| 10 | Metro Dash, hurdle, duck bar, lamp post, 3 trees | `ART.md` "Metro Dash street", `scripts/art/assets.json:2121-2160`, `RunnerRenderer.ts:195` | The 6 props never got made (API 429). The game draws the Blender hurdle and bar, lamps in code, and the beach palm from the volley sprite. Buildings and trains have art, so the props look flat next to them. | `runner-hurdle`, `runner-bar`, `runner-lamp`, `runner-tree`, `runner-palm`, `runner-pine` as `billboard` cut-outs | medium | open |
| 11 | Camera permission screen (`askForCamera`) | `src/game/Game.ts:1229` | Showed `spriteUrl(mode.art)` even for games that have a card, so Boxing, Dance etc. showed the Blender sprite here and the card on the next screen. | Use `modeArt` (card picture, sprite as fallback) | medium | done (code change) |
| 12 | Two-player "who plays" picker | `src/game/Game.ts:1748` | Same: sprite instead of the card picture. | Use `modeArt` | medium | done (code change) |
| 13 | Tutorial first step: Rock Paper Scissors, RPS Duel, Peekaboo, Toy Hero | `src/modes/rps/tutorial.ts:10`, `rps-duo/tutorial.ts:10`, `peekaboo/tutorial.ts:10`, `toyhero/tutorial.ts:10` | Goal step shows a two-emoji flip book while 20 other games show their card picture. | Card picture with the old emoji as fallback | medium | done (code change) |

## Would improve

| # | Screen | File:line | What is missing | Suggested image | Priority |
|---|---|---|---|---|---|
| 14 | Tutorial steps of Funny Faces, Show and Find, Feed the Monster | `src/modes/funnyfaces/tutorial.ts:10-12`, `showfind/tutorial.ts`, `feedmonster/tutorial.ts` | Emoji flip books only (3 steps each) | The card pictures from rows 7-9 | medium |
| 15 | Tutorial steps `move` and `tip` of Rock Paper Scissors and RPS Duel | `rps/tutorial.ts:11-12`, `rps-duo/tutorial.ts:11-12` | Emoji for the three hand shapes | One picture of the three toy hands (can reuse `cards/rps`) | low |
| 16 | In-game RPS result circles | `src/modes/rps/RpsRenderer.ts:14,188` | Throws drawn as emoji text on canvas (✊ ✋ ✌️), which look different on each OS | 3 small toy-hand sprites (rock, paper, scissors) | medium |
| 17 | Settings section headers Language, Games, Play your way | `src/game/SettingsScreen.ts:44` (`SECTION_ICON`) | Emoji (🌐 🎮 ♿) while Look, Sound, Camera, Players have painted pictures | 3 matching `settings/section-*.webp` pictures | medium |
| 18 | Settings toggle rows (shirt, sound, music, voice, lite, room, filter, party, seated, calm, big text, parents) | `SettingsScreen.ts:70-245` | Emoji icons on every row | Small painted icons (low value, many files) | low |
| 19 | Player button and profile panel | `Game.ts:540`, `ProfilePanel.ts:35` | A plain blue dot and a ✏️ emoji. Settings, Help and Stickers buttons have gear, `?` and star. | A toy-face player icon, a pencil icon | low |
| 20 | Menu shelf headers and badges | `src/game/menuGroups.ts:20-28,78-99` | Emoji (⭐ 🎵 🏅 🚀 👫 🐣, age, player-count and body badges) | Painted shelf icons; badges are small, emoji is fine | low |
| 21 | Metro Dash menu: shop, arms, coins, no-hat tile | `src/modes/runner/RunnerMenu.ts:71,121-143` | 👕 🙌 🪙 emoji in buttons and prices. A coin sprite exists (`src/assets/sprites/coin.webp`). | Use the coin sprite for 🪙; a hat/shirt icon | medium |
| 22 | Sticker book empty slots and daily challenge | `src/game/stickers.ts:55`, `Game.ts:836` | A 🎈 emoji in the book slot, a ▶ glyph in the daily button | Balloon sprite (`balloon-pink.webp` exists), play icon | low |
| 23 | Toy My Toy screen | `src/game/ToyScreen.ts:71-93` | Emoji only (🧸 🗑️ ✅ ⬜) on a screen about the child's own toy | A toy picture, tick and cross icons | low |
| 24 | For parents screen | `src/game/ParentsScreen.ts:23-46` | 9 emoji rows (🎁 📷 🚫 👕 🧸 🙈 💾 🔓 💻), no pictures | `settings/section-camera.webp` at the top | low |
| 25 | Sound button in game | `src/game/Game.ts:631` | 🔊 / 🔇 emoji on the round button | Painted speaker icon, on and muted | low |

| 27 | Show and Find things | `src/modes/showfind/things.ts:16` | Some things use an emoji "sticker" because no sprite exists | Painted pictures of each thing | low |
| 28 | Level badges 👶 🧒 🧑 | `src/game/level.ts:16-18` | Emoji on the difficulty buttons in Settings | 3 toy-kid faces | low |
| 29 | Shape Wall menu card | `src/modes/shapewall/meta.ts` | Shows the Blender sprite by design (ART.md says so). Looks different from the other cards: a plain panel, no painted scene. | A painted card in the house style | low |
| 30 | Shadow and Avatar looks | `src/renderer/avatar.ts`, `art/avatars/robot` | Complete (robot with costumes). No gap found. Shadow mode is a flat silhouette by design. | none | none |
| 31 | Party mode and Toy Hero play screens | `src/vision/party.ts`, `src/modes/toyhero/ToyRenderer.ts` | Not opened in a browser (camera blocked). Code draws cut-outs of the child's toy and uses painted scenes for the background. No gap found by reading. | none | none |

## Not found

- No `img` with `naturalWidth` 0, no 404 for any file in `public/art/` on the menu, Settings, stickers, tour, camera screens.
- The offline and fallback path is in place: `Game.ts:1173` swaps a failed card picture for its sprite (`data-fallback`), so a missing file does not leave an empty hole.
- Art that does not match the house style: none seen. The Settings kid is a different character than the Simon kid only in clothes colors; the new Simon card reuses the same kid design on purpose.

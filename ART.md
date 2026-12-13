# Generated art

The app icon, the launch screens, the menu backgrounds, the game cards, the painted scenes and the avatar robot in `public/art/` are pictures that an AI image model made. A person made them once on a Mac and committed the files. The game never calls an image API, and the repository holds no API key.

The 3D objects in `src/assets/sprites/` are not in this group. Blender makes them, see "Game Art" in the README.

## Model and date

- Model: Gemini Nano Banana 3 (`gemini-nano-banana-3`), through the Gemini API `interactions` endpoint, API revision `2026-05-20`.
- Date: 2026-12-11.
- Price on that date (standard tier): 0.0336 USD for a 1K image and 0.0504 USD for a 2K image, plus 1.50 USD for each million input tokens and 7.50 USD for each million thinking tokens. Source: https://ai.google.dev/gemini-api/docs/pricing.
- The model gives transparent PNG files when the request sets `background: "transparent"`. So no background removal step is necessary for the objects and the avatar parts.
- Spend: 123 images for 6.99 USD in total. This includes the second menu background (7 images, 0.46 USD, see "Menu background"), the Settings pictures (8 images, 0.40 USD, stage `settings`), the 11 new game cards (13 images with 2 second tries, 0.69 USD, ids `card-windowwipe` to `card-duel-solo`), the new Metro Dash card (1 image, 0.05 USD, see "Metro Dash card") and the Metro Dash street (11 images, 0.53 USD, see "Metro Dash street").

## Files

| Folder | Files | Size | Content |
|---|---|---|---|
| `public/icons/`, `public/favicon.*` | 9 | 268 kB | App icon (PNG 192, 512), maskable icon, iOS icons (180, 167, 152), favicon (SVG, PNG 32, ICO 16/32/48) |
| `public/art/splash/` | 32 | 2.4 MB | iOS launch screens, 16 device sizes, portrait and landscape |
| `public/art/brand/` | 3 | 68 kB | Logo emblem, splash hero, loading hero |
| `public/art/menu/` | 2 | 122 kB | Menu background (toy theater stage), landscape and portrait |
| `public/art/cards/` | 62 | 766 kB | One card picture for each menu entry that has one, named by mode id. Funny Faces, Show and Find, Feed the Monster and Shape Wall still show a sprite (see `docs/image-audit.md`). Shape Wall and Space Flap show their Blender sprite. The menu shows the 256 px version (`<id>-256.webp`). The start screen and the tutorial show the 384 px version. |
| `public/art/avatars/robot/` | 11 | 68 kB | Robot reference, 9 parts, `rig.json` |
| `public/art/scenes/` | 33 | 3.3 MB | Game backgrounds (1920x1080), 4 portrait versions, 3 playroom stages, 10 hidden-picture scenes |
| `public/art/screens/` | 5 | 116 kB | Phone setup picture, camera blocked, offline, new version, win burst |
| `public/art/share/` | 1 | 60 kB | Share picture, 1200x630 JPEG |
| `public/art/costumes/` | 4 | 76 kB | Crown, astronaut helmet, cape, cat ears |
| `public/art/objects/` | 17 | 200 kB | Objects for the new game ideas (Shape Wall, Goalie, Body Bop, Space Flap, Beat Blocks, Sports Day, Window Wipe) |
| `public/art/runner/` | 11 | 170 kB | Metro Dash: 8 buildings (3 city, 3 beach, 2 snow) and 3 train fronts |
| `public/art/settings/` | 8 | 57 kB | Settings screen: a toy kid in the Camera, Shadow and Avatar looks, a picture for each section (Look, Sound, Camera, Players), and the toy gear of the Settings and quick settings buttons. The three look pictures also show on the "How do you want to look?" buttons and on the display targets in a game |

The app uses the Settings pictures, the icons, the favicon, the iOS launch screens, the menu backgrounds, the cards, the game scenes, the 10 Window Wipe pictures, the screen pictures (camera blocked, offline, new version, win burst), the medals (game-over panel and Sprint Race), the Body Bop bubbles, the Shape Wall panel, the Goalie ball, the Space Flap rock, the Beat Blocks blocks, the Sports Day javelin, the Magic Playroom stages, the Metro Dash buildings and train fronts, and the avatar robot with its costumes. `src/game/art.ts` loads them. No two menu cards show the same picture. A solo game and its 2-player game show the same objects, but the solo card shows one player or one object and the 2-player card shows two. The other files wait for the tasks that add them to the games. The 14 stickers of the games review are not made, because the cards show the same objects.

The service worker does not precache `public/art/`. It keeps an art file in the `art` cache the first time the app loads it (`vite.config.ts`, at most 120 files for 30 days).

## Style guide

Two reviews planned the art: the UI review (section 7) and the games review (section 7). They agree on the look. They do not agree on the palette, the background method and the file location. This guide uses these choices:

- Look: glossy candy-clay toys, the same as the Blender sprites. Soft rounded shapes, a clear-coat shine, no thin details and no sharp corners.
- Light: a soft key light from the upper left, a light rim light and soft contact shadows.
- Palette: the CSS colors in `src/styles.css` (sky `#5EC8F2`, light sky `#BFEAFB`, sun `#FFC93C`, deep orange `#E89A00`, bubblegum `#FF5D8F`, mint `#3DBE7A`, ink navy `#2B2D5B`). Coral `#FF7A59` and lavender `#B57BFF` come from the menu card colors. Ink navy is for dark accents only.
- References: each prompt sends three Blender sprites (`star.webp`, `balloon-duo.webp`, `boxing-robot-1.webp`) as style references. Cards also send the sprite of their own game.
- Transparency: the model makes the transparent background. The magenta key of the games review is not necessary with this model.
- Location: all files are in `public/art/`. They are not in `src/assets/sprites/`, because the game decodes every file in that folder before the menu shows.
- Content: no text, no letters, no logos and no watermarks in any picture. Titles stay in CSS and code. No real people and no photographic faces.
- Avatar: one character, the round mint robot. Both reviews list a robot, and its capsule limbs bend well in a 2D rig.

The full prompt text, the style block and the rule for each kind of picture are in `scripts/art/assets.json`.

## Make the art again

You need Node 24 and ImageMagick 7 (`magick`). You also need a paid Gemini API key in the `GEMINI_API_KEY` environment variable. The free tier does not include this model.

1. Run `node scripts/art/generate.mjs --dry` to see what the script will make and the cost.
2. Run `node scripts/art/generate.mjs`. The script writes raw PNG files and a cost ledger to `~/.cache/camera-game-art/`. Set `ART_WORK_DIR` to use a different folder. If a raw file exists, the script does not make it again, so a second run costs nothing.
3. Run `node scripts/art/postprocess.mjs`. It resizes the raw files, makes the icon sizes, the favicon and the iOS launch screens, cuts the avatar parts and writes the files in `public/` and `public/art/`.

Use `--stage <name>` or `--only <id,id>` to make a part of the set. The script stops when the ledger total gets to 9 USD (`ART_BUDGET_STOP_USD`). It also stops at the first billing or quota error.

## Menu background

The first menu background showed green hills, a big sun, a rainbow and lollipops. It looked too much like a children's TV show, so the menu got a new background on 2026-12-11. The model made 6 landscape options: a starry night playground, a firefly forest at dusk, a bubble reef, a cozy toy room, sky islands at sunset and a toy theater stage. The user chose the toy theater stage. The landscape file is that option, unchanged. The portrait file is a new image that uses the landscape file as its reference.

The middle of both files is a light sky blue wall with low detail. The title, the group labels and the cards stay easy to read on it, so the menu has no extra overlay. The raw files of the first version are in `~/.cache/camera-game-art/raw/` as `menu-bg-landscape-v1-hills.png` and `menu-bg-portrait-v1-hills.png`.

## Metro Dash card

The runner game had the name Rainbow Runner. Its first card showed a pink sneaker on a rainbow road. On 2026-12-11 the game got the name Metro Dash, and the card `public/art/cards/runner.webp` got a new picture: a toy kid runs along a train track next to a colorful metro train, with a gold coin. The prompt sends the kid of the Settings Camera look (`public/art/settings/look-camera.webp`), the train sprite `rr-train-a.webp` and the coin sprite as references. The prompt also excludes a cap, a hoodie, a spray can, graffiti, a hoverboard and a guard, so that the kid looks like no character of another game. The raw file of the first card is in `~/.cache/camera-game-art/raw/` as `card-runner-v1-rainbow.png`.

## Metro Dash street

On 2026-12-12 the street of Metro Dash got pictures in place of the flat buildings that the code drew. The model made 8 buildings (3 city, 3 beach, 2 snow) and 3 train fronts (teal, coral, lavender), ids `runner-city-a` to `runner-train-c` in stage `runner`. The buildings send the painted scene of their land as a reference, and the train fronts send the Metro Dash card. They use the kind `billboard`: a cut-out that stands on the street, with a flat bottom edge.

Each building shows its front and a narrow right side wall. The game draws it as it is on the left side of the street and mirrored on the right side, so the side wall faces the track on both sides. `themes.ts` gives the height of each building in meters. The train front covers the front face of the train box. The colors of the train sides and roofs in `RunnerRenderer.ts` come from the pictures.

The stage also lists a hurdle, a bar to duck under, a lamp post and three trees (`runner-hurdle` to `runner-pine`). The API stopped the run with HTTP 429 at `runner-hurdle`: the project got to its monthly spending cap. These 6 pictures do not exist. The game still draws the Blender hurdle and bar sprites, the lamp posts in code and the Blender palm (`volley-palm`) on the beach. To make them later, use `generate_image` (see "Cards made with an OpenAI image model") and use the pictures in `RunnerRenderer.ts`.

## Cards made with an OpenAI image model

On 2026-12-13 six menu cards got pictures: `simon`, `rps`, `rps-duo`, `peekaboo`, `toyhero` and `spaceflap-puff` (each in 384 and 256 px, WebP, same sizes and quality as the other cards). Before, these games showed a Blender sprite that another card also used (see `docs/image-audit.md`, rows 1 to 6).

- Source: OpenAI image model via omp `generate_image`. Model `gpt-image-2-codex` (catalog entry `openai-codex/gpt-image-2`), 1024x1024, `quality` chosen by the tool (low, medium for Peekaboo). No Gemini and no `scripts/art` pipeline was used. No API key is in the repository.
- Background: the tool gives no transparent PNG, so each prompt asks for a flat magenta (`#FF00FF`) background. ImageMagick removed it (flood fill from the corners, 22 % fuzz, then a 1 px alpha erode and a 0.6 px blur), then `-trim`, a fit into 384 and 256 squares, `-quality 82 -define webp:method=6 -define webp:alpha-quality=90` as `postprocess.mjs` does for cards.
- Style references (sent with `--input`): two existing pictures per call, named below.
- Every prompt ends with the same style sentence: "Glossy 3D candy-clay toy style matching the reference images: soft rounded vinyl shapes, gentle clear-coat shine, soft key light from the upper left. Plain flat pure magenta (#FF00FF) background filling the whole image edge to edge, no ground, no shadow on the background, nothing magenta in the subject. No text, letters, numbers, logos or watermarks. No real people, no photographic faces. One clear hero subject, about 80 percent of the frame, that reads at 100 pixels."

| File | Used in | Model, size | References | Prompt (before the style sentence) |
|---|---|---|---|---|
| `cards/simon.webp`, `simon-256.webp` | Menu card, camera screen, start screen, sticker book of Simon Says | `gpt-image-2-codex`, 1024x1024 | `settings/look-camera.webp`, `cards/stars.webp` | Menu card art for a kids' camera game called Simon Says: one cheerful glossy clay-toy kid figure (round head, short curly hair, striped sky-blue and sunny-yellow t-shirt, mint shorts) stands with both arms raised in a happy pose, and a big gold clay star floats above them with two small sparkles. |
| `cards/rps.webp`, `rps-256.webp` | Rock Paper Scissors card, tutorial, start and camera screens | same | `cards/boxing.webp`, `cards/stars.webp` | Menu card art for a kids' camera game, Rock Paper Scissors against a robot: three chunky clay toy hands in a row, a fist (rock) on the left, a flat open hand (paper) in the middle and a two-finger scissors hand on the right, in soft peach clay, with a small round mint toy robot head peeking in the back with a friendly smile and a tiny sparkle. |
| `cards/rps-duo.webp`, `rps-duo-256.webp` | RPS Duel card, tutorial, start and camera screens | same | `cards/duel.webp`, `cards/boxing.webp` | Menu card art for a kids' camera game, two-player Rock Paper Scissors duel: a sky-blue clay toy fist on the left and a sunny orange-red clay toy open flat hand on the right, facing each other with a small gold star spark between them. Blue left, orange right. (Second try: the first had a pink hand, which the magenta key cut away. This one used a green `#00FF00` key, same removal steps.) |
| `cards/peekaboo.webp`, `peekaboo-256.webp` | Peekaboo card, tutorial, start and camera screens | same (medium quality) | `cards/puppets.webp`, `cards/stars.webp` | Menu card art for a kids' camera game called Peekaboo: two soft peach clay toy hands covering a cute round yellow clay chick's face, the chick's little orange beak and two big happy eyes peeking between the fingers, a tiny pink heart floating beside it. |
| `cards/toyhero.webp`, `toyhero-256.webp` | Toy Hero card, tutorial, start and camera screens | same | `costumes/cape.webp`, `cards/stars.webp` | Menu card art for a kids' camera game called Toy Hero: a small cuddly clay teddy bear toy held up high by a soft peach clay hand from below, wearing a little sky-blue hero cape and a gold star badge on its chest, with two small sparkles. |
| `cards/spaceflap-puff.webp`, `spaceflap-puff-256.webp` | Space Flap: Puff card, start and camera screens | same | `objects/flap-bird.webp`, `cards/stars.webp` | Menu card art for a kids' camera game called Space Flap: Puff: a round cheerful clay toy blue space bird with puffed-up big round cheeks like a puffer fish, flying up with tiny wings, with three small gold stars and a tiny puff cloud trailing behind. |

Cost: 9 images were generated (the Puff call returned 3 pictures; the one with puffed cheeks was kept), all through the omp ChatGPT subscription, so no per-image price applies. The raw files are not in the repository.

License: the same as the other generated art, see "License and terms" below (CC0 1.0 as far as this project holds any right, no brand or living artist named). The model terms are OpenAI's, not Google's. This is not legal advice.

The Metro Dash props (hurdle, bar, lamp, three trees) are still not made; the `runner` stage entries in `scripts/art/assets.json` stay as the record of what they should look like. Do not run that stage (it needs a Gemini key). Make them with `generate_image` in the same way as above.

## Avatar parts

`public/art/avatars/robot/` holds one WebP file for each part and `rig.json`. The parts are: head, torso, upper arm, forearm, open hand, fist, thigh, shin and foot. Only the left limbs are drawn. The game draws the right limbs with the same image, flipped. Each limb points straight down, which is angle 0 in `PoseAngles`. `rig.json` gives the pivot of each part (the joint where it turns) and the attach point for the next part, as fractions of the image width and height. The notes in `rig.json` give the draw order.

## License and terms

- The Gemini API Additional Terms (https://ai.google.dev/gemini-api/terms) say that Google does not claim ownership of generated content. Google can make the same or similar content for other users. The Generative AI Prohibited Use Policy applies to the prompts.
- Every picture from this model carries SynthID, an invisible watermark that marks it as AI generated.
- In the United States, a picture that only an AI made usually gets no copyright protection (US Copyright Office, Copyrightability report, 2025). Other countries can have different rules.
- As far as this project holds any rights in these pictures, it releases them under CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/). Anyone can copy, change and use them, also for commercial use, with no attribution.
- No prompt names a brand, an existing character or a living artist. No prompt sends a photo of a person.
- This is not legal advice.

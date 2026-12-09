# Camera Games

A collection of fun, camera-based games for kids that use body tracking and pose detection. Move your body to play - no controllers needed!

**100% Free & Private** - No ads, no payments, no tracking. All processing happens locally in your browser.

## Games

The menu shows the 1-player games and the 2-player games in two groups. Each card says how to play and shows your best score.

### Catch the Stars
Move left and right so your head catches the falling stars and hearts. Dodge the storm clouds and the red Xs: they break your combo. Catch many in a row for a combo. Power-ups help: a magnet pulls stars to you, a shield blocks one bad catch, slow motion slows everything down, and 2x doubles your points. Things fall faster at each level. The game has no end; press Back when you are done.

### Rainbow Runner
A train-track runner in a 3D candy city. Step left or right to change between three lanes. Jump over hurdles, squat under bars, and run up ramps onto train roofs. Collect coins and power-ups: magnet, 2x score, super sneakers and a shield. The first three obstacles are practice and cost nothing. After that, each bump costs a heart and a friendly puppy chases you for a few seconds. When all three hearts are gone, the puppy catches you and the run ends.

### Super Slice
Swipe your hands through the air to slice the flying fruit. A hand cuts only when it moves fast, so a still hand is safe. Slice several fruits in one swipe for a combo. Do not touch the bombs. A bomb costs a heart, and after the first 20 seconds a dropped fruit costs a heart too. Slice a power-up for a fruit party or slow motion. The round ends when all three hearts are gone.

### Dance Party
A dancer shows a move, and a card with the move slides toward a ring. Copy the pose with your arms and legs when the card reaches the ring, on the beat. The game says Perfect, Good or OK, and colors your body parts green when they match. Some moves are holds: keep the pose for extra points. The moves come faster as the song goes on, and the round ends with the song. Your stars depend on how well you matched the moves.

### Balloon Battle (2 players)
Two players stand side by side: Blue on the left, Pink on the right. Pop balloons on your own side with your hands or your head. Your own color gives 2 points, other balloons 1 point and gold balloons 5 points. An ice balloon freezes the other player for a moment. A spiky balloon stuns you, so avoid it. After 60 seconds the player with more points wins. In the last 10 seconds more and faster balloons come.

## Features

- **Body Tracking** - Uses MediaPipe pose detection to track your movement
- **Body Silhouette** - See yourself in the game with real-time body segmentation
- **Kid-Friendly** - Large collision zones, forgiving jump timing, fun celebrations
- **Offline Support** - Works as a PWA, install it on your device
- **No Data Collection** - Everything runs locally, camera feed never leaves your device

## Quick Start

```bash
# Clone the repository
git clone https://github.com/corkovicjovan/camera-game.git
cd camera-game

# Install dependencies
npm install

# Start development server
npm run dev
```

Open `http://localhost:5173` in your browser and allow camera access.

## Controls

| Action | How to Do It |
|--------|-------------|
| Catch (Stars) | Move your body left or right under the falling stars |
| Change lane (Runner) | Step left or right |
| Jump (Runner) | Jump up, or raise both hands above your head |
| Duck (Runner) | Squat down |
| Slice (Super Slice) | Swipe a hand fast through the fruit |
| Dance (Dance Party) | Copy the pose on the card when it reaches the ring |
| Pop (Balloon Battle) | Touch a balloon on your side with a hand or your head |
| Leave a game | Press the Back button in the bottom-left corner |
| Debug mode | Press `D` to see collision boxes |
| Sound on/off | Press `M`, or use the speaker button |

## Play Without a Camera

Add `?sim` to the address, for example `http://localhost:5173/?sim`. Stick figures play instead of people, and no models load. Use it to try changes quickly.

| Player | Move | Jump | Squat | Hands |
|--------|------|------|-------|-------|
| 1 | ← → | ↑ | ↓ (hold) | Mouse moves the right hand. Hold Shift to move the left hand. |
| 2 | J L | I | K (hold) | – |

With `?sim=auto`, the stick figures move by themselves. In the browser console, `sim.people[0]` holds player 1; change its fields to set a pose.

## Room Setup and Zoom

In a big room, kids stand far from the camera and look small. The **📷 Room** button on the menu opens the room setup: a live camera picture where the bright frame is what the games see. Zoom up to 2.5x, move the frame with the arrows or by dragging, or leave **Auto fit** on. Auto fit frames the players (head to feet, both players in 2-player games) while the game waits for them, then keeps the view still for the round. The setting is saved in the browser.

The zoom happens before the pose model runs, so far players look bigger to the model. Games need no changes: the view always has the shape of the camera picture. A camera that can zoom by itself does part of the zoom. Software cannot show more than the camera's widest view: if you do not fit at 1x, step back. In `?sim`, set `sim.people[0].size = 0.5` to make a player stand farther away.

## Tracking Performance

One pose model runs on every camera frame (about 30 times a second). It also makes the players' silhouettes, so no second model runs. The points are matched to the same person from frame to frame and lightly smoothed. On slow devices the loop skips camera frames so the game still draws smoothly.

Add `?stats` to the address to see pose rate, time per frame and delay on screen. `?model=full` tries the bigger pose model, and `?people=2` looks for two people in any game.

To measure with a video file instead of a camera (a 640x480 or 640x360 `.y4m` file, made with ffmpeg):

```bash
node scripts/bench/vision.mjs http://localhost:5173/ /tmp/two-people.y4m 2
```

## Project Structure

```
src/
├── assets/sprites/ # Game art, rendered in Blender
├── audio/          # Sound effects and audio management
├── camera/         # Camera access and video handling
├── game/           # Menu, countdown, game over, saved scores
├── modes/          # One folder per game
│   ├── stars/      # Catch the Stars
│   ├── runner/     # Rainbow Runner
│   ├── slice/      # Super Slice
│   ├── dance/      # Dance Party
│   └── duel/       # Balloon Battle (2 players)
├── pose/           # MediaPipe pose detection (up to 2 people)
├── renderer/       # Shared drawing helpers
├── segmentation/   # Body silhouette extraction
├── vision/         # Camera + models, and the camera-free simulator
├── main.ts         # Entry point
└── styles.css      # Styling
scripts/blender/    # Script that builds and renders the game art
```

## Add a Game

1. Make a folder `src/modes/<name>/`.
2. In `src/modes/<name>/index.ts`, export `mode`, a `ModeDefinition` (see `src/modes/types.ts`). The menu finds it by itself.
3. Put new art in `src/assets/sprites/<sprite>.webp`. The file name is the sprite name.
4. Use `audio.tone()` and `audio.noise()` for new sounds.

The game gets the pose of each player (33 body points, see `LM` in `src/pose/PoseDetector.ts`) and the cut-out camera image. The shell does the menu, the camera, the 3-2-1 countdown, the back button and the game-over panel.

## Game Art

The objects and the hills are 3D models rendered to WebP images. A Blender script makes all of them from basic shapes, so you do not need any model files. To make the images again, run:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python scripts/blender/render_sprites.py
```

To make only some images again, add their names after `--`, for example `-- star heart`. A game adds its own art in `scripts/blender/sprites_<game>.py`; the script finds these files by itself.

## Tech Stack

- **TypeScript** - Type-safe development
- **Vite** - Fast build tooling
- **MediaPipe** - Pose detection and body segmentation
- **PWA** - Offline support with vite-plugin-pwa

## Browser Support

Works best in modern browsers with WebGL support:
- Chrome/Edge (recommended)
- Firefox
- Safari (iOS 14.5+)

Camera access requires HTTPS in production.

## Deployment

### Netlify (Recommended)

1. Push to GitHub
2. Connect repo to Netlify
3. Build command: `npm run build`
4. Publish directory: `dist`

### Manual

```bash
npm run build
# Deploy the 'dist' folder to any static host
```

## License

MIT License - feel free to use, modify, and share!

## Related Projects

- [Puzzle Game](https://github.com/corkovicjovan/puzzle-game) - Kid-friendly puzzle game with custom images

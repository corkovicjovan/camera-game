# Camera Games

A collection of fun, camera-based games for kids that use body tracking and pose detection. Move your body to play - no controllers needed!

**100% Free & Private** - No ads, no payments, no tracking. All processing happens locally in your browser.

## Games

### Catch the Stars
Move your body to catch falling stars and hearts while avoiding the X marks. Features combos, power-ups, and level progression.

### Rainbow Runner
A train-track runner in a 3D candy city. Step left or right to change between three lanes. Jump over hurdles, squat under bars, and run up ramps onto train roofs. Collect coins and power-ups: magnet, 2x score, super sneakers and a shield. The first three obstacles are practice and cost nothing. After that, each bump costs a heart and a friendly puppy chases you for a few seconds. When all three hearts are gone, the puppy catches you and the run ends.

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
| Move left/right | Move your body left or right |
| Change lane (Runner) | Step left or right |
| Jump (Runner) | Jump up, or raise both hands above your head |
| Duck (Runner) | Squat down |
| Debug mode | Press `D` to see collision boxes |
| Sound on/off | Press `M`, or use the speaker button |

## Play Without a Camera

Add `?sim` to the address, for example `http://localhost:5173/?sim`. Stick figures play instead of people, and no models load. Use it to try changes quickly.

| Player | Move | Jump | Squat | Hands |
|--------|------|------|-------|-------|
| 1 | ← → | ↑ | ↓ (hold) | Mouse moves the right hand. Hold Shift to move the left hand. |
| 2 | J L | I | K (hold) | – |

With `?sim=auto`, the stick figures move by themselves. In the browser console, `sim.people[0]` holds player 1; change its fields to set a pose.

## Project Structure

```
src/
├── assets/sprites/ # Game art, rendered in Blender
├── audio/          # Sound effects and audio management
├── camera/         # Camera access and video handling
├── game/           # Menu, countdown, game over, saved scores
├── modes/          # One folder per game
│   ├── stars/      # Catch the Stars
│   └── runner/     # Rainbow Runner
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

# Privacy

The rule of this game: no data leaves the device. The camera picture never leaves the device. The game makes no requests to other sites. It has no tracking, no analytics, no cookies and no accounts.

Netlify hosts the website of the game. Like any web host, Netlify gets the requests for the files of the game, with the IP address of the device. The game sends nothing else to Netlify.

## What the game does

- The camera picture stays in the browser. MediaPipe finds the body and the hands in the picture on the device, with WebAssembly (WASM, code that runs in the browser) and the GPU. When the browser can, the models run in a Web Worker (a second thread of the same page, `src/vision/vision.worker.ts`). The page gives each camera frame to the worker in memory, and the worker gives back the points and the silhouettes. Neither of them saves or sends the frame.
- Some games (Peekaboo) also find where the face of each player is, on the device (`src/pose/FaceDetector.ts`). The face model gives a box and 6 points (eyes, nose, mouth, ears) per face. It does not know who the person is. To find the face, the game copies the head of each player into a small picture (192 pixels wide). The copy and the boxes stay in memory only, and each new camera frame replaces them. The game does not save or send them.
- Some games (Funny Faces, Space Flap: Puff) also read the facial expression of each player, on the device (`src/pose/FaceLandmarker.ts`). The face model gives 478 face points and 52 expression scores per face, for example how far the mouth is open. It does not know who the person is. The game copies the head of each player into a small picture (256 pixels wide), as for Peekaboo. The copy, the points and the scores stay in memory only. The game keeps only the last face of each player, and a new face replaces it. From the calm face at the start of a game, it keeps 8 numbers per player, the neutral face (`src/pose/expressions.ts`), until the next round starts or the page closes. The game does not save or send them.
- Some games (Show and Find, Feed the Monster) also find everyday things that a kid holds up, on the device (`src/pose/ObjectDetector.ts`). The object model gives a label, a score and a box per thing, only for a short list of things (a cup, a book, a teddy bear, a banana, an apple, an orange, a ball; `OBJECT_LABELS` in `src/pose/objects.ts`). It runs on the same picture as the pose model, and it does not know who the person is. The boxes stay in memory only, and the next run of the model replaces them. The game does not save or send them.
- Toy Hero cuts the toy of the kid out of one camera picture, on the device (`src/segmentation/ToySegmenter.ts`). The page gives the picture of the view to the toy model, in the worker or on the main thread, and gets back the mask of the toy. From them the game makes the toy picture (`src/modes/toyhero/cutout.ts`). The toy picture stays in memory only, for this visit (`src/game/toyBox.ts`). The game never writes it to `localStorage` or any other storage, and never sends it. It is not a file or a data URL: the "My toy" screen and the panel after the cut show it on a canvas. When the page closes, it is gone. When the browser hides the page (`pagehide`), the game already clears it. "Forget my toy" on the "My toy" screen clears it at once.
- "Paint my shirt" and "Team shirts" (Settings, Camera look, both off by default) find the clothes, the hair and the skin in the camera picture, on the device (`src/segmentation/ClothesSegmenter.ts`), to color the clothes of each kid. The clothes model gives one class per pixel (background, hair, body skin, face skin, clothes, others). It runs on the same picture as the pose model, in the worker or on the main thread, and it does not know who the person is. The game keeps only the last clothes of each person, as a small mask (`src/segmentation/clothesSplit.ts`, `src/segmentation/ClothesPainter.ts`), in memory. The next run replaces it, and the game forgets it when the camera closes. The game does not save or send it.
- Party mode (Settings, Games, off by default, only on a laptop or a desktop) finds up to 6 people with MoveNet MultiPose, on the device, with TensorFlow.js (`src/pose/MoveNet.ts`). It gives 17 points and a score per person, and it does not know who the person is. It runs on the same picture as the pose model, in the worker or on the main thread. The game serves TensorFlow.js and the model from its own origin, and TensorFlow.js sends nothing. The points stay in memory only, like the points of the pose model.
- The game does not save or send a camera picture, a video, a sound or face data. Cut-outs of the players and of a toy, and the clothes masks, stay in memory only.
- To tell the players apart, the tracker keeps three numbers per player: the mean shirt color (`src/pose/appearance.ts`). It reads them from a small copy of the camera picture (64 pixels wide). The numbers and the copy stay in memory only, and the game forgets them when the camera closes.
- In a dim room the camera code reads the mean brightness of the picture, one number per second, from a copy of 16 x 12 pixels (`src/camera/CameraManager.ts`). It does this only when the camera lets the game set the exposure (Chrome on Android, some webcams). The number and the copy stay in memory only. The game reads and sets camera settings (white balance, exposure, frame rate, power use) and saves none of them.
- Settings, scores, stickers and player profiles stay in `localStorage` of the browser.
- The game asks for the camera only, never for the microphone (`audio: false` in `src/camera/CameraManager.ts`).
- If a voice line has no recording, the game speaks it with a voice of the device, on an English screen only. It never uses a network voice, because a network voice sends the text to a server (`src/audio/Voice.ts`). A Serbian screen never uses the speech synthesis.

## Every request the game makes

All requests go to the origin of the game (the same scheme, host and port as the page).

| Request | Path | When |
|---|---|---|
| The page | `/`, `/index.html` | Each start |
| App code, styles and sprites | `/assets/*` | Each start, then from the service worker |
| The MediaPipe code | `/assets/vision_bundle-*.js` | When a camera game starts |
| The vision worker | `/assets/vision.worker-*.js` | When a camera game starts, if the browser can run the models in a worker |
| The MediaPipe WASM | `/mediapipe/<version>/wasm/vision_wasm_internal.js` and `.wasm` (or the `nosimd` files on old browsers). The worker loads `vision_wasm_module_internal.js` and `.wasm` | When the first camera game starts |
| Pose model, lite or full | `/models/pose_landmarker/...` | When the first camera game starts |
| Hand model (the gesture model) | `/models/gesture_recognizer/...` | When the first hand game starts |
| Face model | `/models/face_detector/...` | When the first face game starts |
| Face expression model | `/models/face_landmarker/...` | When the first game that reads expressions starts |
| Object model | `/models/object_detector/...` | When the first game that finds things starts |
| Toy model (Toy Hero) | `/models/interactive_segmenter/...` | When Toy Hero starts for the first time |
| Clothes model ("Paint my shirt", "Team shirts") | `/models/image_segmenter/...` | When the first game starts with one of the two switches on, in the Camera look |
| TensorFlow.js and the MoveNet code (Party mode) | `/tfjs/tfjs-*.js`, `/tfjs/MoveNet-*.js` | When the first Party mode game starts (Simon Says, Freeze Dance or Magic Playroom with the switch on) |
| MoveNet model (Party mode) | `/models/movenet/multipose/lightning/1/...` (`model.json` and three `.bin` files) | Same as TensorFlow.js |
| Art | `/art/**` | When a screen needs a picture |
| Voice lines | `/voice/en/*.mp3` (English screen), `/voice/sr/*.mp3` (Serbian screen) | When the coach speaks a line |
| Music | `/music/*.mp3` | After the first tap, and when a game starts |
| Icons and launch screens | `/favicon.*`, `/icons/*`, `/art/splash/*` | When the browser shows or installs the app |
| Web manifest | `/manifest.webmanifest` | When the browser reads the app details |
| Service worker | `/sw.js`, `/workbox-*.js`, `/sw-prompt-migrate.js`, `/sw-cdn-cleanup.js` | After the page loads, every 30 minutes, and when the app comes back to the screen |
| Precache of the service worker | The code, styles and small pictures | When a new version installs |

The game uses the fonts of the system, so it loads no font file. The "See the code on GitHub" link (Parents screen) and the "Music credits" link (Settings) open `github.com` only when a person taps them.

## How the game blocks other requests

`netlify.toml` sends these headers with each file:

- `Content-Security-Policy`: the browser loads, connects to, runs and shows only files of the origin of the game (`'self'`). Styles in `style=""` attributes are allowed, because the menus set colors in them. `'wasm-unsafe-eval'` lets MediaPipe start its WASM. `worker-src 'self'` lets the page start only the vision worker of the game's own origin, and the same policy applies inside the worker. `'unsafe-eval'` is there only for Safari 15 and older (old iPads), which do not know `'wasm-unsafe-eval'`. It allows no request to another site, because `connect-src` stays `'self'`. `frame-ancestors 'none'` stops other sites from showing the game in a frame.
- `Referrer-Policy: no-referrer`: a tapped link tells the other site nothing about the page.
- `Permissions-Policy`: the camera, fullscreen and the screen wake lock are for the game itself. The microphone, the location and the other device features are off.

`@mediapipe/tasks-vision` is pinned to one exact 0.10.x version. Version 1.0 and later sends usage metrics to Google (`odml.pa.googleapis.com`), and no option turns it off. Do not move to 1.x.

## The privacy check

`scripts/privacy-check.mjs` runs at the end of `npm run build`, so a failure stops the deploy. Run it alone with `npm run privacy`. Without `dist/`, it checks the source only. The check fails when:

- `src/`, `index.html`, `vite.config.ts`, `public/` or `dist/` has a URL to another site. The allowed URLs are in `ALLOWED_URLS` in the script: the GitHub links that a person taps, SVG namespace names, and the text of a Workbox warning.
- A file of the source, the build or the MediaPipe package names a known telemetry host, for example `odml.pa.googleapis.com`.
- `@mediapipe/tasks-vision` in `package.json` or `package-lock.json` is not one exact 0.10.x version.
- A file in `public/models/` has no entry in `scripts/models.mjs`, or its SHA-256 is different, or the MediaPipe license notice in `public/licenses/mediapipe/` is missing.
- The `Content-Security-Policy` in `netlify.toml` allows a source other than the origin of the game, or `Referrer-Policy` or `Permissions-Policy` is missing.

TensorFlow.js names web pages in its error messages and in comments of its shader code. It never loads them. The build removes the `https://` of these texts (`tfjsTextUrls` in `vite.config.ts`), so the check finds no URL to another site in `/tfjs/`.

## Privacy rules for new features

1. Serve every new file from the origin of the game. Put a model in `public/models/` at the path of its source URL, with the version in the path. Add an entry to `scripts/models.mjs` with the source URL, the SHA-256, the license and the date. Run `npm run models` to download it and compare the SHA-256. Commit the file.
2. Do not load code, styles, fonts, pictures, sound or models from a CDN or another site. Do not add a host to the `Content-Security-Policy`.
3. Do not save or send a camera picture, a video, a sound or face data. Keep cut-outs and masks in memory only.
4. Do not add analytics, crash reports, ads, accounts or cookies.
5. Make sure that `npm run build` passes, with the privacy check at its end.
6. If a new third-party file has a license, add its text and notice to `public/licenses/`.

## Netlify site settings

The repository cannot see two settings of the Netlify site. The owner of the site must keep them off:

- Netlify Analytics. It counts visits on the server, from the logs of Netlify.
- Snippet injection. It adds code to each page, for example an analytics script. The `Content-Security-Policy` blocks inline scripts and scripts from other sites, so an injected snippet does not run. It also shows errors in the console.

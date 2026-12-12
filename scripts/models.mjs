#!/usr/bin/env node
// The model files of the game. The game serves them itself from public/models, so a player
// never downloads a model from another site (PRIVACY.md). The path in public/models keeps the
// path of the source URL, with its version. A new model or a new version is a new path, because
// browsers and the service worker keep a file at a path for a year (netlify.toml).
// scripts/privacy-check.mjs makes sure that every file in public/models has an entry here and
// that its SHA-256 matches.
//
//   node scripts/models.mjs     downloads each missing file and makes sure that its SHA-256 matches
//
// To add a model: add an entry, run the command above, and commit the file. The license must be
// one of LICENSES, and public/licenses/ must have its license text and notice.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** SPDX IDs of the licenses that the repo takes for a model. */
export const LICENSES = ['Apache-2.0']

const MEDIAPIPE = 'https://storage.googleapis.com/mediapipe-models/'
/** MoveNet MultiPose Lightning, TF.js format; tfhub.dev sends the files from Kaggle. */
const MOVENET = 'https://tfhub.dev/google/tfjs-model/movenet/multipose/lightning/1/'

/** `file` is the path in public/; the game loads it from the same path on its own origin. */
export const MODELS = [
  {
    file: 'models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    source: `${MEDIAPIPE}pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    file: 'models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
    source: `${MEDIAPIPE}pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task`,
    sha256: '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    // The hand model of the game: the 21 hand points, the hand side and a gesture per hand
    // (src/pose/GestureRecognizer.ts). It holds the hand landmark model and a small gesture classifier.
    file: 'models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
    source: `${MEDIAPIPE}gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`,
    sha256: '97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    // The face model of the game: BlazeFace short range, a box and 6 points per face
    // (src/pose/FaceDetector.ts). The game runs it on the head of each person, cut out of the view.
    file: 'models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
    source: `${MEDIAPIPE}face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite`,
    sha256: 'b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    // The face expression model of the game: the MediaPipe Face Landmarker, 478 face points and
    // 52 blendshape scores per face (src/pose/FaceLandmarker.ts). It holds BlazeFace short range,
    // the face landmark model and the blendshape model. The game runs it on the head of each
    // person, cut out of the view, only in games that read faces (Funny Faces, Space Flap: Puff).
    file: 'models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    source: `${MEDIAPIPE}face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
    sha256: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    // The object model of the game: EfficientDet-Lite0, int8, the 80 COCO labels (4.6 MB). The
    // game asks it only for a few everyday things (OBJECT_LABELS in src/pose/objects.ts), on the
    // whole view, only in the games that find things (Show and Find, Feed the Monster).
    file: 'models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
    source: `${MEDIAPIPE}object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite`,
    sha256: '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    // The toy cut model of Toy Hero: the MediaPipe Interactive Segmenter (MagicTouch), the 0.10.x
    // model (src/segmentation/ToySegmenter.ts). It cuts out the thing at one point of the picture.
    // The game runs it once per toy, on one camera picture, not on every frame.
    file: 'models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite',
    source: `${MEDIAPIPE}interactive_segmenter/magic_touch/float32/1/magic_touch.tflite`,
    sha256: 'e24338a717c1b7ad8d159666677ef400babb7f33b8ad60c4d96db4ecf694cd25',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    // The clothes model of "Paint my shirt" and "Team shirts": the MediaPipe Image Segmenter
    // with Selfie Multiclass, 256 x 256 (16 MB): background, hair, body skin, face skin, clothes
    // and others per pixel (src/segmentation/ClothesSegmenter.ts). It loads only when one of
    // the two options is on, and runs a few times a second, not on every frame.
    file: 'models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite',
    source: `${MEDIAPIPE}image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite`,
    sha256: 'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  // MoveNet MultiPose Lightning (Google), the model of Party mode (src/pose/MoveNet.ts): up to
  // 6 people and 17 points each in one run. A TF.js graph model: model.json and three weight
  // files (9.45 MB). The game loads it only when a Party mode game starts (src/vision/party.ts).
  {
    file: 'models/movenet/multipose/lightning/1/model.json',
    source: `${MOVENET}model.json?tfjs-format=file`,
    sha256: '7d1875fc5508a0e094de7f4c6a9ab8037680fde8f1c8780da9b09d966983ae7a',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    file: 'models/movenet/multipose/lightning/1/group1-shard1of3.bin',
    source: `${MOVENET}group1-shard1of3.bin?tfjs-format=file`,
    sha256: '67b47c89fdec3307e0523e7e9854ea762e7e8f332c71e7a255d94eff96b37f7c',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    file: 'models/movenet/multipose/lightning/1/group1-shard2of3.bin',
    source: `${MOVENET}group1-shard2of3.bin?tfjs-format=file`,
    sha256: '44e8bcd60443be39f69c53242324bdf1ef7e19a934816097e00f05792c71baa5',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  },
  {
    file: 'models/movenet/multipose/lightning/1/group1-shard3of3.bin',
    source: `${MOVENET}group1-shard3of3.bin?tfjs-format=file`,
    sha256: 'bebbeadc125f787f07948865c88d1a998d9f3fc1f67e1ecaa7e76f8e5fdf8bf0',
    license: 'Apache-2.0',
    retrieved: '2026-12-12'
  }
]

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

if (import.meta.url === `file://${process.argv[1]}`) {
  const pub = join(import.meta.dirname, '..', 'public')
  let failed = false
  for (const model of MODELS) {
    const path = join(pub, model.file)
    if (existsSync(path) && sha256(readFileSync(path)) === model.sha256) continue
    const response = await fetch(model.source)
    if (!response.ok) throw new Error(`${model.source}: HTTP ${response.status}`)
    const bytes = Buffer.from(await response.arrayBuffer())
    if (sha256(bytes) !== model.sha256) {
      console.error(`models: ${model.source} has SHA-256 ${sha256(bytes)}, the entry says ${model.sha256}. Not saved.`)
      failed = true
      continue
    }
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, bytes)
    console.log(`models: saved public/${model.file}`)
  }
  if (failed) process.exit(1)
  console.log('models: ok')
}

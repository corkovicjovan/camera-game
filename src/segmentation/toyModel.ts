/**
 * MagicTouch, version 1: the model of the MediaPipe Interactive Segmenter that works with the
 * 0.10.x API (1.x removed that API, so the pinned version stays). The game serves the model
 * itself (public/models, scripts/models.mjs, PRIVACY.md). A file of its own, apart from
 * ToySegmenter, so the camera code downloads it without the model code (vision/CameraVision).
 */
export const TOY_MODEL = 'models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite'

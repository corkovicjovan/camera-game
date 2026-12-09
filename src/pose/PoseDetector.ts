import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { getVisionFileset } from '../vision/fileset'

export interface BodyBounds {
  // Smoothed values (for visual rendering - no jitter)
  centerX: number    // 0-1 normalized, smoothed
  leftEdge: number   // 0-1 normalized, smoothed
  rightEdge: number  // 0-1 normalized, smoothed
  headY: number      // 0-1 normalized (top of head position), smoothed

  // Raw values (for collision - immediate response, no center drift)
  rawCenterX: number   // 0-1 normalized, unsmoothed
  rawLeftEdge: number  // 0-1 normalized, unsmoothed
  rawRightEdge: number // 0-1 normalized, unsmoothed
  rawBodyWidth: number // actual detected body width (0-1)

  isJumping: boolean // true when both hands raised above shoulders
}

export class PoseDetector {
  private poseLandmarker: PoseLandmarker | null = null
  private lastBounds: BodyBounds = {
    centerX: 0.5, leftEdge: 0.4, rightEdge: 0.6, headY: 0.4,
    rawCenterX: 0.5, rawLeftEdge: 0.4, rawRightEdge: 0.6, rawBodyWidth: 0.2,
    isJumping: false
  }
  private jumpCooldown: number = 0
  private readonly JUMP_COOLDOWN_MS: number = 500
  private smoothingFactor: number = 0.7

  async init(): Promise<void> {
    this.poseLandmarker = await PoseLandmarker.createFromOptions(await getVisionFileset(), {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
        delegate: 'GPU'
      },
      runningMode: 'VIDEO',
      numPoses: 1
    })
  }

  /** Runs pose detection on the current video frame. Returns null when no person is visible. */
  detect(video: HTMLVideoElement, timestamp: number): BodyBounds | null {
    if (!this.poseLandmarker) return null

    const result = this.poseLandmarker.detectForVideo(video, timestamp)
    const landmarks = result.landmarks[0]
    if (!landmarks) return null

    // Head: 0 (nose), shoulders: 11/12, wrists: 15/16
    const nose = landmarks[0]
    const leftShoulder = landmarks[11]
    const rightShoulder = landmarks[12]
    const leftWrist = landmarks[15]
    const rightWrist = landmarks[16]
    if (!leftShoulder || !rightShoulder || !nose) return null

    // Calculate center from shoulders and mirror for natural movement
    const rawCenterX = 1 - (leftShoulder.x + rightShoulder.x) / 2

    // Body width based on shoulders - shrink by 30% total for tighter bounds
    const shoulderWidth = Math.abs(rightShoulder.x - leftShoulder.x)
    const halfWidth = shoulderWidth * 0.35

    const rawLeft = rawCenterX - halfWidth
    const rawRight = rawCenterX + halfWidth

    // Slightly above nose for head top
    const rawHeadY = nose.y - 0.05

    const keepFactor = 1 - this.smoothingFactor
    const last = this.lastBounds
    const smoothedCenter = last.centerX * keepFactor + rawCenterX * this.smoothingFactor
    const smoothedLeft = last.leftEdge * keepFactor + rawLeft * this.smoothingFactor
    const smoothedRight = last.rightEdge * keepFactor + rawRight * this.smoothingFactor
    const smoothedHeadY = last.headY * keepFactor + rawHeadY * this.smoothingFactor

    // Jump: both wrists near or above shoulder height (forgiving for kids)
    let isJumping = false
    if (leftWrist && rightWrist) {
      const shoulderY = (leftShoulder.y + rightShoulder.y) / 2
      const jumpThreshold = 0.05
      const bothHandsUp = leftWrist.y < shoulderY + jumpThreshold &&
                          rightWrist.y < shoulderY + jumpThreshold
      if (bothHandsUp && timestamp > this.jumpCooldown) {
        isJumping = true
        this.jumpCooldown = timestamp + this.JUMP_COOLDOWN_MS
      }
    }

    this.lastBounds = {
      centerX: smoothedCenter,
      leftEdge: Math.max(0, smoothedLeft),
      rightEdge: Math.min(1, smoothedRight),
      headY: Math.max(0.1, Math.min(0.8, smoothedHeadY)),

      rawCenterX: Math.max(0, Math.min(1, rawCenterX)),
      rawLeftEdge: Math.max(0, rawLeft),
      rawRightEdge: Math.min(1, rawRight),
      rawBodyWidth: Math.abs(rawRight - rawLeft),

      isJumping
    }
    return this.lastBounds
  }

  destroy(): void {
    this.poseLandmarker?.close()
    this.poseLandmarker = null
  }
}

import { LANDMARK_COUNT } from '../../pose/PoseDetector'
import { matchPose, PART_COUNT, PoseAngles, type Tolerance } from '../../pose/poseMatch'

/**
 * Copy Cat's settings for the shared pose matcher (pose/poseMatch): the copier's part angles
 * against the leader's frozen pose.
 */

/** Joints: the 33 landmarks, then two extra points between the shoulders and between the hips. */
export const MID_SHOULDER = LANDMARK_COUNT
export const MID_HIP = LANDMARK_COUNT + 1
export const JOINT_COUNT = LANDMARK_COUNT + 2

const DEG = Math.PI / 180
const ARM: Tolerance = { full: 24 * DEG, zero: 72 * DEG }
const LEG: Tolerance = { full: 20 * DEG, zero: 62 * DEG }
/** Per part, in the order of pose/poseMatch: upper arm, forearm (left, right), thigh, shin (left, right), torso. */
const TOLERANCE: readonly Tolerance[] = [ARM, ARM, ARM, ARM, LEG, LEG, LEG, LEG, { full: 8 * DEG, zero: 32 * DEG }]
/** Arms count most: kids pose mostly with their arms, and the camera sees them best. */
const WEIGHTS = [1.5, 1.2, 1.5, 1.2, 0.8, 0.6, 0.8, 0.6, 1]
/**
 * Sitting down: the arms only. The legs do not move, and the torso is free too, since its lean
 * is measured from the hips, which a chair or a table may hide.
 */
const SEATED_WEIGHTS = [1.5, 1.2, 1.5, 1.2, 0, 0, 0, 0, 0]

/**
 * How well `copy` matches `target`, 0-1: the weighted mean over the parts seen in both.
 * `perPart` gets each part's score, or -1 where it was not compared (1 for a free part).
 * `seated`: the kids play sitting down, so only the arms count.
 */
export function match(target: PoseAngles, copy: PoseAngles, perPart: Float32Array | null, seated = false): number {
  return matchPose(target.angle, target.ok, copy, seated ? SEATED_WEIGHTS : WEIGHTS, TOLERANCE, perPart)
}

/** Just standing: arms and legs hang down, the torso points up. */
const STANDING = new PoseAngles()
STANDING.ok.fill(1)
STANDING.angle[PART_COUNT - 1] = Math.PI

/** 0 for just standing, higher the more the pose differs from it; `seated`: by the arms only. */
export function boldness(pose: PoseAngles, seated = false): number {
  return 1 - match(STANDING, pose, null, seated)
}

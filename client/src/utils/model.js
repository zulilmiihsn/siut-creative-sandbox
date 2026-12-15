// Pure 3D biomechanical rock-paper-scissors hand classifier.
// Prefers MediaPipe metric 3D world landmarks so distance, rotation, and camera
// aspect ratio do not distort joint angles or bone ratios.

const FINGER_JOINTS = [
  [5, 6, 7, 8],     // index
  [9, 10, 11, 12],  // middle
  [13, 14, 15, 16], // ring
  [17, 18, 19, 20]  // pinky
]

const MIN_EXTENDED_WRIST_RATIO = 1.13
const MIN_EXTENDED_MCP_RATIO = 1.5
const MIN_EXTENDED_PIP_COS = 0.6
const MIN_EXTENDED_DIP_COS = 0.25
const MAX_CURLED_WRIST_RATIO = 1.05
const MAX_CURLED_PIP_COS = 0.45
const MAX_DRAGGED_RING_RATIO = 0.85

function dist3(a, b, scaleX) {
  const dx = ((a.x || 0) - (b.x || 0)) * scaleX
  const dy = (a.y || 0) - (b.y || 0)
  const dz = ((a.z || 0) - (b.z || 0)) * scaleX
  return Math.hypot(dx, dy, dz)
}

function jointCos(a, b, c, scaleX) {
  const v1x = ((b.x || 0) - (a.x || 0)) * scaleX
  const v1y = (b.y || 0) - (a.y || 0)
  const v1z = ((b.z || 0) - (a.z || 0)) * scaleX
  const v2x = ((c.x || 0) - (b.x || 0)) * scaleX
  const v2y = (c.y || 0) - (b.y || 0)
  const v2z = ((c.z || 0) - (b.z || 0)) * scaleX
  const denom = Math.hypot(v1x, v1y, v1z) * Math.hypot(v2x, v2y, v2z)
  if (!denom) return 0
  return (v1x * v2x + v1y * v2y + v1z * v2z) / denom
}

// Returns +1 (extended), -1 (curled), or 0 (uncertain/mid-transition).
function classifyFinger(hand, joints, scaleX) {
  const wrist = hand[0]
  const mcp = hand[joints[0]]
  const pip = hand[joints[1]]
  const dip = hand[joints[2]]
  const tip = hand[joints[3]]
  if (!wrist || !mcp || !pip || !dip || !tip) return { state: 0, tipWrist: 0 }

  const tipWrist = dist3(tip, wrist, scaleX)
  const pipWrist = dist3(pip, wrist, scaleX)
  const tipMcp = dist3(tip, mcp, scaleX)
  const pipMcp = dist3(pip, mcp, scaleX)
  if (!pipWrist || !pipMcp) return { state: 0, tipWrist }

  const wristRatio = tipWrist / pipWrist
  const mcpRatio = tipMcp / pipMcp
  const cosPip = jointCos(mcp, pip, dip, scaleX)
  const cosDip = jointCos(pip, dip, tip, scaleX)

  if (
    wristRatio >= MIN_EXTENDED_WRIST_RATIO &&
    mcpRatio >= MIN_EXTENDED_MCP_RATIO &&
    cosPip >= MIN_EXTENDED_PIP_COS &&
    cosDip >= MIN_EXTENDED_DIP_COS
  ) {
    return { state: 1, tipWrist }
  }
  if (wristRatio <= MAX_CURLED_WRIST_RATIO || cosPip <= MAX_CURLED_PIP_COS) {
    return { state: -1, tipWrist }
  }
  return { state: 0, tipWrist }
}

export function predictGestureFromLandmarks(landmarks, width = 1, height = 1, options = null) {
  const worldHand = options?.worldLandmarks?.[0]
  const useWorld = Boolean(worldHand && worldHand.length >= 21)
  const hand = useWorld ? worldHand : landmarks?.[0]
  if (!hand || hand.length < 21) return null

  // Normalized z shares x scale in MediaPipe, so aspect correction scales both x and z.
  const scaleX = useWorld ? 1 : (width && height ? width / height : 1)

  const index = classifyFinger(hand, FINGER_JOINTS[0], scaleX)
  const middle = classifyFinger(hand, FINGER_JOINTS[1], scaleX)
  const ring = classifyFinger(hand, FINGER_JOINTS[2], scaleX)
  const pinky = classifyFinger(hand, FINGER_JOINTS[3], scaleX)

  // Rock: index, middle, and ring curled; pinky not extended.
  if (index.state === -1 && middle.state === -1 && ring.state === -1 && pinky.state !== 1) {
    return { label: 'rock', confidence: pinky.state === -1 ? 0.96 : 0.88 }
  }

  // Scissors: index + middle extended, pinky curled, ring curled (or slightly lifted by tendon coupling).
  if (index.state === 1 && middle.state === 1 && pinky.state === -1) {
    if (ring.state === -1) {
      return { label: 'scissors', confidence: 0.96 }
    }
    if (ring.state === 0 && middle.tipWrist > 0 && ring.tipWrist < middle.tipWrist * MAX_DRAGGED_RING_RATIO) {
      return { label: 'scissors', confidence: 0.86 }
    }
  }

  // Paper: index, middle, and ring extended; pinky extended or relaxed (not curled).
  if (index.state === 1 && middle.state === 1 && ring.state === 1 && pinky.state !== -1) {
    return { label: 'paper', confidence: pinky.state === 1 ? 0.96 : 0.88 }
  }

  // Ambiguous or mid-transition pose: refuse to guess.
  return null
}

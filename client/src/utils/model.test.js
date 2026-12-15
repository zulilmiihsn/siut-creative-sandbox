import { describe, expect, test } from 'bun:test'
import { predictGestureFromLandmarks } from './model.js'

function makeHand({
  index = 'curled',
  middle = 'curled',
  ring = 'curled',
  pinky = 'curled',
  thumbOut = false,
  deg = 0,
  scale = 1,
  aspectX = 1
} = {}) {
  const pts = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
  pts[1] = { x: -0.02, y: -0.02, z: 0 }
  pts[2] = { x: -0.04, y: -0.04, z: 0 }
  pts[3] = thumbOut ? { x: -0.06, y: -0.07, z: 0 } : { x: -0.02, y: -0.06, z: -0.02 }
  pts[4] = thumbOut ? { x: -0.08, y: -0.1, z: 0 } : { x: 0.01, y: -0.07, z: -0.03 }

  const spec = [
    [5, -0.03, -0.08, 0.035, index],
    [9, -0.01, -0.085, 0.04, middle],
    [13, 0.012, -0.08, 0.036, ring],
    [17, 0.034, -0.07, 0.028, pinky]
  ]
  for (const [base, mx, my, len, mode] of spec) {
    pts[base] = { x: mx, y: my, z: 0 }
    if (mode === 'extended') {
      pts[base + 1] = { x: mx, y: my - len, z: 0 }
      pts[base + 2] = { x: mx, y: my - len * 1.7, z: 0 }
      pts[base + 3] = { x: mx, y: my - len * 2.3, z: 0 }
    } else if (mode === 'relaxed') {
      pts[base + 1] = { x: mx, y: my - len, z: -0.005 }
      pts[base + 2] = { x: mx, y: my - len * 1.65, z: -0.015 }
      pts[base + 3] = { x: mx, y: my - len * 2.15, z: -0.028 }
    } else if (mode === 'half') {
      pts[base + 1] = { x: mx, y: my - len * 0.9, z: -0.004 }
      pts[base + 2] = { x: mx, y: my - len * 1.25, z: -0.022 }
      pts[base + 3] = { x: mx, y: my - len * 1.15, z: -0.032 }
    } else {
      pts[base + 1] = { x: mx, y: my - len * 0.7, z: -0.02 }
      pts[base + 2] = { x: mx, y: my - len * 0.1, z: -0.035 }
      pts[base + 3] = { x: mx, y: my + len * 0.25, z: -0.025 }
    }
  }

  const rad = (deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return pts.map(p => ({
    x: ((p.x * cos - p.y * sin) * scale) / aspectX,
    y: (p.x * sin + p.y * cos) * scale,
    z: (p.z * scale) / aspectX
  }))
}

function classify(hand, opts = {}) {
  return predictGestureFromLandmarks([hand], opts.w || 1, opts.h || 1, {
    worldLandmarks: opts.normOnly ? undefined : [hand]
  })?.label ?? null
}

describe('predictGestureFromLandmarks', () => {
  test('classifies rock across orientations, scales, and thumb positions', () => {
    expect(classify(makeHand())).toBe('rock')
    expect(classify(makeHand({ thumbOut: true }))).toBe('rock')
    expect(classify(makeHand({ deg: 90 }))).toBe('rock')
    expect(classify(makeHand({ deg: -90 }))).toBe('rock')
    expect(classify(makeHand({ deg: 180 }))).toBe('rock')
    expect(classify(makeHand({ scale: 0.2 }))).toBe('rock')
    expect(classify(makeHand({ pinky: 'half' }))).toBe('rock')
  })

  test('classifies scissors across orientations, scales, and tendon coupling', () => {
    expect(classify(makeHand({ index: 'extended', middle: 'extended' }))).toBe('scissors')
    expect(classify(makeHand({ index: 'extended', middle: 'extended', deg: 90 }))).toBe('scissors')
    expect(classify(makeHand({ index: 'extended', middle: 'extended', deg: -90 }))).toBe('scissors')
    expect(classify(makeHand({ index: 'extended', middle: 'extended', thumbOut: true }))).toBe('scissors')
    expect(classify(makeHand({ index: 'extended', middle: 'extended', scale: 0.25 }))).toBe('scissors')
    expect(classify(makeHand({ index: 'extended', middle: 'extended', ring: 'half' }))).toBe('scissors')
  })

  test('classifies paper across orientations, cupped fingers, and portrait fallback', () => {
    expect(classify(makeHand({ index: 'extended', middle: 'extended', ring: 'extended', pinky: 'extended', thumbOut: true }))).toBe('paper')
    expect(classify(makeHand({ index: 'extended', middle: 'extended', ring: 'extended', pinky: 'extended' }))).toBe('paper')
    expect(classify(makeHand({ index: 'relaxed', middle: 'relaxed', ring: 'relaxed', pinky: 'relaxed' }))).toBe('paper')
    expect(classify(makeHand({ index: 'extended', middle: 'extended', ring: 'extended', pinky: 'extended', deg: 90 }))).toBe('paper')
    expect(
      classify(
        makeHand({ index: 'extended', middle: 'extended', ring: 'extended', pinky: 'extended', aspectX: 360 / 480 }),
        { normOnly: true, w: 360, h: 480 }
      )
    ).toBe('paper')
  })

  test('rejects ambiguous and mid-transition poses without guessing', () => {
    expect(classify(makeHand({ index: 'extended' }))).toBeNull()
    expect(classify(makeHand({ index: 'extended', middle: 'extended', ring: 'extended' }))).toBeNull()
    expect(classify(makeHand({ index: 'half', middle: 'half', ring: 'half', pinky: 'half' }))).toBeNull()
    expect(classify(makeHand({ index: 'extended', pinky: 'extended' }))).toBeNull()
    expect(predictGestureFromLandmarks([])).toBeNull()
  })
})

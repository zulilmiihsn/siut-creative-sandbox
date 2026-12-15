// Singleton lazy MediaPipe Hands manager.
// Keeps the compiled WASM graph resident across camera toggles (0% CPU when idle)
// so re-opening the camera skips re-downloading and re-initializing ~7 MB of assets.

const MEDIAPIPE_VERSION = '0.4.1675469240'
const MEDIAPIPE_CDNS = ['cdn.jsdelivr.net/npm', 'unpkg.com']
const MAX_INFER_WIDTH = 320
const CDN_TIMEOUT_MS = 18000

const HAND_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]
]

let instance = null
let readyPromise = null
let activeListener = null
let preconnected = false
let workCanvas = null
let workCtx = null
let sendChain = Promise.resolve()

function withTimeout(promise, ms) {
  let timer = null
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('MediaPipe load timeout')), ms)
    })
  ]).finally(() => clearTimeout(timer))
}

export function preconnectMediaPipe() {
  if (preconnected || typeof document === 'undefined') return
  preconnected = true
  const link = document.createElement('link')
  link.rel = 'preconnect'
  link.href = 'https://cdn.jsdelivr.net'
  link.crossOrigin = ''
  document.head.appendChild(link)
}

export function isDetectorReady() {
  return instance !== null
}

function getWorkCanvas(width, height) {
  if (!workCanvas) {
    workCanvas = document.createElement('canvas')
    workCtx = workCanvas.getContext('2d', { alpha: false, desynchronized: true })
  }
  const scale = width > MAX_INFER_WIDTH ? MAX_INFER_WIDTH / width : 1
  const targetW = Math.max(64, Math.round(width * scale))
  const targetH = Math.max(48, Math.round(height * scale))
  if (workCanvas.width !== targetW || workCanvas.height !== targetH) {
    workCanvas.width = targetW
    workCanvas.height = targetH
  }
  return workCanvas
}

async function createAndWarmInstance() {
  const mod = await import('@mediapipe/hands')
  const HandsCtor = mod.Hands || mod.default?.Hands || globalThis.Hands
  if (!HandsCtor) throw new Error('MediaPipe Hands unavailable')

  const warmup = getWorkCanvas(64, 48)
  workCtx?.fillRect(0, 0, warmup.width, warmup.height)

  let lastError = null
  for (const cdn of MEDIAPIPE_CDNS) {
    let candidate = null
    try {
      candidate = new HandsCtor({
        locateFile: file => `https://${cdn}/@mediapipe/hands@${MEDIAPIPE_VERSION}/${file}`
      })
      candidate.setOptions({
        selfieMode: true,
        maxNumHands: 1,
        modelComplexity: 0,
        minDetectionConfidence: 0.6,
        minTrackingConfidence: 0.6
      })
      candidate.onResults(results => {
        activeListener?.(results)
      })
      await withTimeout(
        candidate.initialize().then(() => candidate.send({ image: warmup })),
        CDN_TIMEOUT_MS
      )
      instance = candidate
      return instance
    } catch (err) {
      lastError = err
      if (candidate) {
        Promise.resolve().then(() => candidate.close()).catch(() => {})
      }
    }
  }
  throw lastError || new Error('MediaPipe initialization failed')
}

export function ensureDetector() {
  if (instance) return Promise.resolve(instance)
  if (!readyPromise) {
    readyPromise = createAndWarmInstance().catch(err => {
      readyPromise = null
      throw err
    })
  }
  return readyPromise
}

// Serializes MediaPipe calls so overlapping frames never corrupt WASM graph state.
export function detectVideoFrame(video, listener) {
  const run = async () => {
    if (!instance || !video || video.readyState < 2 || video.paused) return
    const vw = video.videoWidth
    const vh = video.videoHeight
    if (!vw || !vh) return
    const target = getWorkCanvas(vw, vh)
    if (!workCtx) return
    workCtx.drawImage(video, 0, 0, target.width, target.height)
    activeListener = listener
    try {
      await instance.send({ image: target })
    } finally {
      activeListener = null
    }
  }
  const task = sendChain.then(run)
  sendChain = task.catch(() => {})
  return task
}

export function resetDetector() {
  const stale = instance
  instance = null
  readyPromise = null
  activeListener = null
  if (stale) {
    Promise.resolve().then(() => stale.close()).catch(() => {})
  }
}

// Batched Canvas2D skeleton overlay (2 GPU path flushes per frame).
export function drawHandOverlay(ctx, canvas, video, points, hadOverlay) {
  if (!ctx) return false
  const width = video.videoWidth
  const height = video.videoHeight
  if (!width || !height) return hadOverlay

  let drew = hadOverlay
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
    drew = false
  }

  if (!points?.length) {
    if (drew) ctx.clearRect(0, 0, width, height)
    return false
  }

  ctx.clearRect(0, 0, width, height)
  ctx.strokeStyle = 'rgba(255, 242, 206, 0.72)'
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let i = 0; i < HAND_BONES.length; i++) {
    const a = points[HAND_BONES[i][0]]
    const b = points[HAND_BONES[i][1]]
    if (!a || !b) continue
    ctx.moveTo(a.x * width, a.y * height)
    ctx.lineTo(b.x * width, b.y * height)
  }
  ctx.stroke()

  ctx.fillStyle = '#fff2ce'
  ctx.beginPath()
  for (let i = 0; i < points.length; i++) {
    const x = points[i].x * width
    const y = points[i].y * height
    ctx.moveTo(x + 3, y)
    ctx.arc(x, y, 3, 0, Math.PI * 2)
  }
  ctx.fill()
  return true
}

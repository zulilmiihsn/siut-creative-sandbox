import { useEffect, useRef, useState } from 'react'
import { IDLE_CAMERA_MS } from '../constants/arena.js'
import {
  detectVideoFrame,
  drawHandOverlay,
  ensureDetector,
  isDetectorReady,
  resetDetector
} from '../utils/handDetector.js'
import { predictGestureFromLandmarks } from '../utils/model.js'
import { socket } from '../utils/socket.js'

const REQUIRED_STREAK = 3
const MIN_LOCK_CONFIDENCE = 0.8
const MAX_PALM_SHIFT = 0.08
const VIDEO_STARTUP_TIMEOUT_MS = 10000
const MODEL_STARTUP_TIMEOUT_MS = 38000
const TRACK_MUTE_TIMEOUT_MS = 3000

function getScanIntervalMs() {
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches
  const lowCpu = (navigator.hardwareConcurrency || 4) <= 4
  const lowMemory = (navigator.deviceMemory || 8) <= 4
  return coarsePointer || lowCpu || lowMemory ? 167 : 125
}

async function openVideoStream(deviceId) {
  const base = deviceId
    ? { deviceId: { exact: deviceId } }
    : { facingMode: { ideal: 'user' } }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        ...base,
        width: { ideal: 480, max: 640 },
        height: { ideal: 360, max: 480 },
        frameRate: { ideal: 12, max: 15 }
      },
      audio: false
    })
  } catch (err) {
    if (err.name !== 'OverconstrainedError') throw err
    return navigator.mediaDevices.getUserMedia({
      video: {
        ...base,
        width: { ideal: 480 },
        height: { ideal: 360 }
      },
      audio: false
    })
  }
}

export function useCameraSession({ roomId, countdown, playing, ready, onCamera, onSubmit }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const playingRef = useRef(false)
  const submittedRef = useRef(false)
  const wakeDetectorRef = useRef(null)

  const [source, setSource] = useState(null)
  const [status, setStatus] = useState('off')
  const [devices, setDevices] = useState([])
  const [selected, setSelected] = useState('')
  const [candidate, setCandidate] = useState(null)
  const [locked, setLocked] = useState(null)

  const live = status === 'live'
  const preview = live || status === 'loading'
  const inRound = playing || countdown > 0

  function activate(deviceId) {
    if (document.hidden) return
    setSelected(deviceId)
    setStatus('pending')
    setSource({ id: deviceId })
  }

  function stop(reason) {
    setSource(null)
    setStatus(reason)
  }

  useEffect(() => {
    onCamera(live)
  }, [live, onCamera])

  // Immediately release camera hardware when tab is hidden or page unloads.
  useEffect(() => {
    if (!source) return
    const handleVisibility = () => {
      if (document.hidden) stop('idle')
    }
    const handleLeave = () => stop('idle')
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', handleLeave)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pagehide', handleLeave)
    }
  }, [source])

  // Auto-sleep camera after prolonged idle time outside active rounds.
  useEffect(() => {
    if (!live || inRound) return
    const timer = setTimeout(() => stop('idle'), IDLE_CAMERA_MS)
    return () => clearTimeout(timer)
  }, [live, inRound, ready])

  useEffect(() => {
    playingRef.current = playing
    if (!playing) {
      submittedRef.current = false
      setCandidate(null)
      setLocked(null)
      const canvas = canvasRef.current
      if (canvas?.width && canvas?.height) {
        canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
      }
    }
    wakeDetectorRef.current?.()
  }, [playing])

  useEffect(() => {
    if (!source) return
    let active = true
    let stream = null
    let frameTimer = null
    let muteTimer = null
    let startupTimer = null
    let sending = false
    let lastVideoTime = -1
    let previousGesture = null
    let streak = 0
    let hasLastPalm = false
    let lastPalmX = 0
    let lastPalmY = 0
    let shownCandidate = null
    let hadOverlay = false

    const video = videoRef.current
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const scanIntervalMs = getScanIntervalMs()

    function fail(reason) {
      if (!active) return
      active = false
      stop(reason)
    }

    function setShownCandidate(next) {
      if (shownCandidate === next) return
      shownCandidate = next
      setCandidate(next)
    }

    function resetTracking() {
      previousGesture = null
      streak = 0
      hasLastPalm = false
      setShownCandidate(null)
    }

    function onResults(results) {
      if (!active || document.hidden || !playingRef.current || submittedRef.current) return
      const hand = results.multiHandLandmarks?.[0]
      hadOverlay = drawHandOverlay(ctx, canvas, video, hand, hadOverlay)
      if (!hand?.length) {
        resetTracking()
        return
      }

      const palm = hand[9] || hand[0]
      const moved = hasLastPalm && Math.hypot(palm.x - lastPalmX, palm.y - lastPalmY) > MAX_PALM_SHIFT
      hasLastPalm = true
      lastPalmX = palm.x
      lastPalmY = palm.y

      const prediction = predictGestureFromLandmarks([hand], canvas.width, canvas.height, {
        worldLandmarks: results.multiHandWorldLandmarks
      })
      const gesture = prediction?.confidence >= MIN_LOCK_CONFIDENCE ? prediction.label : null
      setShownCandidate(gesture)

      if (!gesture) {
        previousGesture = null
        streak = 0
        return
      }
      if (moved || gesture !== previousGesture) {
        previousGesture = gesture
        streak = 1
        return
      }

      streak += 1
      if (streak < REQUIRED_STREAK) return

      submittedRef.current = true
      setLocked(gesture)
      onSubmit(true)
      socket.emit('submit-gesture', { roomId, gesture })
    }

    function shouldScan() {
      return active && !document.hidden && playingRef.current && !submittedRef.current
    }

    async function scan() {
      if (!shouldScan() || sending) return
      sending = true
      try {
        if (video.readyState >= 2 && !video.paused && video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime
          await detectVideoFrame(video, onResults)
        }
      } catch {
        resetDetector()
        fail('error')
      } finally {
        sending = false
        if (shouldScan()) {
          frameTimer = setTimeout(scan, scanIntervalMs)
        }
      }
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) return fail('busy')
      let loadingModel = false
      try {
        stream = await openVideoStream(source.id)
        if (!active || document.hidden) {
          stream.getTracks().forEach(track => track.stop())
          return fail('idle')
        }

        const [track] = stream.getVideoTracks()
        if (!track) return fail('busy')

        // Warm the singleton detector in parallel while the video element starts playing.
        const detectorTask = ensureDetector()
        detectorTask.catch(() => {})

        track.onended = () => fail('interrupted')
        track.onmute = () => {
          clearTimeout(muteTimer)
          muteTimer = setTimeout(() => fail('interrupted'), TRACK_MUTE_TIMEOUT_MS)
        }
        track.onunmute = () => clearTimeout(muteTimer)
        if (track.muted) track.onmute()

        setSelected(track.getSettings?.().deviceId || source.id)
        navigator.mediaDevices.enumerateDevices?.()
          .then(list => {
            if (active) setDevices(list.filter(d => d.kind === 'videoinput' && d.deviceId))
          })
          .catch(() => {})

        startupTimer = setTimeout(() => fail('interrupted'), VIDEO_STARTUP_TIMEOUT_MS)
        video.srcObject = stream
        video.muted = true
        await video.play()
        if (!active) return
        if (video.readyState < 2) {
          await new Promise(resolve => {
            video.onloadeddata = resolve
          })
        }
        if (!active) return
        clearTimeout(startupTimer)

        if (!isDetectorReady()) {
          loadingModel = true
          setStatus('loading')
          startupTimer = setTimeout(() => {
            resetDetector()
            fail('error')
          }, MODEL_STARTUP_TIMEOUT_MS)
          await detectorTask
          if (!active) return
          clearTimeout(startupTimer)
        }

        setStatus('live')
        wakeDetectorRef.current = () => {
          resetTracking()
          clearTimeout(frameTimer)
          if (shouldScan()) scan()
        }
        wakeDetectorRef.current()
      } catch (err) {
        if (!active) return
        if (loadingModel) {
          resetDetector()
          fail('error')
        } else if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
          fail('denied')
        } else {
          if (err.name === 'OverconstrainedError' || err.name === 'NotFoundError') {
            setSelected('')
          }
          fail('busy')
        }
      }
    }

    start()
    return () => {
      active = false
      wakeDetectorRef.current = null
      clearTimeout(frameTimer)
      clearTimeout(muteTimer)
      clearTimeout(startupTimer)
      stream?.getTracks().forEach(track => {
        track.onended = null
        track.onmute = null
        track.onunmute = null
        track.stop()
      })
      video.onloadeddata = null
      video.srcObject = null
      if (ctx && canvas.width && canvas.height) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
      }
    }
  }, [source, roomId, onSubmit])

  return {
    videoRef,
    canvasRef,
    status,
    devices,
    selected,
    candidate,
    locked,
    live,
    preview,
    inRound,
    activate,
    stop
  }
}

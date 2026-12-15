import { useEffect, useState } from 'react'
import { GESTURE_LABELS, INVITE_FEEDBACK_MS, RESULT_OVERLAY_MS } from '../constants/arena.js'
import { DEFAULT_PLAYER_NAME, getSavedPlayerName } from '../constants/game.js'
import { preconnectMediaPipe } from '../utils/handDetector.js'
import { socket } from '../utils/socket.js'

export function getOutcomeLabel(result, selfId) {
  if (!result) return ''
  if (result.result.type === 'draw') return 'Seri!'
  return result.result.winner === selfId ? 'Kamu menang!' : 'Kamu kalah!'
}

export function getMatchupLabel(result, selfId, fallbackRivalId) {
  if (!result) return ''
  const rivalId = result.players?.find(id => id !== selfId) ?? fallbackRivalId
  const mine = GESTURE_LABELS[result.gestures?.[selfId]] || '-'
  const theirs = GESTURE_LABELS[result.gestures?.[rivalId]] || '-'
  return `${mine} vs ${theirs}`
}

export function getArenaStatus({ connected, self, rival, countdown, playing, submitted, camera, ready, timedOut, result }) {
  if (!connected) return 'Menyambung ulang…'
  if (!self) return 'Masuk arena…'
  if (!rival) return 'Menunggu lawan'
  if (countdown > 0) return 'Bersiap!'
  if (playing) return submitted ? 'Terkunci! Tunggu lawan.' : 'Tunjukkan tanganmu!'
  if (!camera) return 'Siapkan kamera'
  if (ready) return 'Menunggu lawan siap'
  if (timedOut) return 'Waktu habis!'
  if (result) return 'Duel lagi?'
  return 'Siap bertanding?'
}

export function getArenaHint({ rival, camera, locked, timedOut }) {
  if (!rival) return 'Ajak teman lewat link atau kode room.'
  if (!camera) return 'Aktifkan kamera. Jika gambar dicoret, periksa penutup lensa dan tombol privasi.'
  if (locked) return 'Tahan satu pose sampai gerakan terkunci.'
  if (timedOut) return 'Belum semua gerakan terbaca. Coba lagi.'
  return 'Saat hitungan habis, tunjukkan batu, gunting, atau kertas.'
}

export function useGameRoom({ roomId, connected, navigate }) {
  const [players, setPlayers] = useState([])
  const [readyMap, setReadyMap] = useState({})
  const [countdown, setCountdown] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [camera, setCamera] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState(null)
  const [overlay, setOverlay] = useState(false)
  const [score, setScore] = useState({})
  const [invite, setInvite] = useState('')
  const [timedOut, setTimedOut] = useState(false)
  const [round, setRound] = useState(1)

  const self = players.find(player => player.id === socket.id)
  const rival = players.find(player => player.id !== socket.id)
  const ready = Boolean(readyMap[socket.id])
  const locked = playing || countdown > 0
  const link = `${window.location.origin}/room/${roomId}`

  useEffect(() => {
    preconnectMediaPipe()
  }, [])

  useEffect(() => {
    let active = true
    let overlayTimer = null
    let inRound = false

    function resetRound() {
      inRound = false
      setPlaying(false)
      setSubmitted(false)
      setCountdown(0)
    }

    function join() {
      const name = getSavedPlayerName().trim() || DEFAULT_PLAYER_NAME
      socket.emit('join-room', { roomId, name }, reply => {
        if (!active || !reply?.error || reply.error === 'OFFLINE') return
        const notice = reply.error === 'ROOM_FULL'
          ? 'Room sudah penuh.'
          : 'Room sudah ditutup atau kodenya salah.'
        navigate('/', { replace: true, state: { notice } })
      })
    }

    const events = {
      'room-update': payload => {
        setPlayers(payload.players)
        if (payload.players.length < 2) {
          resetRound()
          setScore({})
          setRound(1)
          setResult(null)
          setOverlay(false)
          setTimedOut(false)
        }
      },
      'ready-update': payload => {
        setReadyMap(payload.ready)
        if (!payload.ready[socket.id]) {
          if (inRound) setTimedOut(true)
          resetRound()
        }
      },
      'countdown-start': payload => {
        setTimedOut(false)
        setOverlay(false)
        setCountdown(payload.countdown)
      },
      'round-start': () => {
        inRound = true
        setCountdown(0)
        setPlaying(true)
      },
      'round-result': payload => {
        resetRound()
        setResult(payload)
        setRound(prev => prev + 1)
        const winner = payload.result.winner
        if (winner) {
          setScore(prev => ({ ...prev, [winner]: (prev[winner] || 0) + 1 }))
        }
        setOverlay(true)
        clearTimeout(overlayTimer)
        overlayTimer = setTimeout(() => setOverlay(false), RESULT_OVERLAY_MS)
      }
    }

    const bindings = Object.entries(events).map(([event, handler]) => {
      const receive = data => {
        if (data.roomId === roomId) handler(data)
      }
      socket.on(event, receive)
      return [event, receive]
    })

    function handleDisconnect() {
      resetRound()
      setCamera(false)
      setRound(1)
      setPlayers([])
      setScore({})
      setReadyMap({})
      setResult(null)
      setOverlay(false)
    }

    socket.on('connect', join)
    socket.on('disconnect', handleDisconnect)
    if (socket.connected) join()

    return () => {
      active = false
      clearTimeout(overlayTimer)
      bindings.forEach(([event, handler]) => socket.off(event, handler))
      socket.off('connect', join)
      socket.off('disconnect', handleDisconnect)
      if (socket.connected) socket.emit('leave-room', { roomId })
    }
  }, [roomId, navigate])

  useEffect(() => {
    if (invite !== 'copied') return
    const timer = setTimeout(() => setInvite(''), INVITE_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [invite])

  // Automatically clear ready state if camera turns off before countdown begins.
  useEffect(() => {
    if (!camera && ready && connected && !locked) {
      socket.emit('set-ready', { roomId, ready: false })
    }
  }, [camera, ready, connected, locked, roomId])

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setInvite('copied')
    } catch {
      setInvite('manual')
    }
  }

  function toggleReady() {
    socket.emit('set-ready', { roomId, ready: !ready })
  }

  return {
    self,
    rival,
    readyMap,
    ready,
    countdown,
    playing,
    camera,
    setCamera,
    submitted,
    setSubmitted,
    locked,
    result,
    overlay,
    setOverlay,
    score,
    invite,
    round,
    link,
    outcome: getOutcomeLabel(result, socket.id),
    matchup: getMatchupLabel(result, socket.id, rival?.id),
    statusMessage: getArenaStatus({
      connected,
      self,
      rival,
      countdown,
      playing,
      submitted,
      camera,
      ready,
      timedOut,
      result
    }),
    hintMessage: getArenaHint({ rival, camera, locked, timedOut }),
    copyLink,
    toggleReady
  }
}

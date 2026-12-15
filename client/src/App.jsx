import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import {
  ArrowLeft,
  CircleHelp,
  Hand,
  HandMetal,
  Scissors,
  Signal,
  Volume2,
  VolumeX,
  X,
  Zap
} from 'lucide-react'
import { getStoredSoundEnabled, setStoredSoundEnabled } from './constants/game.js'
import Home from './pages/Home.jsx'
import { socket } from './utils/socket.js'
import { SOUND_CUES, playCue, suspendAudio } from './utils/sound.js'

const GameRoom = lazy(() => import('./pages/GameRoom.jsx'))

export default function App() {
  const location = useLocation()
  const inRoom = location.pathname.startsWith('/room/')
  const helpDialogRef = useRef(null)
  const [connected, setConnected] = useState(socket.connected)
  const [soundEnabled, setSoundEnabled] = useState(getStoredSoundEnabled)

  useEffect(() => {
    const handleConnect = () => setConnected(true)
    const handleDisconnect = () => setConnected(false)
    const handleTick = () => {
      if (soundEnabled) playCue(SOUND_CUES.tick)
    }
    const handleStart = () => {
      if (soundEnabled) playCue(SOUND_CUES.roundStart)
    }
    const handleFinish = ({ result }) => {
      if (!soundEnabled) return
      const cue = result.type === 'draw'
        ? SOUND_CUES.draw
        : result.winner === socket.id
          ? SOUND_CUES.win
          : SOUND_CUES.lose
      playCue(cue)
    }

    const events = {
      connect: handleConnect,
      disconnect: handleDisconnect,
      'countdown-start': handleTick,
      'round-start': handleStart,
      'round-result': handleFinish
    }
    Object.entries(events).forEach(([event, fn]) => socket.on(event, fn))
    setConnected(socket.connected)
    return () => Object.entries(events).forEach(([event, fn]) => socket.off(event, fn))
  }, [soundEnabled])

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) suspendAudio()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  function toggleSound() {
    const next = !soundEnabled
    if (next) {
      if (!playCue(SOUND_CUES.enable, { unlock: true })) {
        setSoundEnabled(false)
        setStoredSoundEnabled(false)
        return
      }
    } else {
      suspendAudio()
    }
    setSoundEnabled(next)
    setStoredSoundEnabled(next)
  }

  function openHelp() {
    const dialog = helpDialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }

  return (
    <div
      className="shell"
      onClickCapture={event => {
        if (soundEnabled && event.target.closest('button:not(.sound), a')) {
          if (!playCue(SOUND_CUES.click, { unlock: true })) setSoundEnabled(false)
        }
      }}
    >
      <header className="top">
        {inRoom ? (
          <Link to="/" className="control">
            <ArrowLeft aria-hidden="true" /> Lobi
          </Link>
        ) : (
          <div className="connection" role="status">
            <Signal size={21} strokeWidth={3} aria-hidden="true" />
            {connected ? 'Terhubung' : 'Menghubungkan…'}
          </div>
        )}

        <div className="actions">
          <button
            type="button"
            className="control sound"
            aria-label="Efek suara"
            title={soundEnabled ? 'Matikan suara' : 'Aktifkan suara'}
            aria-pressed={soundEnabled}
            onClick={toggleSound}
          >
            {soundEnabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          </button>
          <button type="button" className="control" onClick={openHelp}>
            <CircleHelp aria-hidden="true" /> Cara main
          </button>
        </div>
      </header>

      <main>
        <Routes>
          <Route
            path="/room/:roomId"
            element={
              <Suspense fallback={<div className="routeLoading" role="status">Memuat arena…</div>}>
                <GameRoom connected={connected} key={location.pathname} />
              </Suspense>
            }
          />
          <Route path="*" element={<Home connected={connected} />} />
        </Routes>
      </main>

      <dialog
        ref={helpDialogRef}
        aria-labelledby="rules"
        className="ticket guide"
        onClick={event => {
          if (event.target === helpDialogRef.current) helpDialogRef.current.close()
        }}
      >
        <div>
          <div className="ticketHead">
            <h2 id="rules">
              <Zap fill="currentColor" aria-hidden="true" /> Cara main
            </h2>
            <button
              type="button"
              aria-label="Tutup"
              className="icon"
              onClick={() => helpDialogRef.current?.close()}
            >
              <X aria-hidden="true" />
            </button>
          </div>
          <div className="pad">
            <ol>
              <li>Pilih nama, lalu buat room atau gabung ke room teman.</li>
              <li>
                Tekan <b>Aktifkan kamera</b> dan izinkan akses. Setelah lawan masuk dan satu tangan
                terlihat jelas, tekan <b>Siap</b>.
              </li>
              <li>Saat hitungan habis, tahan satu pose sampai gerakanmu terkunci.</li>
            </ol>
            <div className="rules">
              <span>
                <HandMetal aria-hidden="true" /> Batu mematahkan gunting
              </span>
              <span>
                <Scissors aria-hidden="true" /> Gunting memotong kertas
              </span>
              <span>
                <Hand aria-hidden="true" /> Kertas membungkus batu
              </span>
            </div>
            <button
              type="button"
              className="action primary"
              onClick={() => helpDialogRef.current?.close()}
            >
              Mengerti
            </button>
          </div>
        </div>
      </dialog>
    </div>
  )
}

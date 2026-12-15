import { useRef } from 'react'
import {
  Camera,
  CameraOff,
  CircleHelp,
  LockKeyhole,
  RefreshCw,
  ScanFace,
  SwitchCamera,
  X
} from 'lucide-react'
import { CAMERA_STATE_COPY, FAILED_CAMERA_STATES, GESTURE_LABELS } from '../constants/arena.js'
import { useCameraSession } from '../hooks/useCameraSession.js'

function getGestureBadgeText({ locked, live, playing, candidate }) {
  if (locked) return GESTURE_LABELS[locked]
  if (!live) return 'Menyiapkan deteksi…'
  if (!playing) return 'Pratinjau · Hemat daya'
  return candidate ? `Tahan: ${GESTURE_LABELS[candidate]}…` : 'Tunjukkan tangan'
}

export default function CameraFeed({ roomId, countdown, playing, ready, onCamera, onSubmit }) {
  const helpDialogRef = useRef(null)
  const {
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
  } = useCameraSession({ roomId, countdown, playing, ready, onCamera, onSubmit })

  const failed = FAILED_CAMERA_STATES.has(status)
  const [title, hint] = CAMERA_STATE_COPY[status] || ['', '']

  function openHelp() {
    const dialog = helpDialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }

  return (
    <>
      <video
        ref={videoRef}
        className="camVideo"
        muted
        playsInline
        autoPlay
        aria-label="Pratinjau kamera"
      />
      <canvas ref={canvasRef} className="camPoints" aria-hidden="true" />

      {!preview && (
        <div className="camMessage" role="status">
          <CameraOff size={38} aria-hidden="true" />
          <strong>{title}</strong>
          <p>{hint}</p>
          {status === 'pending' ? (
            <button type="button" className="control" onClick={() => stop('off')}>
              Batal
            </button>
          ) : (
            <button type="button" className="control" onClick={() => activate(selected)}>
              {failed ? <RefreshCw aria-hidden="true" /> : <Camera aria-hidden="true" />}
              {failed ? 'Coba lagi' : 'Aktifkan kamera'}
            </button>
          )}
        </div>
      )}

      {(preview || failed) && !inRound && (
        <div className="camTools">
          <button
            type="button"
            className="control"
            aria-label="Bantuan kamera"
            onClick={openHelp}
          >
            <CircleHelp aria-hidden="true" />
          </button>
          {devices.length > 1 && (
            <label className="control">
              <SwitchCamera aria-hidden="true" />
              <select
                aria-label="Pilih kamera"
                value={selected}
                onChange={event => activate(event.target.value)}
              >
                {devices.map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Kamera ${index + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          {preview && (
            <button
              type="button"
              className="control"
              aria-label="Matikan kamera"
              onClick={() => stop('off')}
            >
              <CameraOff aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {preview && (
        <div className="gesture" aria-live={playing ? 'polite' : 'off'}>
          {locked ? <LockKeyhole aria-hidden="true" /> : <ScanFace aria-hidden="true" />}
          {getGestureBadgeText({ locked, live, playing, candidate })}
        </div>
      )}

      {countdown > 0 && (
        <div key={countdown} role="status" className="countdown">
          {countdown}
        </div>
      )}

      <dialog
        className="ticket guide"
        ref={helpDialogRef}
        aria-labelledby="camHelp"
        onClick={event => {
          if (event.target === helpDialogRef.current) helpDialogRef.current.close()
        }}
      >
        <div className="ticketHead">
          <h2 id="camHelp">Kamera tertutup?</h2>
          <button
            type="button"
            className="icon"
            aria-label="Tutup"
            onClick={() => helpDialogRef.current?.close()}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="pad">
          <ol>
            <li>Geser penutup lensa hingga terbuka. Cek tombol bergambar kamera dicoret di keyboard.</li>
            <li>Jika ada beberapa kamera, pilih kamera fisik lewat tombol ganti kamera.</li>
            <li>Tutup aplikasi video lain dan periksa gambar di aplikasi Kamera perangkat.</li>
          </ol>
          <p>Kamera berhenti setelah 45 detik tanpa ronde atau saat kamu meninggalkan tab.</p>
        </div>
      </dialog>
    </>
  )
}

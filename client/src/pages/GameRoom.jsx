import { useNavigate, useParams } from 'react-router-dom'
import { Check, Copy, Crown, Link2, LoaderCircle, Swords, UserRound, X, Zap } from 'lucide-react'
import CameraFeed from '../components/CameraFeed.jsx'
import { useGameRoom } from '../hooks/useGameRoom.js'

function getReadyButtonLabel({ locked, ready, result }) {
  if (locked) return 'Duel berlangsung'
  if (ready) return 'Batal siap'
  if (result) return 'Siap lagi'
  return 'Siap'
}

export default function GameRoom({ connected }) {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const {
    self,
    rival,
    readyMap,
    ready,
    countdown,
    playing,
    camera,
    setCamera,
    setSubmitted,
    locked,
    result,
    overlay,
    setOverlay,
    score,
    invite,
    round,
    link,
    outcome,
    matchup,
    statusMessage,
    hintMessage,
    copyLink,
    toggleReady
  } = useGameRoom({ roomId, connected, navigate })

  const competitors = [self, rival]

  return (
    <section className="arena">
      <div className="board">
        {competitors.map((player, index) => (
          <div key={index} className={`competitor p${index}`}>
            <div className="face" aria-hidden="true">
              <UserRound />
            </div>
            <div className="player">
              <strong>{player?.name || (index ? 'Cari lawan…' : 'Kamu')}</strong>
              <small>
                {index ? 'Lawan' : 'Kamu'}
                {player && (readyMap[player.id] ? ' · Siap' : ' · Belum siap')}
              </small>
            </div>
            <b>{score[player?.id] || 0}</b>
          </div>
        ))}
        <div className="versus" aria-hidden="true">VS</div>
      </div>

      <div className="match">
        <div className="screen">
          {connected && self ? (
            <CameraFeed
              roomId={roomId}
              countdown={countdown}
              playing={playing}
              ready={ready}
              onCamera={setCamera}
              onSubmit={setSubmitted}
            />
          ) : (
            <div className="camMessage" role="status">
              <LoaderCircle className="spin" aria-hidden="true" />
              {statusMessage}
            </div>
          )}

          {overlay && result && (
            <div role="status" className="win">
              <button
                type="button"
                className="control"
                aria-label="Tutup hasil"
                onClick={() => setOverlay(false)}
              >
                <X aria-hidden="true" />
              </button>
              <Crown size={54} aria-hidden="true" />
              <strong>{outcome}</strong>
              <span>{matchup}</span>
            </div>
          )}
        </div>

        <section className="ticket panel">
          <div className="ticketHead">
            <h2>
              <Swords aria-hidden="true" /> Ronde {String(round).padStart(2, '0')}
            </h2>
            <div className="checks" aria-hidden="true" />
          </div>

          <div className="pad">
            <div className="share">
              <div>
                <small>Kode room</small>
                <b>{roomId}</b>
              </div>
              <button type="button" className="control" onClick={copyLink}>
                {invite === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {invite === 'copied' ? 'Tersalin' : 'Salin link'}
              </button>
            </div>

            {invite === 'manual' && (
              <input
                className="manual"
                readOnly
                value={link}
                aria-label="Salin link ini"
                onFocus={event => event.target.select()}
              />
            )}

            <h1 aria-live="polite">{statusMessage}</h1>
            <p>{hintMessage}</p>

            {!rival ? (
              <button
                type="button"
                className="action primary"
                onClick={copyLink}
                disabled={!self || !connected}
              >
                {connected && self ? (
                  <Link2 aria-hidden="true" />
                ) : (
                  <LoaderCircle className="spin" aria-hidden="true" />
                )}
                {invite === 'copied' ? 'Link tersalin' : 'Undang teman'}
              </button>
            ) : (
              <button
                type="button"
                className={`action ${ready ? '' : 'primary'}`}
                disabled={!camera || !connected || locked}
                onClick={toggleReady}
              >
                <Zap fill="currentColor" aria-hidden="true" />
                {getReadyButtonLabel({ locked, ready, result })}
              </button>
            )}
          </div>

          {result && (
            <>
              <div className="tear" aria-hidden="true" />
              <div className="last">
                <b>{outcome}</b>
                <span>{matchup}</span>
              </div>
            </>
          )}
        </section>
      </div>
    </section>
  )
}

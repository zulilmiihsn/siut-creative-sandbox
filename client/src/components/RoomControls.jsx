import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Dices,
  Gamepad2,
  LogIn,
  Plus,
  RefreshCw,
  UserRound,
  UsersRound
} from 'lucide-react'
import {
  MAX_NAME_LENGTH,
  PLAYER_ALIASES,
  ROOM_CODE_PATTERN,
  getSavedPlayerName,
  setSavedPlayerName
} from '../constants/game.js'
import { socket } from '../utils/socket.js'

function getJoinErrorCopy(errorCode) {
  if (errorCode === 'ROOM_FULL') return 'Room sudah penuh. Pilih room lain.'
  if (errorCode === 'ROOM_NOT_FOUND') return 'Room tidak ditemukan. Periksa huruf besar dan kecil.'
  return 'Koneksi terputus. Coba lagi.'
}

export default function RoomControls({ connected, notice }) {
  const navigate = useNavigate()
  const nameInputRef = useRef(null)
  const [name, setName] = useState(getSavedPlayerName)
  const [rooms, setRooms] = useState([])
  const [busy, setBusy] = useState('')
  const [joinMode, setJoinMode] = useState(false)
  const [code, setCode] = useState('')
  const [hint, setHint] = useState(notice || '')
  const [refreshing, setRefreshing] = useState(false)

  function refreshRooms() {
    if (!socket.connected) return
    setRefreshing(true)
    socket.emit('list-rooms', reply => {
      setRooms(reply?.rooms || [])
      setRefreshing(false)
    })
  }

  useEffect(() => {
    if (!connected) {
      setBusy('')
      setRooms([])
      return
    }
    refreshRooms()
    socket.on('rooms-update', refreshRooms)
    return () => socket.off('rooms-update', refreshRooms)
  }, [connected])

  function enterRoom(roomId) {
    if (!connected || busy) return
    const player = name.trim()
    if (!player) {
      nameInputRef.current?.focus()
      setHint('Isi nama pemain dulu.')
      return
    }
    if (roomId !== undefined && !ROOM_CODE_PATTERN.test(roomId)) {
      setHint('Kode room harus 6 karakter.')
      return
    }

    setBusy(roomId || 'create')
    setHint('')
    setSavedPlayerName(player)

    socket.emit(roomId ? 'join-room' : 'create-room', { name: player, roomId }, reply => {
      setBusy('')
      const target = roomId ? (reply?.ok && roomId) : reply?.roomId
      if (target) {
        navigate(`/room/${target}`)
      } else {
        setHint(getJoinErrorCopy(reply?.error))
      }
    })
  }

  function randomizeName() {
    const choices = PLAYER_ALIASES.filter(alias => alias !== name)
    setName(choices[Math.floor(Math.random() * choices.length)])
    setHint('')
  }

  const disabled = !connected || Boolean(busy)

  return (
    <section className="ticket setup" aria-labelledby="lobby-title">
      <div className="ticketHead">
        <h2 id="lobby-title">
          <Gamepad2 aria-hidden="true" /> Lobi duel
        </h2>
        <div className="checks" aria-hidden="true" />
        <span className="mode">1 VS 1</span>
      </div>

      <form
        className="pad"
        onSubmit={event => {
          event.preventDefault()
          enterRoom(joinMode ? code.trim() : undefined)
        }}
      >
        <label htmlFor="name">Nama pemain</label>
        <div className="field">
          <UserRound aria-hidden="true" />
          <input
            id="name"
            ref={nameInputRef}
            value={name}
            autoComplete="nickname"
            placeholder="Masukkan namamu"
            maxLength={MAX_NAME_LENGTH}
            onChange={event => {
              setName(event.target.value)
              setHint('')
            }}
          />
          <button
            type="button"
            aria-label="Acak nama"
            className="icon dice"
            title="Acak nama"
            onClick={randomizeName}
          >
            <Dices aria-hidden="true" />
          </button>
        </div>

        {joinMode && (
          <div className="codeInput">
            <label htmlFor="code">Kode room</label>
            <div className="field">
              <input
                id="code"
                autoFocus
                autoCapitalize="none"
                spellCheck="false"
                maxLength={6}
                value={code}
                placeholder="6 karakter"
                onChange={event => {
                  setCode(event.target.value)
                  setHint('')
                }}
              />
            </div>
          </div>
        )}

        {hint && (
          <p className="error" role="alert">
            {hint}
          </p>
        )}

        <div className="playButtons">
          <button className="action primary" disabled={disabled} type="submit">
            {joinMode ? <LogIn aria-hidden="true" /> : <Plus aria-hidden="true" />}
            {busy ? 'Memuat…' : joinMode ? 'Masuk room' : 'Buat room'}
          </button>
          <button
            type="button"
            className="action"
            disabled={Boolean(busy)}
            onClick={() => {
              setJoinMode(prev => !prev)
              setHint('')
            }}
          >
            {joinMode ? <ArrowLeft aria-hidden="true" /> : <LogIn aria-hidden="true" />}
            {joinMode ? 'Kembali' : 'Gabung room'}
          </button>
        </div>
      </form>

      <div className="tear" aria-hidden="true" />

      <section className="openRooms">
        <div className="roomHead">
          <UsersRound aria-hidden="true" size={20} />
          <h3>Room terbuka</h3>
          <span className="count">{rooms.length}</span>
          <button
            type="button"
            className="icon refresh"
            disabled={!connected || refreshing}
            aria-label="Perbarui daftar room"
            onClick={refreshRooms}
          >
            <RefreshCw size={18} aria-hidden="true" />
          </button>
        </div>

        {!connected || refreshing ? (
          <div role="status" className="waiting">
            {connected ? 'Mencari room…' : 'Menghubungkan ke lobi…'}
          </div>
        ) : rooms.length > 0 ? (
          <div className="roomList">
            {rooms.map(room => (
              <button
                key={room.id}
                type="button"
                disabled={disabled}
                onClick={() => enterRoom(room.id)}
              >
                <b>{room.id}</b>
                <span>{room.playerCount}/2 pemain</span>
                Gabung <ArrowRight size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : (
          <p className="waiting">Belum ada room. Bikin yang pertama!</p>
        )}
      </section>

      <p className="privacy">
        <Camera size={17} aria-hidden="true" /> Video kamera hanya di perangkatmu.
      </p>
    </section>
  )
}

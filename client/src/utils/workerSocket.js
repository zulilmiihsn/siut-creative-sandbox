// Lightweight WebSocket adapter matching the Socket.IO client subset used by the app.
const INITIAL_RETRY_MS = 500
const MAX_RETRY_MS = 15000
const RETRY_JITTER_MS = 300

export function connectLobby() {
  const listeners = new Map()
  const callbacks = new Map()
  let ws = null
  let retryTimer = null
  let retryDelay = INITIAL_RETRY_MS
  let requestId = 0

  const socket = {
    id: null,
    connected: false,
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(fn)
    },
    off(event, fn) {
      listeners.get(event)?.delete(fn)
    },
    emit(event, data, callback) {
      if (typeof data === 'function') {
        callback = data
        data = undefined
      }
      if (!socket.connected || ws?.readyState !== WebSocket.OPEN) {
        callback?.({ error: 'OFFLINE' })
        return
      }
      const packet = { event, data }
      if (callback) {
        packet.requestId = ++requestId
        callbacks.set(requestId, callback)
      }
      ws.send(JSON.stringify(packet))
    }
  }

  function notify(event, data) {
    for (const listener of listeners.get(event) || []) {
      listener(data)
    }
  }

  function scheduleReconnect() {
    if (retryTimer !== null) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    const wait = retryDelay + Math.random() * RETRY_JITTER_MS
    retryDelay = Math.min(MAX_RETRY_MS, retryDelay * 2)
    retryTimer = setTimeout(() => {
      retryTimer = null
      open()
    }, wait)
  }

  function open() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    ws = new WebSocket(`${protocol}//${window.location.host}/socket`)

    ws.onmessage = ({ data: raw }) => {
      let packet
      try {
        packet = JSON.parse(raw)
      } catch {
        return
      }
      const { event, data } = packet || {}
      if (event === 'ack') {
        if (!data || typeof data !== 'object') return
        const fn = callbacks.get(data.requestId)
        callbacks.delete(data.requestId)
        fn?.(data.result)
        return
      }
      if (event === 'connect') {
        socket.id = data
        socket.connected = true
        retryDelay = INITIAL_RETRY_MS
      }
      notify(event, data)
    }

    ws.onclose = () => {
      ws = null
      socket.connected = false
      for (const fn of callbacks.values()) fn({ error: 'OFFLINE' })
      callbacks.clear()
      notify('disconnect')
      scheduleReconnect()
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      retryDelay = INITIAL_RETRY_MS
      if (retryTimer !== null) {
        clearTimeout(retryTimer)
        retryTimer = null
      }
      open()
    })
  }

  open()
  return socket
}

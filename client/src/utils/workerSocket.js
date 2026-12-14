export function connectLobby() {
  const listeners = new Map()
  const callbacks = new Map()
  let ws
  let retry = 500
  let requestId = 0
  const socket = {
    connected: false,
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(fn)
    },
    off(event, fn) { listeners.get(event)?.delete(fn) },
    emit(event, data, callback) {
      if (typeof data === 'function') {
        callback = data
        data = undefined
      }
      if (!socket.connected || ws.readyState !== WebSocket.OPEN) {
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
    for (const listener of listeners.get(event) || []) listener(data)
  }
  function open() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    ws = new WebSocket(`${protocol}//${location.host}/socket`)
    ws.onmessage = ({ data: raw }) => {
      const { event, data } = JSON.parse(raw)
      if (event === 'ack') {
        const fn = callbacks.get(data.requestId)
        callbacks.delete(data.requestId)
        fn?.(data.result)
        return
      }
      if (event === 'connect') {
        socket.id = data
        socket.connected = true
        retry = 500
      }
      notify(event, data)
    }
    ws.onclose = () => {
      socket.connected = false
      for (const fn of callbacks.values()) fn({ error: 'OFFLINE' })
      callbacks.clear()
      notify('disconnect')
      setTimeout(open, retry + Math.random() * 300)
      retry = Math.min(15000, retry * 2)
    }
  }
  open()
  return socket
}

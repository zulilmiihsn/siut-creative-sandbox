import { io } from 'socket.io-client'
import { connectLobby } from './workerSocket.js'

const SERVER_URL = import.meta.env.VITE_SERVER_URL ||
  (import.meta.env.PROD ? window.location.origin : 'http://localhost:5000')

export const socket = import.meta.env.MODE === 'cloudflare' ? connectLobby() : io(SERVER_URL, {
  autoConnect: true,
  transports: ['websocket']
})



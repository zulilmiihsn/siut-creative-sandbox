import express from 'express';
import http from 'http';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import cors from 'cors';
import { nanoid } from 'nanoid';

const app = express();
const production = process.env.NODE_ENV === 'production';
if (!production) app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 4096,
  cors: { origin: !production },
  allowRequest(req, accept) {
    const origin = req.headers.origin;
    const host = process.env.RENDER_EXTERNAL_HOSTNAME || req.headers.host;
    accept(null, !production || origin === `https://${host}`);
  }
});

// In-memory room store
// rooms: {
//   [roomId]: {
//     id: string,
//     createdAt: number,
//     players: { [socketId]: { id: socketId, name: string, joinedAt: number } },
//     gestures: { [socketId]: 'rock' | 'paper' | 'scissors' },
//     ready: { [socketId]: boolean },
//     round: number,
//     countdownActive: boolean
//   }
// }
const rooms = Object.create(null);

function playerName(name) {
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 32) : 'Player';
}

function cancelRound(room) {
  clearInterval(room.timer);
  room.countdownActive = false;
  room.playing = false;
  room.gestures = {};
  for (const id of Object.keys(room.players)) room.ready[id] = false;
  io.to(room.id).emit('ready-update', { roomId: room.id, ready: room.ready });
}


io.on('connection', (socket) => {
  let windowStart = Date.now();
  let events = 0;
  socket.use(([event, data, ack], next) => {
    if (Date.now() - windowStart >= 1000) {
      windowStart = Date.now();
      events = 0;
    }
    if (++events > 30) return socket.disconnect(true);
    if (event === 'list-rooms') {
      if (typeof data === 'function') next();
      return;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    if (ack !== undefined && typeof ack !== 'function') return;
    if (event !== 'create-room' && typeof data.roomId !== 'string') return;
    next();
  });

  // Lobby: list available rooms (rooms with < 2 players)
  socket.on('list-rooms', (callback) => {
    const list = Object.values(rooms)
      .map((r) => ({ id: r.id, createdAt: r.createdAt, playerCount: Object.keys(r.players).length }))
      .filter((r) => r.playerCount < 2)
      .sort((a, b) => b.createdAt - a.createdAt);
    callback?.({ rooms: list });
  });

  // Create room
  socket.on('create-room', ({ name } = {}, callback) => {
    leaveRoom();
    const roomId = nanoid(6);
    rooms[roomId] = { id: roomId, createdAt: Date.now(), players: {}, gestures: {}, ready: {}, round: 1, countdownActive: false };
    socket.join(roomId);
    socket.data.roomId = roomId;
    rooms[roomId].players[socket.id] = { id: socket.id, name: playerName(name), joinedAt: Date.now() };
    rooms[roomId].ready[socket.id] = false;
    callback?.({ roomId });
    io.to(roomId).emit('room-update', { roomId, players: Object.values(rooms[roomId].players) });
    io.to(roomId).emit('ready-update', { roomId, ready: rooms[roomId].ready });
    io.emit('rooms-update');
  });

  // Join room
  socket.on('join-room', ({ roomId, name }, callback) => {
    const room = rooms[roomId];
    if (!room) {
      callback?.({ error: 'ROOM_NOT_FOUND' });
      return;
    }
    if (room.players[socket.id]) {
      callback?.({ ok: true, roomId });
      socket.emit('room-update', { roomId, players: Object.values(room.players) });
      socket.emit('ready-update', { roomId, ready: room.ready });
      return;
    }
    if (Object.keys(room.players).length >= 2) {
      callback?.({ error: 'ROOM_FULL' });
      return;
    }
    leaveRoom();
    socket.join(roomId);
    socket.data.roomId = roomId;
    room.players[socket.id] = { id: socket.id, name: playerName(name), joinedAt: Date.now() };
    room.ready[socket.id] = false;
    callback?.({ ok: true, roomId });
    io.to(roomId).emit('room-update', { roomId, players: Object.values(room.players) });
    io.to(roomId).emit('ready-update', { roomId, ready: room.ready });
    io.emit('rooms-update');
  });

  // Player ready toggle
  socket.on('set-ready', ({ roomId, ready }) => {
    const room = rooms[roomId];
    if (!room?.players[socket.id] || typeof ready !== 'boolean' || room.countdownActive || room.playing) return;
    room.ready[socket.id] = ready;
    io.to(roomId).emit('ready-update', { roomId, ready: room.ready });
    
    const playerIds = Object.keys(room.players);
    const allReady = playerIds.length >= 2 && playerIds.every((id) => room.ready[id]);
    
    if (allReady && !room.countdownActive) {
      // Start countdown when all players are ready
      startCountdown(roomId);
    }
  });

  // Start game countdown
  socket.on('start-game', ({ roomId }) => {
    const room = rooms[roomId];
    if (!room?.players[socket.id]) return;
    
    const playerIds = Object.keys(room.players);
    const allReady = playerIds.length >= 2 && playerIds.every((id) => room.ready[id]);
    
    if (allReady && !room.countdownActive) {
      startCountdown(roomId);
    }
  });

  // Countdown function
  function startCountdown(roomId) {
    const room = rooms[roomId];
    if (!room || room.countdownActive || room.playing) return;
    
    room.countdownActive = true;
    let countdown = 3;
    
    // Send initial countdown
    io.to(roomId).emit('countdown-start', { roomId, countdown });
    
    room.timer = setInterval(() => {
      countdown--;
      if (countdown > 0) {
        io.to(roomId).emit('countdown-start', { roomId, countdown });
      } else {
        // Countdown finished, start game
        clearInterval(room.timer);
        room.countdownActive = false;
        room.playing = true;
        room.timer = setTimeout(() => cancelRound(room), 15000);
        room.gestures = {};
        io.to(roomId).emit('game-start-countdown', { roomId });
        io.to(roomId).emit('round-start', { roomId, round: room.round });
      }
    }, 1000);
  }

  // Submit gesture
  socket.on('submit-gesture', ({ roomId, gesture }) => {
    const room = rooms[roomId];
    if (!room?.playing || !room.players[socket.id] || room.gestures[socket.id]) return;
    if (!['rock', 'paper', 'scissors'].includes(gesture)) return;
    room.gestures[socket.id] = gesture; // 'rock' | 'paper' | 'scissors'

    const playerIds = Object.keys(room.players);
    const submittedIds = Object.keys(room.gestures);

    // If at least two players and first two submitted, resolve round
    if (playerIds.length >= 2 && submittedIds.length >= 2) {
      const [a, b] = submittedIds.slice(0, 2);
      const gestureA = room.gestures[a];
      const gestureB = room.gestures[b];
      // Determine winner
      let result = { type: 'draw', winner: null };
      if (gestureA !== gestureB) {
        const winMap = {
          rock: 'scissors',
          paper: 'rock',
          scissors: 'paper'
        };
        if (winMap[gestureA] === gestureB) {
          result = { type: 'win', winner: a };
        } else {
          result = { type: 'win', winner: b };
        }
      }

      io.to(roomId).emit('round-result', {
        roomId,
        round: room.round,
        players: [a, b],
        gestures: { [a]: gestureA, [b]: gestureB },
        result
      });

      room.round += 1;
      room.gestures = {};
      // Reset ready for next round
      cancelRound(room);
    }
  });

  function leaveRoom() {
    const { roomId } = socket.data;
    const room = rooms[roomId];
    if (!room) return;
    socket.leave(roomId);
    delete socket.data.roomId;
    delete room.players[socket.id];
    delete room.ready[socket.id];
    io.to(roomId).emit('room-update', { roomId, players: Object.values(room.players) });
    cancelRound(room);
    // Auto clean empty rooms
    if (Object.keys(room.players).length === 0) {
      delete rooms[roomId];
    }
    io.emit('rooms-update');
  }
  socket.on('leave-room', ({ roomId }) => {
    if (socket.data.roomId === roomId) leaveRoom();
  });
  socket.on('disconnecting', leaveRoom);
});

app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', service: 'rps-gesture-server' });
});

const dist = fileURLToPath(new URL('../client/dist/', import.meta.url));
app.use(express.static(dist));
app.get('/room/:roomId', (_req, res) => res.sendFile('index.html', { root: dist }));

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Socket.io server listening on http://localhost:${PORT}`);
});

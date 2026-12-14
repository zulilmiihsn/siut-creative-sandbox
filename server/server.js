import express from 'express';
import http from 'http';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import cors from 'cors';
import { setupRooms } from './rooms.js';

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
setupRooms(io);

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

import { DurableObject } from 'cloudflare:workers';
import { setupRooms } from './rooms.js';

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/healthz') return Response.json({ status: 'ok' });
    if (url.pathname !== '/socket') return new Response(null, { status: 404 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response(null, { status: 426 });
    }
    if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
    return env.LOBBY.getByName('siut').fetch(request);
  }
};

// Reuse the Node game rules. Only the transport and hibernation state differ.
export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.peers = new Map();
    this.rooms = setupRooms({
      on: (_, connect) => { this.connect = connect; },
      emit: (event) => {
        for (const peer of this.peers.values()) {
          if (!peer.data.roomId) peer.emit(event);
        }
      },
      to: (id) => ({
        emit: (event, payload) => {
          const room = this.rooms[id];
          for (const peer of this.peers.values()) {
            if (peer.data.roomId !== id) continue;
            peer.emit(event, payload);
            // Only idle rooms can hibernate. Countdown and round timers keep the object awake.
            if (event === 'ready-update' && room && !room.playing && !room.countdownActive) {
              peer.save({ player: room.players[peer.id], ready: room.ready[peer.id],
                createdAt: room.createdAt, round: room.round });
            }
          }
        }
      })
    });
    for (const ws of ctx.getWebSockets()) {
      const { id, roomId, player, ready, createdAt, round } = ws.deserializeAttachment();
      this.attach(ws, id, roomId);
      if (roomId && player) {
        const room = this.rooms[roomId] ??= { id: roomId, createdAt, round,
          players: {}, ready: {}, gestures: {}, countdownActive: false };
        room.players[id] = player;
        room.ready[id] = ready;
      }
    }
  }

  fetch() {
    if (this.peers.size >= 100) return new Response(null, { status: 503 });
    const [client, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    const peer = this.attach(ws, crypto.randomUUID());
    peer.save();
    peer.emit('connect', peer.id);
    return new Response(null, { status: 101, webSocket: client });
  }

  attach(ws, id, roomId) {
    const handlers = new Map();
    const peer = {
      id, data: { roomId }, handlers,
      save: (extra) => ws.serializeAttachment({ id, roomId: peer.data.roomId, ...extra }),
      on: (event, fn) => handlers.set(event, fn),
      use: (fn) => { peer.validate = fn; },
      join: (id) => { peer.data.roomId = id; },
      leave: () => {
        delete peer.data.roomId;
        if (this.peers.has(ws)) peer.save();
      },
      disconnect: () => ws.close(1008, 'Too many messages'),
      emit: (event, data) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ event, data }));
      }
    };
    this.peers.set(ws, peer);
    this.connect(peer);
    return peer;
  }

  webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > 2048) return ws.close(1009);
    let packet;
    try { packet = JSON.parse(message); } catch { return ws.close(1007); }
    const { event, data, requestId } = packet ?? {};
    const peer = this.peers.get(ws);
    if (!peer || !peer.handlers.has(event) || event === 'disconnecting') return ws.close(1008);
    const ack = Number.isSafeInteger(requestId)
      ? (result) => peer.emit('ack', { requestId, result }) : undefined;
    const args = event === 'list-rooms' ? [ack] : [data, ack];
    peer.validate([event, ...args], () => peer.handlers.get(event)(...args));
  }

  webSocketClose(ws) {
    const peer = this.peers.get(ws);
    this.peers.delete(ws);
    peer?.handlers.get('disconnecting')();
    if (ws.readyState === WebSocket.CLOSING) ws.close(1000);
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}

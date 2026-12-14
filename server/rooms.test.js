import { expect, test } from 'bun:test';
import { setupRooms } from './rooms.js';

test('a round accepts one gesture per player after countdown and sends the result', async () => {
  let connect;
  const events = [];
  const rooms = setupRooms({
    on: (_, fn) => { connect = fn; },
    emit() {},
    to: () => ({ emit: (event, data) => events.push({ event, data }) })
  });
  function player(id) {
    const handlers = {};
    connect({ id, data: {}, on: (event, fn) => { handlers[event] = fn; },
      use() {}, join() {}, leave() {}, emit() {} });
    return handlers;
  }
  const a = player('a');
  const b = player('b');
  a['create-room']({ name: 'A' });
  const [roomId] = Object.keys(rooms);
  b['join-room']({ roomId, name: 'B' });
  try {
    const play = (peer, gesture) => peer['submit-gesture']({ roomId, gesture });
    play(a, 'scissors');
    play(b, 'rock');
    expect(events.some(x => x.event === 'round-result')).toBe(false);
    for (const peer of [a, b]) peer['set-ready']({ roomId, ready: true });
    await Bun.sleep(3200);
    expect(events.filter(x => x.event === 'countdown-start').map(x => x.data.countdown)).toEqual([3, 2, 1]);
    play(a, 'paper');
    play(a, 'scissors');
    play(b, 'rock');
    const results = events.filter(x => x.event === 'round-result');
    expect(results).toHaveLength(1);
    expect(results[0].data.result).toEqual({ type: 'win', winner: 'a' });
    expect(rooms[roomId].ready).toEqual({ a: false, b: false });
  } finally {
    clearTimeout(rooms[roomId].timer);
  }
});

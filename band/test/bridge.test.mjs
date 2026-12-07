import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { createBandReader } from '../../src/band/bridge.js';

test('ретрансляция книги, уменьшение пакета и фильтр устаревшей позиции', async () => {
  const sent = [];
  const events = new Map();
  const positions = [];
  const api = {
    addListener(name, fn) { events.set(name, fn); return { remove: () => events.delete(name) }; },
    isAvailable: () => true,
    getNode: async () => ({ id: 'node' }),
    hasPermission: async () => true,
    isAppInstalled: async () => true,
    listen: async () => {},
    launchApp: async () => {},
    send: async (id, data) => {
      const m = JSON.parse(data);
      if (m.t === 'chunk' && m.words.split(' ').length > 60) throw Error('packet too large');
      sent.push(m);
    },
  };
  const words = Array.from({ length: 230 }, (_, i) => 'слово' + i);
  const errors = [];
  const reader = createBandReader(api, { id: 'book' }, { words, breaks: new Set([25, 60]) },
    () => ({ idx: 10, wpm: 300 }), (...args) => positions.push(args), () => {}, e => errors.push(e));
  const receive = m => events.get('onMessage')({ nodeId: 'node', data: JSON.stringify(m) });
  try {
    reader.start();
    await tick();
    const sid = sent[0].sid;
    assert.equal(sent[0].idx, 10);
    assert.equal(sent[1].words.split(' ').length, 50);
    assert.deepEqual(sent[1].breaks, [25]);
    receive({ t: 'need', sid, id: 'book', from: 60 });
    await tick();
    assert.deepEqual(sent.at(-1).breaks, [60]);
    reader.seek(210, false);
    await tick();
    assert.equal(sent.at(-1).last, true);
    assert.equal(sent.at(-1).from, 210);
    receive({ t: 'pos', sid, id: 'book', idx: 15, play: true });
    assert.equal(positions.length, 0);
    receive({ t: 'pos', sid: sent.at(-1).sid, id: 'book', idx: 210, play: false });
    assert.deepEqual(positions, [[210, false, false]]);
    assert.deepEqual(errors, []);
  } finally { reader.close(); }
  assert.equal(events.size, 0);
});

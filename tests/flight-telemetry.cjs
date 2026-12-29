'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { test } = require('node:test');
const vm = require('node:vm');
const telemetry = require('../server/telemetry.cjs');
const { summarize } = require('../server/report.cjs');

test('flight snapshots survive ingestion and reconcile without storing private fields', async t => {
  const dir = fs.mkdtempSync(path.join(process.env.TEST_TMPDIR || os.tmpdir(), 'dogfight-log-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  t.mock.method(Date, 'now', () => 10000);
  const requests = [];
  const timers = new Map();
  const playerPlane = { spec: { id: 'spitfire' }, kills: 0 };
  const state = {
    token: 'pilot', life: 0, received: 2,
    remote: { kills: 0, alive: true, pos: { x: 100, y: 200, z: 300 } }
  };
  const source = fs.readFileSync(require.resolve('../js/flight-log.js'), 'utf8');
  const flightLog = vm.runInNewContext(`${source}\nflightLog`, {
    playerPlane, performance: { now: () => 100 },
    setInterval(fn, ms) { timers.set(ms, fn); return ms; },
    clearInterval(ms) { timers.delete(ms); },
    async fetch(url, opts) {
      requests.push({ url, token: opts.headers['X-Seat'], data: JSON.parse(opts.body) });
      return { ok: true };
    }
  });
  const log = flightLog(state, () => {});
  timers.get(5000)();
  log.movement(5, [103, 204, 300]);
  log.damage('wingL', 12);
  state.remote.kills = 1;
  log.stop('hangar');
  assert.equal(timers.size, 0);
  assert.equal(requests.length, 2);
  const [sample, final] = requests;
  assert.equal(final.url, '/api/telemetry');
  for (const { data } of requests) {
    assert.ok(!('position' in data) && !('token' in data));
  }
  assert.equal(final.data.gaps, 2);
  assert.equal(final.data.gapPct, 66.67);
  assert.equal(final.data.correctionM, 5);
  assert.equal(final.data.accuracyPct, null);
  assert.deepEqual(final.data.zones, { wingL: 1 });

  async function submit({ token, data }) {
    const req = Readable.from([JSON.stringify(data)]);
    req.headers = { 'x-seat': token };
    let status;
    await telemetry.record(req, {
      writeHead(code) { status = code; return this; },
      end() {}
    }, dir);
    return status;
  }
  telemetry.register('pilot', 'duel', 1);
  assert.equal(await submit({ ...sample, token: 'unknown' }), 403);
  assert.equal(await submit({ ...sample, data: { ...sample.data, shots: -1 } }), 400);
  assert.equal(await submit(sample), 204);
  assert.equal(await submit(sample), 429);
  // The final keepalive must bypass sample throttling, but only once.
  const extra = { seat: 2, position: state.remote.pos, token: state.token };
  assert.equal(await submit({ ...final, data: { ...final.data, ...extra } }), 204);
  assert.equal(await submit(final), 429);
  const rows = fs.readFileSync(path.join(dir, 'duel.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(rows.map(r => [r.seat, r.reason]), [[1, 'sample'], [1, 'hangar']]);
  assert.ok(rows.every(r => !('position' in r) && !('token' in r)));
  const rival = { seat: 2, reason: 'left', kills: 1, rivalKills: 0, hits: 1, receivedHits: 0 };
  assert.match(summarize([rows[0], rival]), /Incomplete/);
  assert.match(summarize([...rows, rival]), /counts agree/);
  assert.match(summarize([...rows, { ...rival, kills: 2 }]), /score mismatch/);
  assert.match(summarize([...rows, { ...rival, hits: 2 }]), /hit count mismatch/);
  assert.match(summarize([...rows, { ...rival, duplicateDown: 1 }]), /duplicate down/);
});

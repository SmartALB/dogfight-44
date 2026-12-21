'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/arena-motion.js'), 'utf8');
const ArenaShots = vm.runInNewContext(source + '\nArenaShots');
const shots = new ArenaShots();
const packets = [];
const channel = {
  readyState: 'open',
  send(raw) {
    assert.ok(raw.length <= 6000);
    packets.push(JSON.parse(raw));
    return true;
  }
};

// Reverse arrival order, five competing shooters and one excluded recipient.
for (let id = 5; id >= 0; id--) {
  for (let n = 0; n < 100; n++) shots.add(id, false, [1.234, n, 3, 4, 5, 6], id === 0);
}
assert.equal(shots.stats.queueDrops, 4);
assert.equal(shots.stats.forwardDrops, 20);
for (let seq = 0; seq < 5; seq++) {
  shots.send(channel, 3, [seq, []], 24, false);
  const rows = packets.at(-1)[2];
  assert.equal(rows.length, 24);
  assert.ok(rows.every(row => row[0] !== 3 && row[2] === 1.23));
}
for (const id of [0, 1, 2, 4, 5]) assert.equal(shots.stats.byShooter[id], 24);
shots.send(channel, 3, [5, []], 96, false);
assert.equal(packets.at(-1)[2].length, 96);
shots.send(channel, 3, [6, []], 96, true);
assert.equal(packets.length, 6);
assert.equal(shots.stats.pressureDrops, 480);
shots.queues.clear();
shots.send(channel, 3, [7, []], 96, false);
assert.deepEqual(packets.at(-1), [7, []]);
for (let i = 0; i < 96; i++) shots.add(1, true, Array(6).fill(-123456.78), true);
shots.send(channel, 0, [8, []], 96, false);
assert.ok(packets.at(-1)[2].length < 96);
shots.send(channel, 0, [9, []], 16, false);
assert.equal(packets.at(-1)[2].length, 16);
console.log('PASS: shot fairness, recipient exclusion, byte cap, backpressure and legacy limits');

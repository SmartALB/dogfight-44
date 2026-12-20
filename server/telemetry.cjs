'use strict';
const { mkdir, appendFile } = require('node:fs/promises');
const { join } = require('node:path');
const clients = new Map();
const labels = {
  zones: ['engine','engineL','engineR','fuselage','wingL','wingR','tail','cockpit'],
  causes: ['explosionAir','explosion','engineFire','wingLoss','pilotKo','controlLoss','structural','ground','midair','flakCollision','flak','other']
};
const metrics = `shots hits receivedHits damage deaths duplicateDown sentBytes receivedBytes updates gaps
  corrections pings rttMin rttMax durationMs kills rivalKills respawns accuracyPct gapPct correctionM rttAvg jitterMs`.split(/\s+/);

function register(token, duel, seat) {
  clients.set(token, { duel, seat, next: 0 });
}

function retire(token) {
  // The final keepalive request may arrive after the signaling stream closes.
  if (clients.has(token)) setTimeout(() => clients.delete(token), 15000).unref();
}

function clean(input) {
  if (!input || !['hangar','left','error','sample'].includes(input.reason) ||
      typeof input.aircraft !== 'string' || !/^[a-z0-9_-]{1,24}$/.test(input.aircraft)) return;
  const out = { reason: input.reason, aircraft: input.aircraft };
  for (const key of metrics) {
    const n = input[key];
    if (n !== null && (!Number.isFinite(n) || n < 0)) return;
    out[key] = n;
  }
  for (const key of ['zones', 'causes']) {
    out[key] = {};
    for (const [label, count] of Object.entries(input[key] || {})) {
      if (!labels[key].includes(label) || !Number.isSafeInteger(count) || count < 0) return;
      out[key][label] = count;
    }
  }
  return out;
}

async function record(req, res, directory) {
  const client = clients.get(req.headers['x-seat']);
  const finish = code => res.writeHead(code).end();
  if (!client) return finish(403);
  let entry;
  try {
    let text = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 4096) return finish(413);
    }
    entry = clean(JSON.parse(text));
  } catch { return finish(400); }
  if (!entry) return finish(400);
  if (client.done || (entry.reason === 'sample' && Date.now() < client.next)) return finish(429);
  client.next = Date.now() + 2000;
  client.done = entry.reason !== 'sample';
  const line = { at: new Date().toISOString(), seat: client.seat, ...entry };
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await appendFile(join(directory, `${client.duel}.jsonl`), JSON.stringify(line) + '\n', { mode: 0o600 });
    finish(204);
  } catch { finish(500); }
}

module.exports = { register, retire, record };

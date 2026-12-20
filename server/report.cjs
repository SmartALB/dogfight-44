'use strict';
const fs = require('node:fs');
const path = require('node:path');

function summarize(rows) {
  const final = rows.filter(row => row.reason !== 'sample');
  const a = final.find(row => row.seat === 1);
  const b = final.find(row => row.seat === 2);
  if (!a || !b) return 'Incomplete: need final snapshots from both seats';
  const issues = [];
  if (a.kills !== b.rivalKills || b.kills !== a.rivalKills) issues.push('score mismatch');
  if (a.hits !== b.receivedHits || b.hits !== a.receivedHits) issues.push('hit count mismatch');
  if (a.duplicateDown || b.duplicateDown) issues.push('duplicate down messages');
  return issues.join(', ') || 'Scores and hit counts agree; no duplicate down messages';
}

if (require.main === module) {
  const dir = path.join(__dirname, 'telemetry');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.jsonl')) : [];
  if (!files.length) console.log('No local flight logs yet.');
  for (const file of files) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    const rows = text.split('\n').slice(0, -1).map(line => JSON.parse(line));
    const latest = new Map();
    for (const row of rows) {
      if (!latest.has(row.seat) || latest.get(row.seat).reason === 'sample') latest.set(row.seat, row);
    }
    console.log(file, rows[0]?.at, summarize(rows));
    console.table([...latest.values()].map(r => ({
      seat: r.seat, aircraft: r.aircraft, seconds: Math.round(r.durationMs / 1000),
      shots: r.shots, hits: r.hits, 'hit %': r.accuracyPct, kills: r.kills,
      deaths: r.deaths, respawns: r.respawns, 'RTT ms': r.rttAvg, 'jitter ms': r.jitterMs,
      'gap %': r.gapPct, 'delta m': r.correctionM, end: r.reason
    })));
  }
}
module.exports = { summarize };

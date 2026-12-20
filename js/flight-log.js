'use strict';

// Cumulative per-seat snapshots. Raw positions, SDP and keys never go to disk.
function flightLog(s, send) {
  const started = performance.now();
  const stats = {
    aircraft: playerPlane.spec.id, shots: 0, hits: 0, receivedHits: 0, damage: 0,
    deaths: 0, duplicateDown: 0, zones: {}, causes: {},
    sentBytes: 0, receivedBytes: 0, updates: 0, gaps: 0, corrections: 0,
    pings: 0, rttMin: null, rttMax: null
  };
  let rttTotal = 0, jitter = 0, previous = null, correction = 0, ping = null;
  const avg = (total, count) => count ? Number((total / count).toFixed(2)) : null;
  const increment = (map, key) => { map[key] = (map[key] || 0) + 1; };
  let reportedError = false;

  function snapshot(reason) {
    const body = JSON.stringify({
      ...stats, reason, durationMs: Math.round(performance.now() - started),
      kills: playerPlane.kills, rivalKills: s.remote.kills, respawns: s.life,
      accuracyPct: avg(100 * stats.hits, stats.shots),
      gapPct: avg(100 * stats.gaps, stats.updates + stats.gaps),
      correctionM: avg(correction, stats.corrections),
      rttAvg: avg(rttTotal, stats.pings), jitterMs: avg(jitter, Math.max(0, stats.pings - 1))
    });
    fetch('/api/telemetry', {
      method: 'POST', headers: { 'X-Seat': s.token }, body, keepalive: true
    }).then(res => {
      if (!res.ok) throw Error(`HTTP ${res.status}`);
    }).catch(() => {
      if (!reportedError) console.warn('Dogfight: local telemetry could not be saved');
      reportedError = true;
    });
  }

  function probe() {
    if (s.combat.readyState !== 'open') return;
    ping = performance.now();
    send(['ping', ping]);
  }
  const probes = setInterval(probe, 1000);
  const reports = setInterval(() => snapshot('sample'), 5000);
  return {
    stats, probe,
    stop(reason) {
      clearInterval(probes);
      clearInterval(reports);
      snapshot(reason || 'hangar');
    },
    pong(stamp) {
      if (ping === null || stamp !== ping) return;
      const ms = performance.now() - ping;
      ping = null;
      if (previous !== null) jitter += Math.abs(previous - ms);
      previous = ms;
      stats.pings++;
      rttTotal += ms;
      stats.rttMin = Math.min(stats.rttMin ?? ms, ms);
      stats.rttMax = Math.max(stats.rttMax ?? ms, ms);
    },
    movement(seq, values) {
      stats.updates++;
      stats.gaps += seq - s.received - 1;
      if (s.remote.alive) {
        correction += Math.hypot(values[0] - s.remote.pos.x, values[1] - s.remote.pos.y, values[2] - s.remote.pos.z);
        stats.corrections++;
      }
    },
    damage(zone, amount) {
      stats.receivedHits++;
      stats.damage += amount;
      increment(stats.zones, zone);
    },
    death(reason) {
      stats.deaths++;
      increment(stats.causes, Object.keys(L().causes).find(k => reason.startsWith(L().causes[k])) || 'other');
    }
  };
}

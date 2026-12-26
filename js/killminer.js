'use strict';

/* ============================================================================
   12. OPTIONAL BITCOIN KILL-MINING (LOCAL CKPOOL BRIDGE)
   ============================================================================ */
const killMiner = {
  available: false,
  enabled: false,
  preset: (() => {
    try {
      const v = localStorage.getItem('dogfight44_km_preset');
      if (v && (v.startsWith('time:') || v.startsWith('hashes:'))) return v;
    } catch (_) {}
    return 'time:1.0';
  })(),
  engine: 'python',
  workers: 1,
  maxBurstSeconds: 5.0,
  poolDifficulty: 0,
  stratumConnected: false,
  stats: null
};

function formatBtcDiff(d) {
  if (!d || d <= 0) return '0';
  if (d >= 100) return d.toFixed(1);
  if (d >= 1) return d.toFixed(2);
  if (d >= 0.01) return d.toFixed(4);
  return d.toExponential(2);
}

function updateKillMinerUI() {
  const wrap = document.getElementById('wrap-killminer');
  const statusEl = document.getElementById('killminer-status');
  if (!wrap) return;
  document.getElementById('mining-panel').hidden = !killMiner.available;
  wrap.style.display = killMiner.available ? 'flex' : 'none';
  if (!killMiner.available || !statusEl) return;

  const tr = L();
  const eng = killMiner.engine === 'c-turbo' ? `C-Turbo ${killMiner.workers}×` : 'Python';
  const connTxt = killMiner.stratumConnected
    ? `${tr.kmPoolOk} · ${eng} (Diff ${killMiner.poolDifficulty})`
    : tr.kmPoolWait;
  const best = killMiner.stats && killMiner.stats.bestDifficulty > 0
    ? ` · Best ${formatBtcDiff(killMiner.stats.bestDifficulty)}`
    : '';
  const acc = killMiner.stats && killMiner.stats.sharesAccepted > 0
    ? ` · ${killMiner.stats.sharesAccepted} ✓`
    : '';
  statusEl.textContent = `₿ ${connTxt}${best}${acc}`;

  const sel = document.getElementById('opt-killminer-mode');
  if (sel) {
    for (const opt of sel.options) {
      if (opt.value.startsWith('time:')) {
        const sec = parseFloat(opt.value.split(':')[1]) || 0;
        opt.disabled = sec > killMiner.maxBurstSeconds + 1e-6;
      }
    }
  }
}

function isLocalBridgeHost() {
  const h = location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' ||
    /^10\./.test(h) || /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h.endsWith('.local');
}

function probeKillMinerBridge() {
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  if (!isLocalBridgeHost()) return;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;

  fetch('./api/kill-mine/status', {
    cache: 'no-store',
    signal: ctrl ? ctrl.signal : undefined
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (timer) clearTimeout(timer);
      if (data && data.ok && data.bridge === 'dogfight-44-killminer') {
        killMiner.available = true;
        killMiner.stratumConnected = !!(data.stratumConnected && data.jobReady);
        killMiner.poolDifficulty = data.poolDifficulty || 0;
        killMiner.engine = data.engine || 'python';
        killMiner.workers = data.workers || 1;
        if (typeof data.maxBurstSeconds === 'number' && data.maxBurstSeconds > 0) {
          killMiner.maxBurstSeconds = data.maxBurstSeconds;
        }
        killMiner.stats = data.stats || null;
        updateKillMinerUI();
      }
    })
    .catch(() => {
      if (timer) clearTimeout(timer);
    });
}

function triggerKillMine(attacker, victim, reason, targetType = 'aircraft') {
  if (!killMiner.available || !killMiner.enabled) return;

  const randBytes = new Uint32Array(2);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(randBytes);
  } else {
    randBytes[0] = (Math.random() * 0xFFFFFFFF) >>> 0;
    randBytes[1] = (Math.random() * 0xFFFFFFFF) >>> 0;
  }

  const isTime = killMiner.preset.startsWith('time:');
  const presetVal = parseFloat(killMiner.preset.split(':')[1]) || 1.0;
  const payload = {
    miningMode: 'burst',
    burstSeconds: isTime ? presetVal : 0,
    burstHashes: isTime ? 0 : Math.round(presetVal),
    attackerPlane: attacker.spec.id,
    targetType,
    targetId: victim.id,
    victimPlane: targetType === 'flak' ? 'flak' : victim.spec.id,
    victimCallsign: targetType === 'flak' ? victim.airfieldName : victim.callsign,
    cause: reason,
    killNumber: attacker.kills,
    gameMode: gameMode,
    shotsMG: attacker.shotsMG || 0,
    shotsCannon: attacker.shotsCannon || 0,
    shotsTotal: (attacker.shotsMG || 0) + (attacker.shotsCannon || 0),
    shotsSinceLastKill: attacker.shotsSinceLastKill || 0,
    pos: {
      x: Math.round(victim.pos.x * 100) / 100,
      y: Math.round(victim.pos.y * 100) / 100,
      z: Math.round(victim.pos.z * 100) / 100
    },
    speedKmh: Math.round(attacker.speed * 3.6),
    altitudeM: Math.round(attacker.pos.y),
    gForce: Math.round(attacker.gForce * 100) / 100,
    timestampMs: Date.now(),
    perfNow: Math.round(performance.now() * 1000),
    clientEntropy: randBytes[0].toString(16) + randBytes[1].toString(16)
  };

  fetch('./api/kill-mine', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
    .then((r) => r.json())
    .then((res) => {
      if (!res || !res.ok) return;
      if (res.stats) killMiner.stats = res.stats;
      killMiner.stratumConnected = true;
      killMiner.poolDifficulty = res.poolDifficulty || killMiner.poolDifficulty;
      updateKillMinerUI();

      const tr = L();
      const shortHash = res.hash ? `${res.hash.slice(0, 10)}…${res.hash.slice(-4)}` : '—';
      const diffTxt = formatBtcDiff(res.difficulty);
      const hNum = res.hashesTried || 0;
      const hTxt = hNum >= 1e6 ? `${(hNum / 1e6).toFixed(1)}M H` : `${Math.round(hNum / 1e3)}k H`;
      let msg;
      if (res.accepted) {
        msg = `₿ ${tr.kmAccepted} · Diff ${diffTxt} · ${shortHash} (${hTxt})`;
      } else {
        const star = res.isNewBest ? ` ★ ${tr.kmNewBest}` : '';
        msg = `₿ ${shortHash} · Diff ${diffTxt} · ${hTxt}${star}`;
      }
      addKillFeed(msg, 'btc');
    })
    .catch(() => {});
}

// Bind Hangar UI controls
(() => {
  const cb = document.getElementById('opt-killminer');
  const sel = document.getElementById('opt-killminer-mode');
  if (cb) {
    cb.checked = killMiner.enabled;
    cb.addEventListener('change', () => { killMiner.enabled = cb.checked; });
  }
  if (sel) {
    sel.value = killMiner.preset;
    sel.addEventListener('change', () => {
      const v = sel.value || 'time:1.0';
      killMiner.preset = v;
      try { localStorage.setItem('dogfight44_km_preset', v); } catch (_) {}
    });
  }
  const infoBtn = document.getElementById('btn-km-info');
  const helpBox = document.getElementById('killminer-help');
  if (infoBtn && helpBox) {
    helpBox.innerHTML = L().kmHelp || '';
    infoBtn.addEventListener('click', () => {
      helpBox.innerHTML = L().kmHelp || '';
      helpBox.style.display = helpBox.style.display === 'none' ? 'block' : 'none';
    });
  }
  probeKillMinerBridge();
})();

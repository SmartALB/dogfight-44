'use strict';

/* ============================================================================
   7b. OPTIONAL LLM TACTICAL PILOT (LM Studio / OpenAI-Compatible Local API)
   Sends a compact 1v1 dogfight telemetry snapshot every ~1.8s to a local LLM
   (e.g. LM Studio at http://127.0.0.1:1234/v1) and receives a high-level WWII
   tactical maneuver + short in-character radio callout executed by the 60Hz AI.
   ============================================================================ */
const LLM_MANEUVERS = new Set([
  'LEAD_PURSUIT',
  'GET_ON_SIX',
  'HIGH_YOYO',
  'ZOOM_CLIMB',
  'SPLIT_S',
  'BREAK_LEFT',
  'BREAK_RIGHT',
  'SCISSORS',
  'ENERGY_TRAP'
]);

const LLM_RESPONSE_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'dogfight_decision',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        maneuver: { type: 'string', enum: Array.from(LLM_MANEUVERS) },
        throttle: { type: 'string', enum: ['WEP', 'FULL', 'CRUISE', 'CUT'] },
        flaps: { type: 'boolean' },
        radio: { type: 'string' }
      },
      required: ['maneuver', 'throttle', 'flaps', 'radio'],
      additionalProperties: false
    }
  }
};

function getPlaneCombatStyle(spec) {
  if (!spec) return 'TURN';
  const isBnZ = !!(
    spec.jet ||
    spec.twinEngine ||
    spec.id === 'p47' ||
    spec.id === 'p51' ||
    spec.id === 'fw190' ||
    spec.id === 'ta152' ||
    spec.id === 'corsair'
  );
  return isBnZ ? 'BnZ' : 'TURN';
}

const llmPilot = {
  enabled: (() => {
    try { return localStorage.getItem('dogfight44_llm_enabled') === '1'; } catch (_) { return false; }
  })(),
  endpoint: (() => {
    try { return localStorage.getItem('dogfight44_llm_url') || 'http://127.0.0.1:1234/v1'; } catch (_) { return 'http://127.0.0.1:1234/v1'; }
  })(),
  model: (() => {
    try { return localStorage.getItem('dogfight44_llm_model') || ''; } catch (_) { return ''; }
  })(),
  warmModel: '',
  models: [],
  connected: false,
  warming: false,
  inFlight: false,
  lastCallTime: 0,
  lastRadioTime: 0,
  lastRadioText: '',
  currentManeuver: null,
  maneuverUntil: 0,
  throttleCmd: null, // 'WEP' | 'FULL' | 'CRUISE' | 'CUT' | null
  flapsCmd: null,    // true | false | null
  lastDistM: null,
  useJsonSchema: true,
  history: []
};

function resetLlmPilotState() {
  llmPilot.inFlight = false;
  llmPilot.lastCallTime = 0;
  llmPilot.lastRadioTime = 0;
  llmPilot.lastRadioText = '';
  llmPilot.currentManeuver = null;
  llmPilot.maneuverUntil = 0;
  llmPilot.throttleCmd = null;
  llmPilot.flapsCmd = null;
  llmPilot.lastDistM = null;
  llmPilot.history = [];
}

function normalizeLlmBaseUrl(raw) {
  let u = String(raw || '').trim().replace(/\/+$/, '');
  if (!u) u = 'http://127.0.0.1:1234/v1';
  if (!/\/v1$/i.test(u)) u += '/v1';
  return u;
}

async function testLlmPilotConnection(statusEl, modelSelEl) {
  const base = normalizeLlmBaseUrl(llmPilot.endpoint);
  llmPilot.endpoint = base;
  try { localStorage.setItem('dogfight44_llm_url', base); } catch (_) {}
  if (statusEl) {
    statusEl.textContent = L().llmTesting;
    statusEl.style.color = '#f2dfa8';
  }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 3500) : null;
  try {
    // 1. Try LM Studio's /api/v0/models first so we see loaded vs. available models!
    let entries = []; // { id, loaded }
    const rootBase = base.replace(/\/v1$/i, '');
    try {
      const r0 = await fetch(`${rootBase}/api/v0/models`, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      if (r0.ok) {
        const d0 = await r0.json();
        const l0 = Array.isArray(d0.data) ? d0.data : [];
        entries = l0
          .filter((m) => m && m.id && !/embed/i.test(m.id))
          .map((m) => ({ id: m.id, loaded: m.state === 'loaded' }));
      }
    } catch (_) {}

    // 2. Fallback to standard OpenAI-compatible /v1/models (Ollama, llama.cpp, vLLM, etc.)
    if (!entries.length) {
      const resp = await fetch(`${base}/models`, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const list = Array.isArray(data.data) ? data.data : [];
      entries = list
        .filter((m) => m && m.id && !/embed/i.test(m.id))
        .map((m) => ({ id: m.id, loaded: false }));
    }
    if (timer) clearTimeout(timer);

    // Sort: loaded models first, then alphabetically
    entries.sort((a, b) => (b.loaded ? 1 : 0) - (a.loaded ? 1 : 0) || a.id.localeCompare(b.id));
    llmPilot.models = entries;

    // Pick saved model if still present, otherwise first loaded model, otherwise first entry
    const savedValid = llmPilot.model && entries.some((e) => e.id === llmPilot.model);
    const loadedEntry = entries.find((e) => e.loaded);
    const picked = savedValid
      ? llmPilot.model
      : (loadedEntry ? loadedEntry.id : (entries[0] ? entries[0].id : 'local-model'));
    llmPilot.model = picked;
    llmPilot.connected = true;
    if (loadedEntry && loadedEntry.id === picked) {
      llmPilot.warmModel = picked;
    }
    try { localStorage.setItem('dogfight44_llm_model', picked); } catch (_) {}

    const sel = modelSelEl || document.getElementById('opt-llm-model');
    if (sel && entries.length) {
      sel.innerHTML = '';
      for (const e of entries) {
        const opt = document.createElement('option');
        opt.value = e.id;
        opt.textContent = (e.loaded ? '● ' : '○ ') + e.id;
        sel.appendChild(opt);
      }
      sel.value = picked;
      sel.style.display = 'inline-block';
    }
    if (statusEl) {
      statusEl.textContent = `✓ ${entries.length} ${entries.length === 1 ? 'Model' : 'Models'}`;
      statusEl.style.color = '#7ee081';
    }
    return true;
  } catch (err) {
    if (timer) clearTimeout(timer);
    llmPilot.connected = false;
    if (statusEl) {
      statusEl.textContent = L().llmFail;
      statusEl.style.color = '#ff7a6e';
    }
    return false;
  }
}

async function warmupLlmModel(statusEl) {
  if (!llmPilot.model || llmPilot.warming) return;
  const targetModel = llmPilot.model;
  if (llmPilot.warmModel === targetModel) return;
  llmPilot.warming = true;
  if (statusEl) {
    statusEl.textContent = currentLang === 'de' ? '⏳ Lade Modell…' : '⏳ Loading model…';
    statusEl.style.color = '#f2dfa8';
  }
  const base = normalizeLlmBaseUrl(llmPilot.endpoint);
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 45000) : null;
  try {
    const resp = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        messages: [{ role: 'user', content: 'ok' }],
        max_tokens: 1,
        temperature: 0,
        stream: false
      }),
      signal: ctrl ? ctrl.signal : undefined
    });
    if (timer) clearTimeout(timer);
    llmPilot.warming = false;
    if (resp.ok) {
      llmPilot.warmModel = targetModel;
      llmPilot.connected = true;
      if (statusEl) {
        statusEl.textContent = currentLang === 'de' ? '✓ Geladen & bereit' : '✓ Loaded & ready';
        statusEl.style.color = '#7ee081';
      }
    } else if (statusEl) {
      statusEl.textContent = `✗ HTTP ${resp.status}`;
      statusEl.style.color = '#ff7a6e';
    }
  } catch (_) {
    if (timer) clearTimeout(timer);
    llmPilot.warming = false;
    if (statusEl) {
      statusEl.textContent = L().llmFail;
      statusEl.style.color = '#ff7a6e';
    }
  }
}

function buildLlmTacticalState(ai, player) {
  const dist = Math.round(ai.pos.distanceTo(player.pos));
  const invQ = new THREE.Quaternion().copy(ai.quat).invert();
  const rel = new THREE.Vector3().copy(player.pos).sub(ai.pos).normalize().applyQuaternion(invQ);

  let bearing = 'AHEAD';
  if (rel.z > 0.35) bearing = 'BEHIND';
  else if (rel.z > -0.35) bearing = rel.x >= 0 ? 'RIGHT' : 'LEFT';
  else if (rel.x > 0.35) bearing = 'FRONT_RIGHT';
  else if (rel.x < -0.35) bearing = 'FRONT_LEFT';

  const pFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(player.quat);
  const pToAi = new THREE.Vector3().copy(ai.pos).sub(player.pos).normalize();
  const aspectDot = pFwd.dot(pToAi);
  const playerAimingAtMe = aspectDot > 0.72 && dist < 850;
  const onEnemySix = aspectDot < -0.35 && rel.z < -0.35 && dist < 1100;
  const aspect = aspectDot > 0.5 ? 'HEAD_ON' : (aspectDot < -0.5 ? 'TAIL_CHASE' : 'BEAM');

  const aiToP = new THREE.Vector3().copy(player.pos).sub(ai.pos);
  const aiToPLen = Math.max(1, aiToP.length());
  const closingSpdMs = (
    (ai.vel.x - player.vel.x) * aiToP.x +
    (ai.vel.y - player.vel.y) * aiToP.y +
    (ai.vel.z - player.vel.z) * aiToP.z
  ) / aiToPLen;
  const closingSpeedKmh = Math.round(closingSpdMs * 3.6);
  const distDeltaM = llmPilot.lastDistM !== null ? (dist - llmPilot.lastDistM) : 0;
  llmPilot.lastDistM = dist;

  const mySpdKmh = Math.round(ai.speed * 3.6);
  const enemySpdKmh = Math.round(player.speed * 3.6);
  const myAlt = Math.round(ai.pos.y);
  const enemyAlt = Math.round(player.pos.y);
  const agl = Math.round(ai.pos.y - Math.max(0, getTerrainHeight(ai.pos.x, ai.pos.z)));
  const hpPct = Math.round((ai.hp / ai.spec.hp) * 100);
  const enemyHpPct = Math.round((player.hp / player.spec.hp) * 100);
  const maxAmmo = (ai.spec.mgAmmo || 0) + (ai.spec.cannonAmmo || 0);
  const curAmmo = (ai.spec.mgAmmo > 0 ? Math.max(0, ai.mgAmmo) : 0) +
    (ai.spec.cannonAmmo > 0 ? Math.max(0, ai.cannonAmmo) : 0);
  const ammoPct = maxAmmo > 0 ? Math.round((curAmmo / maxAmmo) * 100) : 100;

  let enemyBehavior = 'LEVEL';
  if (Math.abs(player.gForce) > 3.5) enemyBehavior = 'TURNING_HARD';
  else if (player.vel.y > 18) enemyBehavior = 'CLIMBING';
  else if (player.vel.y < -18) enemyBehavior = 'DIVING';

  return {
    myPlane: ai.spec.name,
    myStyle: getPlaneCombatStyle(ai.spec),
    enemyPlane: player.spec.name,
    enemyStyle: getPlaneCombatStyle(player.spec),
    enemyBehavior,
    distM: dist,
    distDeltaM,
    closingSpeedKmh,
    bearing,
    aspect,
    myAltM: myAlt,
    aglM: agl,
    altDiffM: myAlt - enemyAlt,
    mySpdKmh,
    enemySpdKmh,
    hpPct,
    enemyHpPct,
    ammoPct,
    engTemp: Math.round(ai.engineTemp),
    onEnemySix,
    playerAimingAtMe,
    justHit: ai.aiHitTimer > 1.2,
    lastMoves: llmPilot.history.slice(-2)
  };
}

function parseLlmDecision(text) {
  if (!text) return null;
  let cleaned = String(text).trim();
  // Strip markdown code fences or <think>...</think> blocks from reasoning models
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]);
    const mv = String(obj.maneuver || '').toUpperCase().trim();
    if (!LLM_MANEUVERS.has(mv)) return null;
    const thr = String(obj.throttle || 'FULL').toUpperCase().trim();
    const flaps = typeof obj.flaps === 'boolean' ? obj.flaps : null;
    const radio = typeof obj.radio === 'string' ? obj.radio.trim().slice(0, 90) : '';
    return { maneuver: mv, throttle: thr, flaps, radio };
  } catch (_) {
    return null;
  }
}

function pollLlmTacticalPilot(ai, player) {
  if (!llmPilot.enabled || gameMode !== 'duel' || !ai.alive || !player || !player.alive) return;
  const now = performance.now();
  const minInterval = llmPilot.warmModel === llmPilot.model ? 980 : 1350;
  if (llmPilot.inFlight || llmPilot.warming || now - llmPilot.lastCallTime < minInterval) return;

  llmPilot.inFlight = true;
  llmPilot.lastCallTime = now;

  const base = normalizeLlmBaseUrl(llmPilot.endpoint);
  const state = buildLlmTacticalState(ai, player);
  const langName = currentLang === 'de' ? 'German' : 'English';

  let matchupDoctrine =
    'Matchup: Even styles — watch closingSpeedKmh and distDeltaM; if distDeltaM > 0 repeatedly, switch tactics (HIGH_YOYO or ENERGY_TRAP). ';
  if (state.myStyle === 'BnZ' && state.enemyStyle === 'TURN') {
    matchupDoctrine =
      'Matchup: You fly a fast Boom-and-Zoom aircraft vs a nimble turn-fighter! Protect your speed: if mySpdKmh < 340 and not onEnemySix, use ZOOM_CLIMB, HIGH_YOYO, or ENERGY_TRAP instead of slow turn-fighting. ';
  } else if (state.myStyle === 'TURN' && state.enemyStyle === 'BnZ') {
    matchupDoctrine =
      'Matchup: You fly a nimble turn-fighter vs a faster BnZ aircraft! Force close turning fights with GET_ON_SIX (flaps=true when mySpdKmh < 420) and SCISSORS if they dive on you. ';
  }

  const systemPrompt =
    'You are a lethal WWII fighter ace fighting to WIN a 1v1 dogfight. Your ONLY goal is to get behind the enemy tail and shoot them down. ' +
    'Reply ONLY with compact JSON (no markdown, no thinking): ' +
    '{"maneuver":"<ONE_OF>","throttle":"WEP|FULL|CRUISE|CUT","flaps":true|false,"radio":"<optional 2-5 word ' + langName + ' callout or empty string>"}. ' +
    'Maneuvers: LEAD_PURSUIT, GET_ON_SIX, HIGH_YOYO, ZOOM_CLIMB, SPLIT_S, BREAK_LEFT, BREAK_RIGHT, SCISSORS, ENERGY_TRAP. ' +
    matchupDoctrine +
    'Winning doctrine: ' +
    '1) If onEnemySix is true OR (bearing is AHEAD/FRONT_LEFT/FRONT_RIGHT and distM < 880) OR enemyHpPct < 50: pick LEAD_PURSUIT to finish the kill (use CRUISE/CUT if distM < 280 and closingSpeedKmh > 60 to avoid overshoot). ' +
    '2) If NOT onEnemySix and NOT under direct fire (playerAimingAtMe=false and justHit=false): use GET_ON_SIX (or HIGH_YOYO if enemyBehavior is TURNING_HARD and you are faster; ZOOM_CLIMB if BnZ low speed). ' +
    '3) ONLY use BREAK_LEFT, BREAK_RIGHT, SCISSORS, or SPLIT_S (aglM > 750) when playerAimingAtMe or justHit is true. Never evade when not threatened! ' +
    '4) Use throttle FULL normally, WEP only when engTemp < 98 and chasing/climbing, CRUISE/CUT to prevent overshoot or force attacker overshoot in SCISSORS. Keep radio empty most of the time.';

  const targetModel = llmPilot.model || 'local-model';
  const usedSchema = llmPilot.useJsonSchema;
  const body = {
    model: targetModel,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify(state) }
    ],
    temperature: 0.3,
    max_tokens: 72,
    reasoning_effort: 'none',
    chat_template_kwargs: { enable_thinking: false },
    stream: false
  };
  if (usedSchema) {
    body.response_format = LLM_RESPONSE_FORMAT;
  }

  // Generous 35s timeout if model is still JIT-loading in LM Studio; crisp 4.5s once warm!
  const timeoutMs = llmPilot.warmModel === targetModel ? 4500 : 35000;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;

  fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: ctrl ? ctrl.signal : undefined
  })
    .then((r) => {
      if (!r.ok) {
        if (usedSchema && (r.status === 400 || r.status === 422)) {
          llmPilot.useJsonSchema = false;
          llmPilot.lastCallTime = 0;
        }
        return null;
      }
      return r.json();
    })
    .then((data) => {
      if (timer) clearTimeout(timer);
      llmPilot.inFlight = false;
      if (!data) {
        if (llmPilot.lastCallTime !== 0) {
          llmPilot.lastCallTime = performance.now() + 2500;
        }
        return;
      }
      llmPilot.warmModel = targetModel;
      if (!gameActive || !ai.alive) return;
      const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      const dec = parseLlmDecision(content);
      if (!dec) return;

      llmPilot.connected = true;
      llmPilot.currentManeuver = dec.maneuver;
      llmPilot.maneuverUntil = performance.now() + 3000;
      llmPilot.throttleCmd = dec.throttle;
      llmPilot.flapsCmd = dec.flaps;
      llmPilot.history.push(dec.maneuver);
      if (llmPilot.history.length > 6) llmPilot.history.shift();

      // Show concise WWII radio callout only occasionally (every >= 9s) so it stays punchy, not chatty
      const nowMs = performance.now();
      if (dec.radio && dec.radio !== llmPilot.lastRadioText && nowMs - llmPilot.lastRadioTime > 9000) {
        llmPilot.lastRadioTime = nowMs;
        llmPilot.lastRadioText = dec.radio;
        if (typeof addKillFeed === 'function') {
          addKillFeed(`📻 ${ai.callsign} [${dec.maneuver.replace('_', ' ')}]: „${dec.radio}“`, ai.side);
        }
      }
    })
    .catch(() => {
      if (timer) clearTimeout(timer);
      llmPilot.inFlight = false;
      llmPilot.lastCallTime = performance.now() + 2500; // backoff so we never hammer LM Studio
    });
}

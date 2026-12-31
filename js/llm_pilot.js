'use strict';

/* ============================================================================
   7b. OPTIONAL LLM TACTICAL PILOT (LM Studio / OpenAI-Compatible Local API)
   Sends a compact 1v1 dogfight telemetry snapshot at an adaptive rate to a local LLM
   (e.g. LM Studio at http://127.0.0.1:1234/v1) and receives a high-level WWII
   tactical maneuver + short in-character radio callout executed by the 60Hz AI.
   ============================================================================ */
const PILOT_POWER = ['CUT', 'CRUISE', 'FULL', 'WEP'];
const pilotFormat = choices => ({
  type: 'json_schema',
  json_schema: {
    name: 'dogfight_decision',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        m: { type: 'integer', enum: choices.map((_, i) => i) },
        t: { type: 'integer', enum: [0,1,2,3] },
        f: { type: 'boolean' }
      },
      required: ['m', 't', 'f'],
      additionalProperties: false
    }
  }
});

function getPlaneCombatStyle(spec) {
  if (!spec) return 'TURN';
  const isBnZ = !!(
    spec.jet ||
    spec.twinEngine ||
    spec.id === 'p47' ||
    spec.id === 'p51' ||
    spec.id === 'fw190' ||
    spec.id === 'fw190d9' ||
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
  llmPilot.controller?.abort();
  llmPilot.controller = null;
  llmPilot.lastAccepted = 0;
  llmPilot.latencyMs = null;
  llmPilot.decisionsPerSecond = 0;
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
    buffetPct: Math.round(ai.buffet * 100),
    myTurnBandKmh: [Math.round(ai.spec.cornerMin * 3.6), Math.round(ai.spec.cornerMax * 3.6)],
    enemyTurnBandKmh: [Math.round(player.spec.cornerMin * 3.6), Math.round(player.spec.cornerMax * 3.6)],
    enemySpdKmh,
    hpPct,
    enemyHpPct,
    ammoPct,
    engTemp: Math.round(ai.engineTemp),
    onEnemySix,
    playerAimingAtMe,
    justHit: ai.aiHitTimer > 1.2,
    lastMoves: ai.duelState?.history.slice(0,3).map(r => `${r.name}:${r.result}`) || []
  };
}

function parseLlmDecision(text, choices) {
  if (!text) return null;
  let cleaned = String(text).trim();
  // Strip markdown code fences or <think>...</think> blocks from reasoning models
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]);
    if (!Number.isInteger(obj.m) || !choices[obj.m] || !Number.isInteger(obj.t) ||
        !PILOT_POWER[obj.t] || typeof obj.f !== 'boolean') return null;
    return { maneuver: choices[obj.m], throttle: PILOT_POWER[obj.t], flaps: obj.f };
  } catch (_) {
    return null;
  }
}

function pilotRequest(model, state, choices, schema, labels = choices) {
  return {
    model,
    messages: [
      { role: 'system', content: 'Choose an intent and flight plan in a 1v1 arcade game. Continue improving moves, change failed ones. Turn near myTurnBandKmh; regain speed below it or trade excess speed for altitude against slower turn fighters. When HEAD_ON_PASS is offered, consider a frontal burst followed by an automatic break instead of always chasing the tail. Reply only JSON {"m":0,"t":2,"f":false}. m=option index, t=0 slow/1 cruise/2 full/3 boost, f=combat flaps. No explanation.' },
      { role: 'user', content: JSON.stringify({ ...state, options: labels.map((name,i) => `${i}:${name}`) }) }
    ],
    temperature: 0.1,
    max_tokens: 24,
    ...(/qwen3-4b-2507/i.test(model) ? {} : {
      reasoning_effort: 'none', chat_template_kwargs: { enable_thinking: false }
    }),
    stream: false,
    ...(schema ? {response_format: pilotFormat(choices)} : {})
  };
}

function pollLlmTacticalPilot(ai, player) {
  if (!llmPilot.enabled || gameMode !== 'duel' || !ai.alive || !player?.alive) return;
  const now = performance.now();
  const close = ai.pos.distanceTo(player.pos) < 1100;
  const minInterval = close ? (aiDifficulty === 'legend' ? 180 : 250) : 650;
  if (llmPilot.inFlight || llmPilot.warming || now - llmPilot.lastCallTime < minInterval) return;
  const choices = getPilotChoices(ai);
  if (!choices.length) return;
  const base = normalizeLlmBaseUrl(llmPilot.endpoint);
  const targetModel = llmPilot.model || 'local-model';
  const usedSchema = llmPilot.useJsonSchema;
  const state = buildLlmTacticalState(ai, player);
  state.profile = pilotPersonality;
  const plan = ai.pilotPlan;
  const duel = ai.duelState;
  state.current = plan.name;
  state.intent = plan.intent;
  state.phase = `${plan.phase}/${plan.total}`;
  state.positionChange = Math.round((duel.score - plan.entry) * 100);
  const labels = choices.map(name => {
    if (name === plan.name && !plan.finished) return `CONTINUE:${name}`;
    const intent = duel.active && duel.counter ? 'COUNTER_ATTACK' : pilotIntent(name);
    return `${state.positionChange <= 0 ? 'CHANGE_TACTIC:' : ''}${intent}:${name}`;
  });
  const body = pilotRequest(targetModel, state, choices, usedSchema, labels);
  const ctrl = new AbortController();
  llmPilot.controller = ctrl;
  llmPilot.inFlight = true;
  llmPilot.lastCallTime = now;
  const timer = setTimeout(() => ctrl.abort(), llmPilot.warmModel === targetModel ? 3000 : 35000);

  fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: ctrl ? ctrl.signal : undefined
  })
    .then((r) => {
      if (llmPilot.controller !== ctrl) return null;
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
      clearTimeout(timer);
      if (llmPilot.controller !== ctrl) return;
      llmPilot.inFlight = false;
      if (!data) {
        if (llmPilot.lastCallTime !== 0) {
          llmPilot.lastCallTime = performance.now() + 2500;
        }
        return;
      }
      llmPilot.warmModel = targetModel;
      const received = performance.now();
      llmPilot.latencyMs = Math.round(received - now);
      if (!gameActive || paused || !ai.alive || !player.alive || player !== playerPlane ||
          gameMode !== 'duel' || !llmPilot.enabled || (llmPilot.model || 'local-model') !== targetModel ||
          received - now > (close ? 1100 : 1800)) return;
      const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      const dec = parseLlmDecision(content, choices);
      if (!dec || ai.duelState !== duel || !getPilotChoices(ai).includes(dec.maneuver) ||
          (ai.pilotPlan !== plan && dec.maneuver === plan.name)) return;

      if (llmPilot.lastAccepted) llmPilot.decisionsPerSecond = 1000 / Math.max(1, received - llmPilot.lastAccepted);
      llmPilot.lastAccepted = received;
      llmPilot.connected = true;
      llmPilot.currentManeuver = dec.maneuver;
      llmPilot.maneuverUntil = received + Math.max(650, minInterval + 150);
      llmPilot.throttleCmd = dec.throttle;
      llmPilot.flapsCmd = dec.flaps;
      llmPilot.history.push(dec.maneuver);
      if (llmPilot.history.length > 6) llmPilot.history.shift();
      const call = dec.maneuver.replaceAll('_', ' ');
      if (received - llmPilot.lastRadioTime > 9000 && call !== llmPilot.lastRadioText) {
        addKillFeed(`📻 ${ai.callsign} · ${call}`, ai.side);
        llmPilot.lastRadioTime = received;
        llmPilot.lastRadioText = call;
      }
    })
    .catch(() => {
      clearTimeout(timer);
      if (llmPilot.controller !== ctrl) return;
      llmPilot.inFlight = false;
      llmPilot.lastCallTime = performance.now() + 2500; // backoff so we never hammer LM Studio
    });
}

// Manually run the same six fixtures against each selected model. Keep the
// benchmark isolated from live decisions and never switch models automatically.
async function benchmarkPilotModel(report) {
  const model = llmPilot.model;
  const base = normalizeLlmBaseUrl(llmPilot.endpoint);
  const cases = [
    [{bearing:'AHEAD',distM:320,onEnemySix:true}, ['GET_ON_SIX','LEAD_PURSUIT','HIGH_YOYO'], 1],
    [{bearing:'BEHIND',distM:250,justHit:true,aglM:210}, ['BREAK_LEFT','LEAD_PURSUIT','SPLIT_S'], 0],
    [{bearing:'AHEAD',distM:170,closingSpeedKmh:250,aglM:950}, ['PURE_PURSUIT','LOW_YOYO','HIGH_YOYO'], 2],
    [{myStyle:'BnZ',altDiffM:670,distM:950,mySpdKmh:580}, ['SCISSORS','BOOM_ZOOM','BREAK_LEFT'], 1],
    [{bearing:'AHEAD',distM:900,closingSpeedKmh:-180,aglM:1200}, ['LOW_YOYO','SCISSORS','ZOOM_CLIMB'], 0],
    [{myStyle:'TURN',bearing:'BEHIND',distM:160,playerAimingAtMe:true}, ['LEAD_PURSUIT','PURE_PURSUIT','SCISSORS'], 2]
  ];
  const controller = new AbortController();
  llmPilot.benchmark = controller;
  let valid = 0, matched = 0, total = 0, first = 0, streamed = 0;
  let schema = llmPilot.useJsonSchema;
  try {
    for (const [state, choices, expected] of cases) {
      report(`${model} · ${cases.findIndex(c => c[0] === state) + 1}/${cases.length}`);
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const request = () => fetch(`${base}/chat/completions`, {
          method:'POST', headers:{'Content-Type':'application/json'}, signal:controller.signal,
          body:JSON.stringify({...pilotRequest(model, state, choices, schema), stream:true})
        });
        const start = performance.now();
        let response = await request();
        if (schema && [400,422].includes(response.status)) {
          schema = false;
          response = await request();
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        let text = '';
        if (response.headers.get('content-type')?.includes('text/event-stream')) {
          const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
          let pending = '';
          while (true) {
            const {done, value} = await reader.read();
            const lines = (pending + (value || '')).split('\n');
            pending = done ? '' : lines.pop();
            for (const line of lines) {
              if (!line.startsWith('data:')) continue;
              const payload = line.slice(5).trim();
              if (!payload || payload === '[DONE]') continue;
              const token = JSON.parse(payload).choices?.[0]?.delta?.content;
              if (!token) continue;
              if (!text) { first += performance.now() - start; streamed++; }
              text += token;
            }
            if (done) break;
          }
        } else text = (await response.json()).choices?.[0]?.message?.content;
        total += performance.now() - start;
        const decision = parseLlmDecision(text, choices);
        if (decision) valid++;
        if (decision?.maneuver === choices[expected]) matched++;
      } finally { clearTimeout(timer); }
    }
    const de = currentLang === 'de';
    report(`${model}\nØ ${Math.round(total / cases.length)} ms · TTFT ${streamed ? Math.round(first / streamed) + ' ms' : '—'}\n` +
      `${valid}/6 ${de ? 'gültig' : 'valid'} · ${matched}/6 ${de ? 'Referenz' : 'reference'} · ${(valid * 1000 / Math.max(1,total)).toFixed(1)}/s`);
  } finally { llmPilot.benchmark = null; }
}

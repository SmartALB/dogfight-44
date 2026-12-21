'use strict';

// Multi-pilot Nostr Arena (2-6 pilots): private invite links (default) or
// optional public Kind-30078 lobby discovery. Uses ephemeral keys only.
const nostrArena = (() => {
  const relays = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.damus.io'];
  const kind = 24444;
  const lobbyKind = 30078;
  const lobbyTag = 'dogfight44-arena';
  const now = () => Math.floor(Date.now() / 1000);
  const hex = /^[a-f0-9]{64}$/;
  const supported = window.isSecureContext && /^https?:$/.test(location.protocol) &&
    window.WebSocket && window.DuelCrypto;
  const modeEl = document.getElementById('opt-mode');
  const panel = document.getElementById('arena-panel');
  const link = document.getElementById('arena-link');
  const copy = document.getElementById('arena-copy');
  const note = document.getElementById('arena-message');
  const listEl = document.getElementById('arena-lobby-list');
  const publicBox = document.getElementById('arena-public');
  const connection = document.getElementById('arena-connection');
  const dataMode = () => connection.value === 'nostr';
  const endpoint = document.getElementById('arena-endpoint');
  const preset = document.getElementById('arena-preset');
  // Stable invitation IDs only. Never accept a URL supplied by an invite.
  const presets = new Map([
    ['oa', 'wss://relay.openagents.com'],
    ['sigit', 'wss://relay.sigit.io'],
    ['ditto', 'wss://relay.ditto.pub']
  ]);
  if (location.origin === 'http://127.0.0.1:8045') presets.set('local', 'ws://127.0.0.1:8046');
  let customAddress = '';
  function choosePreset(id) {
    cancelDataTest();
    if (!endpoint.readOnly) customAddress = endpoint.value;
    preset.value = id;
    endpoint.readOnly = !!id;
    endpoint.value = presets.get(id) || customAddress;
    document.getElementById('arena-address').hidden = !!id;
  }
  function relayChanged() {
    cancelDataTest();
    if (!pending?.data) return;
    if (hosting) {
      if (pending.preset === preset.value) return;
      reset();
      show('dataChanged');
    } else if (pending.preset) {
      show(relayMismatch() ? 'dataMismatch' : 'guestReady');
    }
    updatePanel();
  }
  function relayMismatch() {
    return pending?.preset && new URL(presets.get(pending.preset)).href !== dataEndpoint();
  }
  const dataButton = document.getElementById('arena-data-test');
  const dataResult = document.getElementById('arena-data-result');
  let dataProbe;

  function cancelDataTest() {
    dataProbe?.abort();
    dataProbe = null;
    dataButton.disabled = false;
    dataResult.textContent = '';
  }

  async function testData() {
    if (!dataMode() || dataProbe) return;
    const url = dataEndpoint();
    if (!url) {
      dataResult.textContent = L().arena.dataInvalid;
      endpoint.focus();
      return;
    }
    const run = dataProbe = new AbortController();
    dataButton.disabled = true;
    dataResult.textContent = L().hangar.dataTesting;
    try {
      const { error, auth, rtt } = await testNostrData(url, run.signal);
      if (run.signal.aborted) return;
      dataResult.textContent = error ? L().networkStatus[error] || L().networkStatus.relay :
        `${L().hangar.dataPassed} · RTT ${rtt} ms · NIP-42: ${auth}/2`;
    } catch {
      if (!run.signal.aborted) dataResult.textContent = L().networkStatus.relay;
    } finally {
      if (dataProbe === run) { dataProbe = null; dataButton.disabled = false; }
    }
  }
  const turnPassword = document.getElementById('turn-password');
  const testButton = document.getElementById('arena-test');
  const testResult = document.getElementById('arena-test-result');
  const ipButton = document.getElementById('arena-ip-test');
  const ipResult = document.getElementById('arena-ip-result');
  let ipMismatch = false;
  let activeProbe = null;
  const launch = document.getElementById('btn-launch');
  const inviteCard = document.getElementById('arena-invite');
  const dataPanel = document.getElementById('arena-data');
  const advanced = document.getElementById('arena-advanced');
  const relayTest = document.getElementById('arena-relay-test');
  let hosting = false;
  let pending = null, message = '', browser = null, selectedLobby = null;

  function updatePanel() {
    if (!panel.hidden) pilotID.resume();
    const invited = !!pending && !hosting && !pending.isPublic;
    const tr = L().hangar;
    const data = dataMode();
    const mismatch = invited && !!pending.data !== data;
    const fixedRelay = invited && pending.data && pending.preset && !relayMismatch();
    inviteCard.hidden = !invited;
    document.getElementById('arena-roles').hidden = invited;
    document.getElementById('arena-transport').hidden = invited && pending.data && data;
    document.getElementById('arena-preset-label').hidden = !!fixedRelay;
    document.getElementById('arena-address').hidden = !!preset.value;
    document.getElementById('arena-data-hint').textContent = fixedRelay ? tr.dataInviteHint : tr.dataHint;
    const testContainer = fixedRelay ? advanced : dataPanel;
    if (relayTest.parentNode !== testContainer) testContainer.append(relayTest);
    advanced.hidden = data && !fixedRelay;
    document.getElementById('arena-unavailable').hidden = !!window.RTCPeerConnection || invited;
    document.getElementById('arena-data-wait').hidden = !data || invited || hosting;
    document.getElementById('arena-public-option').hidden = data;
    document.getElementById('mission-brief').hidden = invited;
    if (invited) {
      const mode = pending.mode === 'team' ? tr.inviteTeam : L().modeFfa;
      const route = pending.data ? `Nostr · ${pending.preset ? new URL(presets.get(pending.preset)).host : tr.dataCustom}` : 'WebRTC';
      document.getElementById('arena-summary').textContent = `${mode} · ${tr.arenaMax}: ${pending.max}\n${route}`;
    }
    launch.textContent = invited ? tr.arenaJoin : L().btnLaunch;
    document.getElementById('arena-host').setAttribute('aria-pressed', String(hosting));
    document.getElementById('arena-join').setAttribute('aria-pressed', String(!hosting));
    document.getElementById('arena-settings').hidden = !hosting;
    document.getElementById('arena-private').hidden = publicBox.checked;
    document.getElementById('arena-public-hint').hidden = !publicBox.checked;
    document.getElementById('arena-guest').hidden = hosting || !!invited || dataMode();
    launch.disabled = (!pending && !(hosting && publicBox.checked)) || !!relayMismatch() || mismatch;
    if (hosting || invited || dataMode()) stopBrowse();
    else if (!browser) startBrowse();
    else {
      const empty = listEl.querySelector('.arena-lobby-empty');
      if (empty) empty.textContent = L().arena.lobbyEmpty;
      for (const button of listEl.querySelectorAll('.arena-join-btn')) button.textContent = L().arena.join;
    }
  }

  function chooseRole(asHost) {
    if (hosting === asHost) return;
    reset();
    hosting = asHost;
    if (hosting && dataMode() && !endpoint.value) choosePreset('oa');
    updatePanel();
  }

  // An optional NIP-07 proof binds exactly one ephemeral public key. It is
  // never published as an event or used to sign individual ICE messages.
  function binding(pub, expires) {
    return { kind: kind + 1, content: 'Dogfight 44: private duel identity',
      tags: [['p', pub], ['expiration', String(expires)]] };
  }
  function validProof(proof, pub, expires) {
    const expected = binding(pub, expires);
    return proof && proof.kind === expected.kind && proof.content === expected.content &&
      JSON.stringify(proof.tags) === JSON.stringify(expected.tags) &&
      Math.abs(now() - proof.created_at) <= 7260 && DuelCrypto.verifyEvent(proof);
  }

  function show(key) {
    message = key;
    if (note) note.textContent = (L().arena?.[key] || L().invite?.[key] || '')
      .replace('{relay}', presets.get(pending?.preset) || '');
    note.hidden = key === 'guestReady' && !!pending && !pending.isPublic;
  }

  function reset() {
    pending?.key.fill(0);
    pending = null;
    selectedLobby = null;
    if (link) { link.value = ''; link.hidden = true; }
    if (copy) copy.disabled = true;
    show('');
  }

  function makeRoom(opts) {
    const key = DuelCrypto.generateSecretKey();
    const pub = DuelCrypto.getPublicKey(key);
    return {
      arena: true, key, pub,
      host: opts.host || pub,
      slot: opts.host ? 1 : 0,
      secret: opts.secret || '',
      expires: opts.expires || (now() + 7200),
      mode: opts.mode === 'team' ? 'team' : 'ffa',
      max: Math.max(2, Math.min(6, Number(opts.max) || 6)),
      name: String(opts.name || 'Arena \'44').trim().slice(0, 24) || 'Arena \'44',
      isPublic: !!opts.isPublic
    };
  }

  function readInvite() {
    if (!supported || !panel || !location.hash.startsWith('#arena=')) return;
    const match = /^#arena=(?:df2|dn1)\.([a-f0-9]{64})\.([a-f0-9]{32})\.(\d{10})\.(ffa|team)\.([2-6])(?:\.([a-z]{1,12}))?$/.exec(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    if (typeof gameActive !== 'undefined' && gameActive) return;
    reset();
    hosting = false;
    modeEl.value = 'arena';
    if (match && +match[3] > now() && +match[3] <= now() + 7260 &&
        (!match[6] || (match[0].startsWith('#arena=dn1.') && presets.has(match[6])))) {
      pending = makeRoom({ host: match[1], secret: match[2], expires: +match[3], mode: match[4], max: +match[5], isPublic: false });
      pending.data = match[0].startsWith('#arena=dn1.');
      if (pending.data) {
        connection.value = 'nostr';
        pending.preset = match[6] || '';
        choosePreset(pending.preset);
        syncConnection();
      }
      show(!!pending.data === dataMode() ? 'guestReady' : 'dataRequired');
    } else show('invalid');
    modeEl.dispatchEvent(new Event('change'));
    if (pending) requestAnimationFrame(() => {
      if (!inviteCard.hidden && !panel.hidden) inviteCard.scrollIntoView({ block: 'center' });
    });
  }

  function createHostRoom() {
    reset();
    const isPublic = !!document.getElementById('arena-public')?.checked;
    const secret = isPublic ? '' : Array.from(crypto.getRandomValues(new Uint8Array(16)),
      b => b.toString(16).padStart(2, '0')).join('');
    const mode = document.getElementById('arena-mode')?.value === 'team' ? 'team' : 'ffa';
    const max = Math.max(2, Math.min(6, parseInt(document.getElementById('arena-max')?.value, 10) || 6));
    const name = document.getElementById('arena-name')?.value || 'Arena \'44';
    pending = makeRoom({ secret, expires: now() + 7200, mode, max, name, isPublic });
    pending.data = dataMode();
    pending.preset = pending.data ? preset.value : '';
    if (!isPublic && link && copy) {
      link.value = `${location.origin}${location.pathname}#arena=${pending.data ? 'dn1' : 'df2'}.${pending.pub}.${secret}.${pending.expires}.${mode}.${max}`;
      if (pending.preset) link.value += `.${pending.preset}`;
      link.hidden = copy.disabled = false;
      show('hostPrivate');
    } else {
      show('hostPublic');
    }
    return pending;
  }

  function selectPublicRoom(entry) {
    reset();
    selectedLobby = entry;
    pending = makeRoom({ host: entry.pub, secret: '', expires: now() + 7200, mode: entry.mode, max: entry.max, name: entry.name, isPublic: true });
    updatePanel();
    show('lobbySelected');
  }

  function syncConnection() {
    cancelDataTest();
    cancelProbe();
    const direct = connection.value === 'direct';
    const data = dataMode();
    publicBox.disabled = data;
    if (data) publicBox.checked = false;
    dataPanel.hidden = !data;
    relayTest.hidden = !data;
    advanced.hidden = data;
    advanced.open = connection.value === 'relay';
    document.getElementById('arena-diagnostics').hidden = data;
    document.querySelector('[data-hangar-text="nostrPrivacy"]').hidden = data;
    document.getElementById('arena-ip-check').hidden = !direct;
    document.getElementById('arena-turn').hidden = direct || data;
    document.getElementById('arena-direct-note').hidden = !direct;
    document.getElementById('arena-relay-note').hidden = direct || data;
    if (direct || data) turnPassword.value = '';
    if (message === 'turnInvalid') show('');
  }

  function connectionConfig() {
    if (dataMode() || !window.RTCPeerConnection) return null;
    if (connection.value === 'direct') {
      return { iceTransportPolicy: 'all', iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
    }
    const urls = document.getElementById('turn-url').value.trim();
    const username = document.getElementById('turn-user').value.trim();
    const credential = turnPassword.value;
    if (!/^turns?:(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?(?:\?transport=(?:udp|tcp))?$/i.test(urls) ||
        !username || !credential) return null;
    const config = { iceTransportPolicy: 'relay', iceServers: [{ urls, username, credential }] };
    // Validate browser support before consuming the invitation. No ICE gathering here.
    try {
      const probe = new RTCPeerConnection(config);
      const relayOnly = probe.getConfiguration().iceTransportPolicy === 'relay';
      probe.close();
      return relayOnly ? config : null;
    } catch { return null; }
  }

  function cancelProbe(clearIP = true) {
    activeProbe?.finish('');
    testResult.textContent = '';
    if (clearIP) {
      ipMismatch = false;
      ipResult.textContent = '';
      ipResult.classList.remove('warning');
    }
  }

  // Parse literals only. URL normalizes alternate IPv6 spellings without a request.
  function normalizeIP(value) {
    if (typeof value !== 'string' || value.length > 45) return null;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value) && value.split('.').every(n => String(+n) === n && +n <= 255)) {
      return value;
    }
    if (!value.includes(':') || !/^[a-f0-9:.]+$/i.test(value)) return null;
    try { return new URL(`https://[${value}]/`).hostname.slice(1, -1); }
    catch { return null; }
  }

  function isPublicIP(ip) {
    if (!ip.includes(':')) {
      const [a, b, c] = ip.split('.').map(Number);
      return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
        (a === 192 && b === 0 && (c === 0 || c === 2)) ||
        (a === 198 && (b === 18 || b === 19)) ||
        (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113));
    }
    const parts = ip.split(':');
    if (!parts[0]) return false;
    const first = parseInt(parts[0], 16);
    const second = parts[1] ? parseInt(parts[1], 16) : 0;
    return first >= 0x2000 && first <= 0x3fff && !(first === 0x2001 && second === 0x0db8);
  }

  async function compareFamily(family, addresses, signal) {
    if (!addresses.size) return 'ipNoStun';
    const url = family === 4 ? 'https://api.ipify.org/' : 'https://api6.ipify.org/';
    try {
      const response = await fetch(url, {
        signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error'
      });
      if (!response.ok) return 'ipNoHttps';
      const httpsIP = normalizeIP((await response.text()).trim());
      if (!httpsIP || httpsIP.includes(':') !== (family === 6)) return 'ipNoHttps';
      return addresses.size === 1 && addresses.has(httpsIP) ? 'ipMatch' : 'ipDifferent';
    } catch { return 'ipNoHttps'; }
  }

  // Gather locally only. Never send a description or consume a pending invite.
  async function testConnection(compareIP = false) {
    if (compareIP && connection.value !== 'direct') return;
    cancelProbe(compareIP);
    const config = connectionConfig();
    if (!config) {
      testResult.textContent = L().arena.turnInvalid;
      return;
    }
    const relay = config.iceTransportPolicy === 'relay';
    const counts = { host: 0, srflx: 0, relay: 0 };
    const protocols = new Set();
    const output = compareIP ? ipResult : testResult;
    const addresses = { 4: new Set(), 6: new Set() };
    const controller = new AbortController();
    const run = { finish, compareIP };
    activeProbe = run;
    let pc, timer;
    function finish(text) {
      if (activeProbe !== run) return;
      activeProbe = null;
      clearTimeout(timer);
      controller.abort();
      addresses[4].clear();
      addresses[6].clear();
      pc?.close();
      ipButton.disabled = testButton.disabled = false;
      output.textContent = text;
    }
    async function report(timeout) {
      if (activeProbe !== run || !pc) return;
      clearTimeout(timer);
      pc.onicecandidate = null;
      pc.close();
      pc = null;
      if (compareIP) {
        timer = setTimeout(() => controller.abort(), 6000);
        const results = await Promise.all([4, 6].map(f => compareFamily(f, addresses[f], controller.signal)));
        if (activeProbe !== run) return;
        const tr = L().hangar;
        ipMismatch = results.includes('ipDifferent');
        ipResult.classList.toggle('warning', ipMismatch);
        const lines = [`IPv4: ${tr[results[0]]}`, `IPv6: ${tr[results[1]]}`];
        if (timeout) lines.push(tr.testTimeout);
        if (!counts.srflx && !addresses[4].size && !addresses[6].size) lines.push(counts.host ? tr.testLocal : tr.testNone);
        if (ipMismatch) lines.push(tr.ipWarning);
        finish([...lines, tr.ipCaution].join('\n'));
        return;
      }
      const tr = L().hangar;
      const lines = [];
      if (timeout) lines.push(tr.testTimeout);
      if (relay) {
        lines.push(counts.relay && !counts.host && !counts.srflx ? tr.testRelay : tr.testNoRelay);
      } else {
        lines.push(`${tr.testDirect}: host ${counts.host} · srflx ${counts.srflx}`);
        lines.push(counts.srflx ? tr.testPublic : counts.host ? tr.testLocal : tr.testNone);
      }
      if (protocols.size) lines.push(`${relay ? tr.turnTransport : 'ICE'}: ${[...protocols].join(' / ')}`);
      finish([...lines, tr.testScope].join('\n'));
    }
    ipButton.disabled = testButton.disabled = true;
    output.textContent = L().hangar.testing;
    try {
      pc = new RTCPeerConnection(config);
      if (relay && pc.getConfiguration().iceTransportPolicy !== 'relay') return finish(L().hangar.testNoRelay);
      pc.onicecandidate = ({ candidate }) => {
        if (!candidate) return report(false);
        if (!candidate.candidate) return;
        if (relay && candidate.type !== 'relay') return finish(L().hangar.testNoRelay);
        if (compareIP && (candidate.type === 'srflx' || candidate.type === 'host')) {
          const ip = normalizeIP(candidate.address);
          if (ip && (candidate.type === 'srflx' || isPublicIP(ip))) addresses[ip.includes(':') ? 6 : 4].add(ip);
        }
        if (Object.hasOwn(counts, candidate.type)) counts[candidate.type]++;
        const protocol = relay ? candidate.relayProtocol : candidate.protocol;
        if (protocol) protocols.add(protocol.toUpperCase());
      };
      timer = setTimeout(() => report(true), 10000);
      pc.createDataChannel('diagnostic');
      await pc.setLocalDescription();
    } catch {
      finish(relay ? L().hangar.testNoRelay : L().hangar.testFailed);
    }
  }

  function take(approved = null) {
    cancelDataTest();
    if (activeProbe?.compareIP || (ipMismatch && connection.value === 'direct' && !window.confirm(L().hangar.ipConfirm))) {
      document.getElementById('arena-advanced').open = true;
      connection.focus();
      return null;
    }
    cancelProbe(false);
    if (!pending && hosting && publicBox.checked) createHostRoom();
    if (!pending) return null;
    if (pending.expires <= now()) { reset(); updatePanel(); show('invalid'); return null; }
    if (!!pending.data !== dataMode()) { show('dataRequired'); return null; }
    if (pilotID.checking) {
      const request = pending;
      // Never silently launch as a guest after a failed automatic restore.
      return pilotID.checking.then(restored => !restored && pending === request &&
        !panel.hidden ? take() : null);
    }
    if (relayMismatch()) { show('dataMismatch'); return null; }
    const url = dataMode() && dataEndpoint();
    const config = connectionConfig();
    if (dataMode() && !url) {
      show('dataInvalid');
      endpoint.focus();
      return null;
    }
    if (!dataMode() && !config) {
      document.getElementById('arena-advanced').open = true;
      show('turnInvalid');
      document.getElementById('turn-url').focus();
      return null;
    }
    if (pilotID.selected && !approved) {
      const request = pending;
      return pilotID.sign(request).then(proof => {
        if (!proof || pending !== request || modeEl.value !== 'arena' ||
            (dataMode() && dataEndpoint() !== url) || !pilotID.selected) return null;
        return take(proof);
      });
    }
    const room = pending;
    pending = null;
    reset();
    stopBrowse();
    room.login = false;
    room.proof = approved;
    room.dataUrl = url;
    room.rtcConfig = config;
    cancelProbe();
    turnPassword.value = '';
    return room;
  }

  function dataEndpoint() {
    try {
      const u = new URL(endpoint.value.trim());
      const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
      if (u.protocol !== 'wss:' && !(local && u.protocol === 'ws:')) return null;
      if (u.username || u.password || u.hash || u.search ||
          relays.some(r => new URL(r).hostname === u.hostname.replace(/\.$/, ''))) return null;
      return u.href;
    } catch { return null; }
  }

  function renderLobby(rooms) {
    if (!listEl) return;
    listEl.innerHTML = '';
    if (!rooms.length) {
      const empty = document.createElement('div');
      empty.className = 'arena-lobby-empty';
      empty.textContent = L().arena?.lobbyEmpty || 'No public arenas found.';
      listEl.appendChild(empty);
      return;
    }
    for (const r of rooms) {
      const row = document.createElement('div');
      row.className = 'arena-lobby-row' + (selectedLobby?.pub === r.pub ? ' selected' : '');
      const info = document.createElement('span');
      info.textContent = `${r.name} · ${r.mode.toUpperCase()} · ${r.players}/${r.max}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-sec arena-join-btn';
      btn.textContent = L().arena?.join || 'Join';
      btn.onclick = () => {
        selectPublicRoom(r);
        renderLobby(rooms);
        document.getElementById('btn-launch')?.click();
      };
      row.append(info, btn);
      listEl.appendChild(row);
    }
  }

  function browse(onUpdate) {
    const { verifyEvent } = DuelCrypto;
    const rooms = new Map();
    const sockets = [];
    let closed = false;
    const emit = () => {
      if (closed) return;
      const cutoff = now() - 120;
      const list = [];
      for (const [pub, r] of rooms) {
        if (!r.open || r.players <= 0 || r.players >= r.max || r.created_at < cutoff) {
          rooms.delete(pub);
          continue;
        }
        list.push(r);
      }
      list.sort((a, b) => b.created_at - a.created_at);
      onUpdate(list);
    };
    for (const url of relays) {
      const ws = new WebSocket(url);
      sockets.push(ws);
      ws.onopen = () => {
        if (closed) return;
        ws.send(JSON.stringify(['REQ', 'df44-lobby', { kinds: [lobbyKind], '#t': [lobbyTag], since: now() - 120, limit: 30 }]));
      };
      ws.onmessage = ev => {
        if (closed || typeof ev.data !== 'string' || ev.data.length > 8192) return;
        try {
          const [op, sub, e] = JSON.parse(ev.data);
          if (op === 'CLOSED' && sub === 'df44-lobby') return ws.close();
          if (op !== 'EVENT' || sub !== 'df44-lobby' || e.kind !== lobbyKind || !hex.test(e.pubkey) ||
              !Number.isInteger(e.created_at) || e.created_at < now() - 120 || e.created_at > now() + 30) return;
          const dTag = e.tags?.find(t => t[0] === 'd')?.[1];
          if (dTag !== e.pubkey || !verifyEvent(e)) return;
          const prev = rooms.get(e.pubkey);
          if (prev && prev.created_at >= e.created_at) return;
          const data = JSON.parse(e.content);
          if (!data || data.v !== 1 || typeof data.name !== 'string') return;
          const mode = data.mode === 'team' ? 'team' : data.mode === 'ffa' ? 'ffa' : null;
          const max = Number.isInteger(data.max) && data.max >= 2 && data.max <= 6 ? data.max : null;
          const players = Number.isInteger(data.players) && data.players >= 0 && data.players <= 6 ? data.players : null;
          if (!mode || max === null || players === null || typeof data.open !== 'boolean') return;
          rooms.set(e.pubkey, {
            pub: e.pubkey, name: data.name.trim().slice(0, 24) || 'Arena \'44',
            mode, max, players, open: data.open, created_at: e.created_at
          });
          emit();
        } catch { /* ignore malformed lobby events */ }
      };
    }
    const prune = setInterval(emit, 15000);
    return {
      close() {
        if (closed) return;
        closed = true;
        clearInterval(prune);
        for (const ws of sockets) ws.close();
      }
    };
  }

  function startBrowse() {
    stopBrowse();
    if (!supported || !listEl || dataMode()) return;
    renderLobby([]);
    browser = browse(renderLobby);
  }

  function stopBrowse() {
    browser?.close();
    browser = null;
  }

  function host(room, callbacks) {
    const { nip44, finalizeEvent, verifyEvent } = DuelCrypto;
    let proof = null, closed = false, locked = false, players = 1;
    let deadline, heartbeat, budget = 64, budgetWindow = now();
    const sockets = [], seen = new Set(), pendingGuests = new Map(), perPeerRate = new Map();
    const expire = setTimeout(() => callbacks.onFail('expired'), Math.max(0, room.expires * 1000 - Date.now()));
    const conversation = pub => nip44.utils.getConversationKey(room.key, pub);

    function sendAll(frame) {
      for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.send(frame);
    }

    function publishLobby(open = true) {
      if (!room.isPublic || closed) return;
      try {
        const event = finalizeEvent({
          kind: lobbyKind,
          created_at: now(),
          content: JSON.stringify({
            v: 1, name: room.name, mode: room.mode,
            players: open ? players : 0, max: room.max,
            open: open && !locked && players < room.max
          }),
          tags: [['d', room.pub], ['t', lobbyTag], ['expiration', String(now() + (open ? 90 : 5))]]
        }, room.key);
        sendAll(JSON.stringify(['EVENT', event]));
      } catch { /* non-fatal */ }
    }

    function sendOffer(guestPub, sdp) {
      if (closed || !hex.test(guestPub)) return;
      try {
        const content = nip44.encrypt(JSON.stringify({
          type: 'offer', sdp, proof, secret: room.secret, expires: room.isPublic ? 0 : room.expires
        }), conversation(guestPub));
        const event = finalizeEvent({
          kind, created_at: now(), content, tags: [['p', guestPub], ['expiration', String(now() + 120)]]
        }, room.key);
        sendAll(JSON.stringify(['EVENT', event]));
      } catch { /* ignore */ }
    }

    function clearPending(guestPub) {
      const timer = pendingGuests.get(guestPub);
      if (timer) clearTimeout(timer);
      pendingGuests.delete(guestPub);
    }

    function close() {
      if (closed) return;
      if (room.isPublic) publishLobby(false);
      closed = true;
      clearTimeout(expire);
      clearTimeout(deadline);
      clearInterval(heartbeat);
      for (const timer of pendingGuests.values()) clearTimeout(timer);
      pendingGuests.clear();
      for (const ws of sockets) ws.close();
      room.key.fill(0);
      room.secret = '';
    }

    function receive(ws, data) {
      if (closed || typeof data !== 'string' || data.length > 100000) return;
      let event, payload;
      try {
        if (room.expires <= now()) return callbacks.onFail('expired');
        const [op, sub, e] = JSON.parse(data);
        if ((op === 'CLOSED' && sub === 'df44') || (op === 'OK' && e === false)) {
          ws.close();
          return;
        }
        if (now() - budgetWindow >= 10) { budgetWindow = now(); budget = 64; perPeerRate.clear(); }
        if (op !== 'EVENT' || sub !== 'df44' || e.kind !== kind || !hex.test(e.pubkey) ||
            e.pubkey === room.pub || e.tags[0]?.[0] !== 'p' || e.tags[0]?.[1] !== room.pub ||
            !Number.isInteger(e.created_at) || Math.abs(now() - e.created_at) > 90 ||
            seen.has(e.id) || !hex.test(e.id) || --budget < 0) return;
        const count = (perPeerRate.get(e.pubkey) || 0) + 1;
        if (count > 6) return;
        perPeerRate.set(e.pubkey, count);
        if (!verifyEvent(e)) return;
        event = e;
        if (seen.size >= 128) seen.delete(seen.values().next().value);
        seen.add(e.id);
        payload = JSON.parse(nip44.decrypt(e.content, conversation(e.pubkey)));
        const expectedSecret = room.isPublic ? '' : room.secret;
        const expectedExpires = room.isPublic ? 0 : room.expires;
        if (payload.secret !== expectedSecret || payload.expires !== expectedExpires ||
            typeof payload.sdp !== 'string' || payload.sdp.length > 32768 ||
            (payload.proof !== null && !validProof(payload.proof, e.pubkey, room.expires))) return;
      } catch { return; }

      if (payload.type === 'hello') {
        if (locked || pendingGuests.has(event.pubkey) || pendingGuests.size >= 2 ||
            players + pendingGuests.size >= room.max || callbacks.hasPeer(event.pubkey)) return;
        const timer = setTimeout(() => {
          pendingGuests.delete(event.pubkey);
          callbacks.onTimeout(event.pubkey);
        }, 15000);
        pendingGuests.set(event.pubkey, timer);
        callbacks.onHello(event.pubkey, payload.proof?.pubkey);
      } else if (payload.type === 'answer' && pendingGuests.has(event.pubkey) && payload.sdp.startsWith('v=0')) {
        callbacks.onAnswer(event.pubkey, { type: 'answer', sdp: payload.sdp });
      }
    }

    async function open() {
      if (room.login) {
        try {
          proof = await window.nostr.signEvent({ ...binding(room.pub, room.expires), created_at: now() });
          if (!validProof(proof, room.pub, room.expires)) throw Error('Invalid proof');
        } catch { if (!closed) callbacks.onFail('signer'); return; }
      }
      if (closed) return;
      deadline = setTimeout(() => callbacks.onFail('relay'), 12000);
      for (const url of relays) {
        const ws = new WebSocket(url);
        sockets.push(ws);
        ws.onopen = () => {
          if (closed) return;
          clearTimeout(deadline);
          ws.send(JSON.stringify(['REQ', 'df44', { kinds: [kind], '#p': [room.pub], limit: 0 }]));
          if (room.isPublic) {
            publishLobby(true);
            if (!heartbeat) heartbeat = setInterval(() => publishLobby(true), 35000);
          }
        };
        ws.onmessage = e => receive(ws, e.data);
        ws.onclose = () => {
          if (!closed && sockets.every(sock => sock.readyState >= WebSocket.CLOSING)) callbacks.onFail('relay');
        };
      }
    }
    open().catch(() => { if (!closed) callbacks.onFail('relay'); });

    return {
      close, sendOffer, clearPending,
      setPlayers(n) { players = n; publishLobby(true); },
      setLocked(flag) { locked = !!flag; publishLobby(true); }
    };
  }

  function join(room, negotiate, fail) {
    const { nip44, finalizeEvent, verifyEvent } = DuelCrypto;
    let proof = null, stage = 'offer', closed = false, retry, deadline, budget = 32, budgetWindow = now();
    const sockets = [], seen = new Set();
    const expire = setTimeout(() => fail('expired'), Math.max(0, room.expires * 1000 - Date.now()));
    const conversation = pub => nip44.utils.getConversationKey(room.key, pub);

    function close() {
      if (closed) return;
      closed = true;
      clearInterval(retry);
      clearTimeout(expire);
      clearTimeout(deadline);
      for (const ws of sockets) ws.close();
      room.key.fill(0);
      room.secret = '';
    }

    function publish(type, sdp = '') {
      if (closed) return;
      try {
        const content = nip44.encrypt(JSON.stringify({
          type, sdp, proof, secret: room.isPublic ? '' : room.secret, expires: room.isPublic ? 0 : room.expires
        }), conversation(room.host));
        const event = finalizeEvent({
          kind, created_at: now(), content, tags: [['p', room.host], ['expiration', String(now() + 120)]]
        }, room.key);
        const frame = JSON.stringify(['EVENT', event]);
        for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.send(frame);
      } catch { fail('error'); }
    }

    function receive(ws, data) {
      if (closed || stage === 'done' || typeof data !== 'string' || data.length > 100000) return;
      let payload;
      try {
        const [op, sub, e] = JSON.parse(data);
        if ((op === 'CLOSED' && sub === 'df44') || (op === 'OK' && e === false)) { ws.close(); return; }
        if (now() - budgetWindow >= 10) { budgetWindow = now(); budget = 32; }
        if (op !== 'EVENT' || sub !== 'df44' || e.kind !== kind || e.pubkey !== room.host ||
            e.tags[0]?.[0] !== 'p' || e.tags[0]?.[1] !== room.pub ||
            !Number.isInteger(e.created_at) || Math.abs(now() - e.created_at) > 90 ||
            seen.has(e.id) || !hex.test(e.id) || --budget < 0 || !verifyEvent(e)) return;
        if (seen.size >= 64) seen.delete(seen.values().next().value);
        seen.add(e.id);
        payload = JSON.parse(nip44.decrypt(e.content, conversation(e.pubkey)));
        const expectedSecret = room.isPublic ? '' : room.secret;
        const expectedExpires = room.isPublic ? 0 : room.expires;
        if (payload.secret !== expectedSecret || payload.expires !== expectedExpires ||
            payload.type !== 'offer' || typeof payload.sdp !== 'string' || !payload.sdp.startsWith('v=0') ||
            (payload.proof !== null && !validProof(payload.proof, e.pubkey, room.expires))) return;
      } catch { return; }
      stage = 'done';
      clearInterval(retry);
      negotiate({ type: 'offer', sdp: payload.sdp }, payload.proof?.pubkey);
    }

    async function open() {
      if (room.login) {
        try {
          proof = await window.nostr.signEvent({ ...binding(room.pub, room.expires), created_at: now() });
          if (!validProof(proof, room.pub, room.expires)) throw Error('Invalid proof');
        } catch { if (!closed) fail('signer'); return; }
      }
      if (closed) return;
      deadline = setTimeout(() => fail('relay'), 12000);
      for (const url of relays) {
        const ws = new WebSocket(url);
        sockets.push(ws);
        ws.onopen = () => {
          if (closed) return;
          clearTimeout(deadline);
          ws.send(JSON.stringify(['REQ', 'df44', { kinds: [kind], '#p': [room.pub], limit: 0 }]));
          if (!retry) {
            publish('hello');
            retry = setInterval(() => publish('hello'), 6000);
          }
        };
        ws.onmessage = e => receive(ws, e.data);
        ws.onclose = () => {
          if (!closed && stage !== 'done' && sockets.every(sock => sock.readyState >= WebSocket.CLOSING)) fail('relay');
        };
      }
    }
    open().catch(() => { if (!closed) fail('relay'); });
    return { close, publish };
  }

  if (supported && panel) {
    for (const [id, url] of presets) preset.add(new Option(new URL(url).host, id));
    preset.onchange = () => { choosePreset(preset.value); relayChanged(); };
    modeEl.add(new Option(L().modeArena, 'arena'));
    window.addEventListener('hashchange', readInvite);
    // Remember only the policy so opening an invitation does not silently opt out.
    const policyKey = 'dogfight44_arena_connection';
    try {
      const saved = localStorage.getItem(policyKey);
      if (['relay', 'nostr'].includes(saved)) connection.value = saved;
    } catch { /* Storage may be disabled. */ }
    if (!window.RTCPeerConnection) {
      connection.value = 'nostr';
      for (const opt of connection.options) opt.disabled = opt.value !== 'nostr';
    }
    connection.onchange = () => {
      if (pending && !!pending.data !== dataMode() && (hosting || pending.isPublic)) reset();
      if (hosting && dataMode() && !endpoint.value) choosePreset('oa');
      syncConnection();
      if (!panel.hidden) updatePanel();
      if (pending && !hosting) show(!!pending.data !== dataMode() ? 'dataRequired' : relayMismatch() ? 'dataMismatch' : 'guestReady');
      try { localStorage.setItem(policyKey, connection.value); } catch { /* Tab only. */ }
    };
    syncConnection();
    dataButton.onclick = testData;
    endpoint.addEventListener('input', relayChanged);
    window.addEventListener('pagehide', cancelDataTest);
    testButton.onclick = () => testConnection();
    ipButton.onclick = () => testConnection(true);
    document.getElementById('arena-turn').addEventListener('input', cancelProbe);
    window.addEventListener('pagehide', () => { cancelProbe(); turnPassword.value = ''; reset(); stopBrowse(); });
    document.getElementById('arena-host').onclick = () => chooseRole(true);
    document.getElementById('arena-join').onclick = () => chooseRole(false);
    document.getElementById('arena-back').onclick = () => {
      reset();
      cancelDataTest();
      updatePanel();
      document.getElementById('arena-join').focus();
    };
    document.getElementById('arena-settings').oninput = () => { reset(); updatePanel(); };
    document.getElementById('arena-create').onclick = () => { createHostRoom(); updatePanel(); };
    document.getElementById('arena-refresh').onclick = () => startBrowse();
    if (link) link.onclick = () => link.select();
    if (copy) copy.onclick = async () => {
      link.select();
      try { await navigator.clipboard.writeText(link.value); show('copied'); }
      catch { show('manual'); }
    };
    readInvite();
  }

  return {
    take, host, join, browse, createHostRoom, selectPublicRoom,
    sync(enabled) {
      if (!panel) return;
      panel.hidden = !enabled;
      if (enabled) {
        show(message);
        updatePanel();
      } else {
        document.getElementById('arena-unavailable').hidden = true;
        document.getElementById('mission-brief').hidden = false;
        launch.textContent = L().btnLaunch;
        cancelDataTest();
        cancelProbe();
        stopBrowse();
        reset();
        hosting = false;
        launch.disabled = false;
      }
    }
  };
})();

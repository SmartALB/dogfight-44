'use strict';

// Nostr Hangar Radio / "Ready Room" public lobby chat (#35).
// Uses public kind: 42 messages tagged #t=dogfight44-lounge with NIP-40 expiration.
// Read-only for guests; signed-in Nostr pilots post with verified callsigns.
const ReadyRoomCore = (() => {
  const KIND = 42;
  const TAG = 'dogfight44-lounge';
  const WINDOW_SEC = 1800; // 30 minutes
  const MAX_MESSAGES = 30;
  const MAX_PER_PUB = 6;
  const MAX_LENGTH = 160;
  const SEND_COOLDOWN_MS = 3000;
  const RECV_RATE_MS = 1500;
  const DUPLICATE_WINDOW_MS = 10000;
  const HEX64 = /^[a-f0-9]{64}$/;
  const PRIVATE_INVITE_RE = /#arena=(?:df2|dn1)\.[a-f0-9]{64}\.[a-f0-9]{32}/i;

  function sanitizeText(raw) {
    if (typeof RadioCore !== 'undefined' && RadioCore?.sanitizeText) {
      return RadioCore.sanitizeText(raw);
    }
    if (typeof raw !== 'string') return '';
    const cleaned = raw
      .replace(/[\u0000-\u001F\u007F-\u009F\p{Cc}\p{Cf}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return Array.from(cleaned).slice(0, MAX_LENGTH).join('');
  }

  function sanitizeName(raw) {
    if (typeof raw !== 'string') return '';
    return Array.from(raw.normalize('NFKC')
      .replace(/[^\p{L}\p{N} ._@-]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(?:redclu_\s*)+/i, ''))
      .slice(0, 20)
      .join('');
  }

  function containsPrivateInvite(text) {
    return typeof text === 'string' && PRIVATE_INVITE_RE.test(text);
  }

  function buildTemplate({ text, name = '', arenaPub = '', nowSec = Math.floor(Date.now() / 1000) }) {
    const cleanText = sanitizeText(text);
    const cleanName = sanitizeName(name);
    const tags = [
      ['t', TAG],
      ['expiration', String(nowSec + WINDOW_SEC)]
    ];
    if (cleanName) tags.push(['name', cleanName]);
    if (HEX64.test(arenaPub)) tags.push(['arena', arenaPub]);
    return { kind: KIND, content: cleanText, tags };
  }

  function parseEvent(e, verifyEventFn, nowSec = Math.floor(Date.now() / 1000)) {
    if (!e || typeof e !== 'object' || e.kind !== KIND || !HEX64.test(e.pubkey) || !HEX64.test(e.id) ||
        !Number.isInteger(e.created_at) || e.created_at < nowSec - WINDOW_SEC || e.created_at > nowSec + 60 ||
        typeof e.content !== 'string' || e.content.length > 512 ||
        !Array.isArray(e.tags) || e.tags.length > 16 ||
        !e.tags.every(t => Array.isArray(t) && t.length >= 2 && t.length <= 4 &&
          t.every(s => typeof s === 'string' && s.length <= 128))) return null;

    if (!e.tags.some(t => t[0] === 't' && t[1] === TAG)) return null;

    const expTags = e.tags.filter(t => t[0] === 'expiration');
    if (expTags.length > 1) return null;
    let expiresAt = e.created_at + WINDOW_SEC;
    if (expTags.length === 1) {
      if (!/^\d{10}$/.test(expTags[0][1])) return null;
      const exp = Number(expTags[0][1]);
      if (exp <= nowSec) return null;
      expiresAt = Math.min(expiresAt, exp);
    }

    const text = sanitizeText(e.content);
    if (!text || containsPrivateInvite(text)) return null;

    if (typeof verifyEventFn === 'function' && !verifyEventFn(e)) return null;

    const nameTag = e.tags.find(t => t[0] === 'name');
    const name = nameTag ? sanitizeName(nameTag[1]) : '';
    const arenaTag = e.tags.find(t => t[0] === 'arena');
    const arena = arenaTag && HEX64.test(arenaTag[1]) ? arenaTag[1] : '';

    return {
      id: e.id,
      pubkey: e.pubkey,
      created_at: e.created_at,
      expiresAt,
      name,
      arena,
      text
    };
  }

  function createStore(nowMsFn = () => Date.now()) {
    let accountPub = '';
    let draft = '';
    let lastSentAt = 0;
    let lastSentSig = '';
    let lastSentSigAt = 0;
    const seenIds = new Set();
    const muted = new Map();
    const recvRate = new Map();
    const messages = [];

    function nowSec() {
      return Math.floor(nowMsFn() / 1000);
    }

    function syncAccount(nextPub) {
      const normalized = HEX64.test(nextPub || '') ? nextPub : '';
      if (normalized !== accountPub) {
        accountPub = normalized;
        draft = '';
        lastSentAt = 0;
        lastSentSig = '';
        lastSentSigAt = 0;
        return true;
      }
      return false;
    }

    function setDraft(text) {
      draft = accountPub && typeof text === 'string' ? text : '';
    }

    function prune() {
      const current = nowSec();
      let changed = false;
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].created_at < current - WINDOW_SEC || messages[i].expiresAt <= current) {
          messages.splice(i, 1);
          changed = true;
        }
      }
      if (messages.length > MAX_MESSAGES) {
        messages.splice(0, messages.length - MAX_MESSAGES);
        changed = true;
      }
      return changed;
    }

    function ingest(msg, live = true) {
      if (!msg || !HEX64.test(msg.id) || !HEX64.test(msg.pubkey)) return false;
      const current = nowSec();
      if (msg.created_at < current - WINDOW_SEC || msg.expiresAt <= current) return false;
      if (seenIds.has(msg.id)) return false;
      if (muted.has(msg.pubkey)) return false;

      if (live && msg.pubkey !== accountPub) {
        const now = nowMsFn();
        const prev = recvRate.get(msg.pubkey) || 0;
        if (now - prev < RECV_RATE_MS) return false;
        recvRate.set(msg.pubkey, now);
      }

      // Limit how many slots a single pubkey can occupy in the 30-min window.
      const fromPub = messages.filter(m => m.pubkey === msg.pubkey);
      if (fromPub.length >= MAX_PER_PUB) {
        const oldest = fromPub[0];
        if (msg.created_at <= oldest.created_at) return false;
        const idx = messages.indexOf(oldest);
        if (idx >= 0) messages.splice(idx, 1);
      }

      if (seenIds.size >= 256) seenIds.delete(seenIds.values().next().value);
      seenIds.add(msg.id);

      messages.push(msg);
      messages.sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id));
      prune();
      return true;
    }

    function prepareSend(rawText, arenaPub = '') {
      if (!accountPub) return { ok: false, error: 'signInRequired' };
      const text = sanitizeText(rawText);
      if (!text) return { ok: false, error: 'empty' };
      if (containsPrivateInvite(text)) return { ok: false, error: 'privateLink' };

      const now = nowMsFn();
      if (now - lastSentAt < SEND_COOLDOWN_MS) return { ok: false, error: 'rateLimit' };

      const safeArena = HEX64.test(arenaPub) ? arenaPub : '';
      const sig = `${safeArena}:${text.toLowerCase()}`;
      if (sig === lastSentSig && now - lastSentSigAt < DUPLICATE_WINDOW_MS) {
        return { ok: false, error: 'duplicate' };
      }

      return { ok: true, text, arenaPub: safeArena };
    }

    function commitSend(text, arenaPub = '') {
      const now = nowMsFn();
      lastSentAt = now;
      lastSentSig = `${HEX64.test(arenaPub) ? arenaPub : ''}:${text.toLowerCase()}`;
      lastSentSigAt = now;
      draft = '';
    }

    function mute(pubkey, label = '') {
      if (!HEX64.test(pubkey) || pubkey === accountPub) return false;
      muted.set(pubkey, label || pubkey.slice(0, 12));
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].pubkey === pubkey) messages.splice(i, 1);
      }
      return true;
    }

    function unmute(pubkey) {
      return muted.delete(pubkey);
    }

    function visibleMessages() {
      prune();
      return messages.filter(m => !muted.has(m.pubkey));
    }

    return {
      syncAccount,
      setDraft,
      prune,
      ingest,
      prepareSend,
      commitSend,
      mute,
      unmute,
      isMuted: pub => muted.has(pub),
      get mutedPilots() { return [...muted]; },
      visibleMessages,
      get accountPub() { return accountPub; },
      get draft() { return draft; }
    };
  }

  return {
    KIND,
    TAG,
    WINDOW_SEC,
    MAX_MESSAGES,
    MAX_PER_PUB,
    MAX_LENGTH,
    SEND_COOLDOWN_MS,
    RECV_RATE_MS,
    DUPLICATE_WINDOW_MS,
    sanitizeText,
    sanitizeName,
    containsPrivateInvite,
    buildTemplate,
    parseEvent,
    createStore
  };
})();

if (typeof module !== 'undefined') module.exports = ReadyRoomCore;

// Browser Hangar UI controller (no-op when loaded in pure Node tests).
const readyRoom = (typeof document === 'undefined') ? null : (() => {
  const relays = ['wss://nos.lol', 'wss://relay.primal.net'];
  const supported = window.isSecureContext && /^https?:$/.test(location.protocol) &&
    window.WebSocket && window.DuelCrypto;

  const detailsEl = () => document.getElementById('ready-room');
  const statusEl = () => document.getElementById('ready-room-status');
  const destEl = () => document.getElementById('ready-room-dest');
  const publicHintEl = () => document.getElementById('ready-room-public-hint');
  const listEl = () => document.getElementById('ready-room-list');
  const mutedEl = () => document.getElementById('ready-room-muted');
  const guestBoxEl = () => document.getElementById('ready-room-guest');
  const guestMsgEl = () => document.getElementById('ready-room-guest-msg');
  const guestLoginBtn = () => document.getElementById('ready-room-login');
  const composerEl = () => document.getElementById('ready-room-composer');
  const arenaSelectEl = () => document.getElementById('ready-room-arena');
  const inputEl = () => document.getElementById('ready-room-input');
  const sendBtnEl = () => document.getElementById('ready-room-send');
  const noteEl = () => document.getElementById('ready-room-note');

  const store = ReadyRoomCore.createStore();
  let arenaVisible = false;
  let sockets = [];
  let eoseCount = 0;
  let pruneTimer = null;
  let noteTimer = null;
  let sending = false;
  let lobbyRooms = [];

  function tr() {
    return (typeof L === 'function' && L().readyRoom) || {
      title: 'Ready Room · Hangar Radio',
      dest: 'Global · Everyone',
      publicHint: 'Public on Nostr relays (last 30 min) — never post private invite links.',
      connecting: 'Connecting…',
      live: 'Live',
      offline: 'Offline',
      empty: 'No recent messages in the last 30 minutes.',
      guestNotice: 'Sign in with Nostr to post in the Ready Room.',
      signIn: 'Sign in with Nostr',
      placeholder: 'Coordinate a match (max 160 chars)…',
      send: 'Send',
      sending: 'Signing…',
      noArenaLink: 'No arena link',
      shareArena: 'Link arena: {name}',
      joinArena: 'Join {name} ({players}/{max})',
      mute: 'Mute',
      unmute: 'Unmute',
      mutedDone: 'Pilot muted locally.',
      rateLimit: 'Wait a moment before sending again.',
      duplicate: 'Duplicate message suppressed.',
      privateLink: 'Private invite links cannot be posted in the public Ready Room.',
      signDenied: 'Signing cancelled. Draft kept.',
      sendFailed: 'Could not publish to relays. Draft kept.'
    };
  }

  function shortNpub(pub) {
    if (typeof pilotID !== 'undefined' && pilotID?.shortNpub) return pilotID.shortNpub(pub);
    return pub.slice(0, 10) + '…' + pub.slice(-4);
  }

  function displayCallsign(pubkey, fallbackName) {
    const base = fallbackName || shortNpub(pubkey);
    if (typeof squadrons !== 'undefined' && squadrons?.label) {
      return squadrons.label(pubkey, base);
    }
    return base;
  }

  function formatTime(unixSec) {
    const d = new Date(unixSec * 1000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function showNote(text, persist = false) {
    const el = noteEl();
    if (!el) return;
    clearTimeout(noteTimer);
    el.textContent = text || '';
    if (text && !persist) {
      noteTimer = setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 4500);
    }
  }

  function updateStatus() {
    const el = statusEl();
    if (!el) return;
    const t = tr();
    if (!sockets.length) {
      el.textContent = '';
      el.className = 'rr-status';
      return;
    }
    const open = sockets.some(ws => ws.readyState === WebSocket.OPEN);
    const connecting = sockets.some(ws => ws.readyState === WebSocket.CONNECTING);
    el.textContent = open ? t.live : connecting ? t.connecting : t.offline;
    el.className = 'rr-status ' + (open ? 'rr-live' : connecting ? 'rr-wait' : 'rr-off');
  }

  function syncArenaSelect() {
    const sel = arenaSelectEl();
    if (!sel) return;
    const t = tr();
    const prev = sel.value;
    sel.replaceChildren();
    sel.hidden = !lobbyRooms.length;
    if (!lobbyRooms.length) return;
    sel.add(new Option(t.noArenaLink, ''));
    for (const r of lobbyRooms) {
      sel.add(new Option(t.shareArena.replace('{name}', `${r.name} (${r.players}/${r.max})`), r.pub));
    }
    if (lobbyRooms.some(r => r.pub === prev)) sel.value = prev;
  }

  function renderMuted() {
    const el = mutedEl();
    if (!el) return;
    const list = store.mutedPilots;
    el.hidden = !list.length;
    el.replaceChildren();
    if (!list.length) return;
    const t = tr();
    for (const [pub, label] of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rr-unmute-btn';
      btn.textContent = `${t.unmute}: ${label}`;
      btn.onclick = () => {
        store.unmute(pub);
        renderMessages();
        renderMuted();
      };
      el.appendChild(btn);
    }
  }

  function renderMessages() {
    const el = listEl();
    if (!el) return;
    const t = tr();
    const msgs = store.visibleMessages();
    el.replaceChildren();
    if (!msgs.length) {
      const empty = document.createElement('div');
      empty.className = 'rr-empty';
      empty.textContent = t.empty;
      el.appendChild(empty);
      return;
    }
    const myPub = store.accountPub;
    for (const m of msgs) {
      const row = document.createElement('div');
      row.className = 'rr-msg' + (m.pubkey === myPub ? ' rr-self' : '');

      const head = document.createElement('div');
      head.className = 'rr-msg-head';

      const who = document.createElement('span');
      who.className = 'rr-author';
      const label = displayCallsign(m.pubkey, m.name);
      who.textContent = `✓ ${label}`;
      who.title = shortNpub(m.pubkey);

      const meta = document.createElement('span');
      meta.className = 'rr-meta';

      const time = document.createElement('span');
      time.className = 'rr-time';
      time.textContent = formatTime(m.created_at);
      meta.appendChild(time);

      if (m.pubkey !== myPub) {
        const muteBtn = document.createElement('button');
        muteBtn.type = 'button';
        muteBtn.className = 'rr-act-btn';
        muteBtn.textContent = t.mute;
        muteBtn.onclick = () => {
          store.mute(m.pubkey, label);
          renderMessages();
          renderMuted();
          showNote(t.mutedDone);
        };
        meta.appendChild(muteBtn);
      }

      head.append(who, meta);
      row.appendChild(head);

      const body = document.createElement('div');
      body.className = 'rr-text';
      body.textContent = m.text;
      row.appendChild(body);

      if (m.arena) {
        const liveArena = lobbyRooms.find(r => r.pub === m.arena);
        if (liveArena) {
          const joinBtn = document.createElement('button');
          joinBtn.type = 'button';
          joinBtn.className = 'rr-join-arena';
          joinBtn.textContent = `↗ ${t.joinArena
            .replace('{name}', liveArena.name)
            .replace('{players}', String(liveArena.players))
            .replace('{max}', String(liveArena.max))}`;
          joinBtn.onclick = () => {
            if (typeof nostrArena !== 'undefined') nostrArena.joinPublicRoom(liveArena.pub);
          };
          row.appendChild(joinBtn);
        }
      }

      el.appendChild(row);
    }
    el.scrollTop = el.scrollHeight;
  }

  function syncComposer() {
    const pub = (typeof pilotID !== 'undefined' && pilotID?.pub) || '';
    const changed = store.syncAccount(pub);
    const input = inputEl();
    if (changed && input) input.value = store.draft;

    const guestBox = guestBoxEl();
    const composer = composerEl();
    const sendBtn = sendBtnEl();
    const t = tr();

    if (destEl()) destEl().textContent = t.dest;
    if (publicHintEl()) publicHintEl().textContent = t.publicHint;
    if (guestMsgEl()) guestMsgEl().textContent = t.guestNotice;
    if (guestLoginBtn()) guestLoginBtn().textContent = t.signIn;
    if (input) input.placeholder = t.placeholder;
    if (sendBtn) {
      sendBtn.textContent = sending ? t.sending : t.send;
      sendBtn.disabled = sending || !pub;
    }
    if (guestBox) guestBox.hidden = !!pub;
    if (composer) composer.hidden = !pub;
    syncArenaSelect();
  }

  function disconnect() {
    clearInterval(pruneTimer);
    pruneTimer = null;
    for (const ws of sockets) {
      try { ws.close(); } catch { /* ignore */ }
    }
    sockets = [];
    eoseCount = 0;
    updateStatus();
  }

  function connect() {
    if (!supported || sockets.length || !arenaVisible || !detailsEl()?.open) return;
    const { verifyEvent } = DuelCrypto;
    let budget = 80;
    let budgetWindow = Math.floor(Date.now() / 1000);
    eoseCount = 0;

    for (const url of relays) {
      let ws;
      try { ws = new WebSocket(url); } catch { continue; }
      sockets.push(ws);
      ws.onopen = () => {
        if (!sockets.includes(ws)) return ws.close();
        updateStatus();
        const since = Math.floor(Date.now() / 1000) - ReadyRoomCore.WINDOW_SEC;
        ws.send(JSON.stringify(['REQ', 'df44-lounge', {
          kinds: [ReadyRoomCore.KIND],
          '#t': [ReadyRoomCore.TAG],
          since,
          limit: ReadyRoomCore.MAX_MESSAGES
        }]));
      };
      ws.onmessage = ev => {
        if (!sockets.includes(ws) || typeof ev.data !== 'string' || ev.data.length > 8192) return;
        try {
          const frame = JSON.parse(ev.data);
          const [op, sub, e] = frame;
          if (op === 'CLOSED' && sub === 'df44-lounge') { ws.close(); return; }
          if (op === 'EOSE' && sub === 'df44-lounge') { eoseCount++; return; }
          if (op !== 'EVENT' || sub !== 'df44-lounge') return;
          const nowSec = Math.floor(Date.now() / 1000);
          if (nowSec - budgetWindow >= 5) { budgetWindow = nowSec; budget = 80; }
          if (--budget < 0) return;
          const parsed = ReadyRoomCore.parseEvent(e, verifyEvent, nowSec);
          if (!parsed) return;
          const live = eoseCount > 0;
          if (store.ingest(parsed, live)) renderMessages();
        } catch { /* ignore malformed frames */ }
      };
      ws.onclose = ws.onerror = () => updateStatus();
    }

    updateStatus();
    pruneTimer = setInterval(() => {
      if (store.prune()) renderMessages();
    }, 15000);
  }

  async function send() {
    if (sending) return;
    const input = inputEl();
    if (!input) return;
    const t = tr();
    const arenaPub = arenaSelectEl()?.value || '';
    const check = store.prepareSend(input.value, arenaPub);
    if (!check.ok) {
      if (check.error !== 'empty') showNote(t[check.error] || '');
      return;
    }
    const openSockets = sockets.filter(ws => ws.readyState === WebSocket.OPEN);
    if (!openSockets.length) {
      showNote(t.sendFailed);
      return;
    }

    sending = true;
    syncComposer();
    try {
      const template = ReadyRoomCore.buildTemplate({
        text: check.text,
        name: (typeof pilotID !== 'undefined' && pilotID?.rawName) || '',
        arenaPub: check.arenaPub
      });
      const signed = await pilotID.signLounge(template);
      if (!signed) {
        showNote(t.signDenied);
        return;
      }
      const liveSockets = sockets.filter(ws => ws.readyState === WebSocket.OPEN);
      if (!liveSockets.length) {
        showNote(t.sendFailed);
        return;
      }
      const frame = JSON.stringify(['EVENT', signed]);
      let published = 0;
      for (const ws of liveSockets) {
        try { ws.send(frame); published++; } catch { /* ignore */ }
      }
      if (!published) {
        showNote(t.sendFailed);
        return;
      }
      store.commitSend(check.text, check.arenaPub);
      input.value = '';
      const sel = arenaSelectEl();
      if (sel) sel.value = '';
      const parsed = ReadyRoomCore.parseEvent(signed, DuelCrypto.verifyEvent);
      if (parsed && store.ingest(parsed, false)) renderMessages();
      showNote('');
    } finally {
      sending = false;
      syncComposer();
    }
  }

  function applyLanguage() {
    const sum = document.getElementById('ready-room-title');
    if (sum) sum.textContent = tr().title;
    syncComposer();
    updateStatus();
    renderMessages();
    renderMuted();
  }

  function sync(visible) {
    arenaVisible = !!visible;
    const details = detailsEl();
    if (!details) return;
    if (!supported) {
      details.hidden = true;
      disconnect();
      return;
    }
    details.hidden = false;
    if (!arenaVisible) {
      disconnect();
      return;
    }
    if (typeof nostrArena !== 'undefined' && nostrArena?.getLobbyRooms) {
      lobbyRooms = nostrArena.getLobbyRooms();
    }
    applyLanguage();
    if (details.open) connect();
  }

  // Wire UI listeners once DOM is ready.
  const details = detailsEl();
  if (details) {
    details.addEventListener('toggle', () => {
      if (details.open && arenaVisible) {
        applyLanguage();
        connect();
      } else {
        disconnect();
      }
    });
  }
  const input = inputEl();
  if (input) {
    input.addEventListener('input', () => store.setDraft(input.value));
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        send();
      }
    });
  }
  const sendBtn = sendBtnEl();
  if (sendBtn) sendBtn.addEventListener('click', send);
  const loginBtn = guestLoginBtn();
  if (loginBtn) loginBtn.addEventListener('click', () => {
    if (typeof pilotID !== 'undefined' && pilotID?.openDialog) pilotID.openDialog();
  });

  window.addEventListener('pilot-change', () => {
    syncComposer();
    if (arenaVisible && detailsEl()?.open) renderMessages();
  });
  window.addEventListener('arena-lobby-update', ev => {
    lobbyRooms = Array.isArray(ev.detail) ? ev.detail : [];
    syncArenaSelect();
    if (arenaVisible && detailsEl()?.open) renderMessages();
  });
  window.addEventListener('pagehide', disconnect);

  return { sync, applyLanguage, disconnect, store };
})();

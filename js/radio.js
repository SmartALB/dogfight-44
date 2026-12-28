'use strict';

// Shared radio core for Arena multiplayer (#15) and future Hangar Ready Room (#35).
// Enforces destination rules, per-destination draft isolation, rate limiting,
// duplicate suppression, muting, and end-to-end NIP-44 envelope helpers.
const RadioCore = (() => {
  const MAX_LENGTH = 160;
  const RATE_LIMIT_MS = 1000;
  const RECV_RATE_LIMIT_MS = 850;
  const DUPLICATE_WINDOW_MS = 5000;
  const HUD_MAX_LINES = 5;
  const HUD_FADE_MS = 8500;
  const HISTORY_MAX = 24;
  const PRESET_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

  function sanitizeText(raw) {
    if (typeof raw !== 'string') return '';
    const cleaned = raw
      .replace(/[\u0000-\u001F\u007F-\u009F\p{Cc}\p{Cf}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return Array.from(cleaned).slice(0, MAX_LENGTH).join('');
  }

  function validPreset(preset) {
    return Number.isInteger(preset) && preset >= 0 && preset <= 9;
  }

  function availableScopes(ctx) {
    if (!ctx?.arenaId) return [];
    const scopes = ['arena'];
    if (ctx.mode === 'team' && (ctx.team === 'allied' || ctx.team === 'axis')) {
      scopes.push('team');
    }
    return scopes;
  }

  function availableAudiences(ctx) {
    if (!ctx?.arenaId) return [];
    const audiences = ['everyone'];
    if (ctx.accountPub) {
      audiences.push('nostr');
      if (ctx.squadPub) audiences.push('squadron');
    }
    return audiences;
  }

  function isDestinationValid(ctx, scope, audience) {
    return availableScopes(ctx).includes(scope) && availableAudiences(ctx).includes(audience);
  }

  function draftKey(ctx, scope, audience) {
    return [
      ctx?.arenaId || '',
      scope,
      scope === 'team' ? (ctx?.team || '') : '',
      audience,
      audience === 'squadron' ? (ctx?.squadPub || '') : ''
    ].join(':');
  }

  function isAuthorizedRecipient(ctx, msg) {
    if (!ctx?.arenaId || !msg) return false;
    if (msg.arena && msg.arena !== ctx.arenaId) return false;
    if (msg.scope === 'team') {
      if (ctx.mode !== 'team' || !ctx.team || msg.team !== ctx.team) return false;
    } else if (msg.scope !== 'arena') {
      return false;
    }
    if (msg.audience === 'everyone') return true;
    if (msg.audience === 'nostr') return !!ctx.accountPub;
    if (msg.audience === 'squadron') {
      return !!ctx.accountPub && !!ctx.squadPub && msg.squad === ctx.squadPub;
    }
    return false;
  }

  function matchesFilter(msg, filter) {
    if (!filter) return true;
    if (filter.scope === 'team' && msg.scope !== 'team') return false;
    if (filter.audience === 'nostr' && msg.audience === 'everyone') return false;
    if (filter.audience === 'squadron' && msg.audience !== 'squadron') return false;
    return true;
  }

  function eligiblePeers(ctx, peers, scope, audience, getSquadPub) {
    if (!isDestinationValid(ctx, scope, audience)) return [];
    const out = [];
    for (const peer of peers) {
      if (!peer || !peer.active) continue;
      if (scope === 'team' && peer.team !== ctx.team) continue;
      if (audience === 'nostr') {
        if (!peer.verified || !peer.pub || !peer.accountPub) continue;
      } else if (audience === 'squadron') {
        if (!peer.verified || !peer.pub || !peer.accountPub) continue;
        const peerSquad = typeof getSquadPub === 'function' ? getSquadPub(peer.accountPub) : '';
        if (!peerSquad || peerSquad !== ctx.squadPub) continue;
      }
      out.push(peer);
    }
    return out;
  }

  function encryptProtected(nip44, secretKey, recipientPub, payload) {
    const conv = nip44.utils.getConversationKey(secretKey, recipientPub);
    return nip44.encrypt(JSON.stringify(payload), conv);
  }

  function decryptProtected(nip44, secretKey, senderPub, cipher) {
    if (typeof cipher !== 'string' || cipher.length < 132 || cipher.length > 1536) return null;
    try {
      const conv = nip44.utils.getConversationKey(secretKey, senderPub);
      const data = JSON.parse(nip44.decrypt(cipher, conv));
      if (!data || typeof data !== 'object' || data.v !== 1) return null;
      return data;
    } catch {
      return null;
    }
  }

  function createController(nowFn = () => Date.now()) {
    let ctx = null;
    let scope = 'arena';
    let audience = 'everyone';
    let currentDraft = '';
    let lastSentAt = 0;
    let lastSentSig = '';
    let lastSentSigAt = 0;
    const drafts = new Map();
    const muted = new Map();
    const recvRate = new Map();
    const seenIds = new Set();
    const messages = [];

    function resetDraftAndDest(reason = '') {
      scope = 'arena';
      audience = 'everyone';
      currentDraft = '';
      return reason;
    }

    function syncContext(nextCtx) {
      const prev = ctx;
      ctx = nextCtx ? { ...nextCtx } : null;
      let changed = false;

      if (!ctx?.arenaId || prev?.arenaId !== ctx.arenaId) {
        for (const key of muted.keys()) if (key.startsWith('peer:')) muted.delete(key);
        lastSentAt = 0;
        drafts.clear();
        recvRate.clear();
        seenIds.clear();
        messages.length = 0;
        lastSentSig = '';
        lastSentSigAt = 0;
        resetDraftAndDest();
        return { reset: true, reason: 'arena' };
      }

      // Team changed or switched to FFA: drop team drafts and never carry them to Arena.
      if (prev.mode !== ctx.mode || prev.team !== ctx.team) {
        for (const k of [...drafts.keys()]) {
          if (k.includes(':team:')) drafts.delete(k);
        }
        if (scope === 'team') {
          resetDraftAndDest();
          changed = true;
        }
      }

      // Sign-out or account switch: drop protected drafts, never fall back with text.
      if (prev.accountPub !== ctx.accountPub) {
        for (const k of [...drafts.keys()]) {
          if (k.includes(':nostr:') || k.includes(':squadron:')) drafts.delete(k);
        }
        if (audience !== 'everyone') {
          resetDraftAndDest();
          changed = true;
        }
      }

      // Squadron changed or revoked: drop squadron drafts, never fall back with text.
      if (prev.squadPub !== ctx.squadPub) {
        for (const k of [...drafts.keys()]) {
          if (k.includes(':squadron:')) drafts.delete(k);
        }
        if (audience === 'squadron') {
          resetDraftAndDest();
          changed = true;
        }
      }

      // Purge any stored messages that are no longer authorized under new context.
      for (let i = messages.length - 1; i >= 0; i--) {
        if (!isAuthorizedRecipient(ctx, messages[i])) messages.splice(i, 1);
      }

      if (!isDestinationValid(ctx, scope, audience)) {
        resetDraftAndDest();
        changed = true;
      }

      return { reset: changed, reason: changed ? 'scope' : '' };
    }

    function setDraft(text) {
      currentDraft = typeof text === 'string' ? text : '';
      if (ctx?.arenaId && isDestinationValid(ctx, scope, audience)) {
        drafts.set(draftKey(ctx, scope, audience), currentDraft);
      }
    }

    function setDestination(nextScope, nextAudience) {
      if (!ctx?.arenaId) return false;
      const targetScope = availableScopes(ctx).includes(nextScope) ? nextScope : 'arena';
      const targetAudience = availableAudiences(ctx).includes(nextAudience) ? nextAudience : 'everyone';
      if (targetScope === scope && targetAudience === audience) return true;
      // Save current draft under previous destination key before switching.
      if (isDestinationValid(ctx, scope, audience)) {
        drafts.set(draftKey(ctx, scope, audience), currentDraft);
      }
      scope = targetScope;
      audience = targetAudience;
      // Load isolated draft for the new destination (never carry over text).
      currentDraft = drafts.get(draftKey(ctx, scope, audience)) || '';
      return true;
    }

    function prepareSend(rawText, preset = null, dispatch = null) {
      if (!ctx?.arenaId) return { ok: false, error: 'offline' };
      if (!isDestinationValid(ctx, scope, audience)) return { ok: false, error: 'unauthorized' };
      const isPreset = validPreset(preset);
      const text = isPreset ? '' : sanitizeText(rawText);
      if (!isPreset && !text) return { ok: false, error: 'empty' };

      const now = nowFn();
      if (now - lastSentAt < RATE_LIMIT_MS) return { ok: false, error: 'rateLimit' };

      const sig = `${scope}:${audience}:${ctx.team || ''}:${ctx.squadPub || ''}:${isPreset ? '#' + preset : text.toLowerCase()}`;
      if (sig === lastSentSig && now - lastSentSigAt < DUPLICATE_WINDOW_MS) {
        return { ok: false, error: 'duplicate' };
      }

      const envelope = {
        scope, audience,
        team: scope === 'team' ? ctx.team : 'ffa',
        squad: audience === 'squadron' ? ctx.squadPub : '',
        text, preset: isPreset ? preset : null,
        id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      };
      // Only commit draft removal and duplicate suppression after local handoff.
      let result;
      if (dispatch) {
        try { result = dispatch(envelope); }
        catch { return { ok: false, error: 'offline' }; }
        if (!result?.ok) return { ok: false, error: result?.error || 'offline' };
        if (result.recipients === 0) return { ok: false, error: 'noRecipients' };
      }
      lastSentAt = now;
      lastSentSig = sig;
      lastSentSigAt = now;
      if (!isPreset) {
        currentDraft = '';
        drafts.delete(draftKey(ctx, scope, audience));
      }

      return { ok: true, envelope, partial: !!result?.partial };
    }

    function receive(msg) {
      if (!ctx?.arenaId || !msg) return null;
      if (!isAuthorizedRecipient(ctx, msg)) return null;
      if (msg.senderKey && muted.has(msg.senderKey)) return null;

      const isPreset = validPreset(msg.preset);
      const text = isPreset ? '' : sanitizeText(msg.text);
      if (!isPreset && !text) return null;

      if (msg.id) {
        const dedup = `${msg.senderKey || msg.senderId}:${msg.id}`;
        if (seenIds.has(dedup)) return null;
        seenIds.add(dedup);
        if (seenIds.size > 256) seenIds.delete(seenIds.values().next().value);
      }

      if (!msg.self && msg.senderKey) {
        const now = nowFn();
        const prev = recvRate.get(msg.senderKey) || 0;
        if (now - prev < RECV_RATE_LIMIT_MS) return null;
        recvRate.set(msg.senderKey, now);
      }

      const entry = {
        arena: ctx.arenaId,
        id: msg.id || `${nowFn().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        time: nowFn(),
        senderId: msg.senderId,
        senderKey: msg.senderKey || '',
        callsign: typeof msg.callsign === 'string' && msg.callsign ? msg.callsign : 'Pilot',
        side: msg.side === 'axis' ? 'axis' : msg.side === 'allied' ? 'allied' : 'neutral',
        verified: !!msg.verified,
        self: !!msg.self,
        scope: msg.scope,
        audience: msg.audience,
        team: msg.team || 'ffa',
        squad: msg.squad || '',
        squadName: msg.squadName || '',
        text,
        preset: isPreset ? msg.preset : null
      };
      messages.push(entry);
      while (messages.length > HISTORY_MAX) messages.shift();
      return entry;
    }

    function mute(senderKey, callsign) {
      if (!senderKey) return;
      muted.set(senderKey, callsign || senderKey.slice(0, 12));
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].senderKey === senderKey) messages.splice(i, 1);
      }
    }

    function unmute(senderKey) {
      muted.delete(senderKey);
    }

    function visibleMessages() {
      if (!ctx?.arenaId) return [];
      const filter = { scope, audience };
      return messages.filter(m => !muted.has(m.senderKey) && isAuthorizedRecipient(ctx, m) && matchesFilter(m, filter));
    }

    return {
      syncContext,
      setDraft,
      setDestination,
      prepareSend,
      receive,
      mute,
      unmute,
      isMuted: k => muted.has(k),
      get mutedPilots() { return [...muted]; },
      visibleMessages,
      get ctx() { return ctx; },
      get scope() { return scope; },
      get audience() { return audience; },
      get draft() { return currentDraft; },
      get messages() { return messages; }
    };
  }

  return {
    MAX_LENGTH,
    RATE_LIMIT_MS,
    RECV_RATE_LIMIT_MS,
    DUPLICATE_WINDOW_MS,
    HUD_MAX_LINES,
    HUD_FADE_MS,
    PRESET_ORDER,
    sanitizeText,
    validPreset,
    availableScopes,
    availableAudiences,
    isDestinationValid,
    draftKey,
    isAuthorizedRecipient,
    matchesFilter,
    eligiblePeers,
    encryptProtected,
    decryptProtected,
    createController
  };
})();

if (typeof module !== 'undefined') module.exports = RadioCore;

// Browser HUD & Composer UI controller (no-op when loaded in pure Node tests).
const arenaRadio = (typeof document === 'undefined') ? null : (() => {
  const core = RadioCore.createController();
  const feedEl = () => document.getElementById('arena-chat-feed');
  const composerEl = () => document.getElementById('arena-chat-composer');
  const inputEl = () => document.getElementById('arena-chat-input');
  const scopeEl = () => document.getElementById('arena-chat-scope');
  const audienceEl = () => document.getElementById('arena-chat-audience');
  const destEl = () => document.getElementById('arena-chat-dest');
  const noteEl = () => document.getElementById('arena-chat-note');
  const quickBtnEl = () => document.getElementById('arena-chat-quick-btn');
  const quickMenuEl = () => document.getElementById('arena-chat-quick-menu');
  const historyEl = () => document.getElementById('arena-chat-history');
  const reportEl = () => document.getElementById('arena-chat-report');
  const touchBtnEl = () => document.getElementById('btn-touch-chat');

  let openState = false;
  let quickOpen = false;
  let reportTarget = null;
  let noteTimer = null;
  const hudTimers = new Map();

  function tr() {
    return (typeof L === 'function' && L().radio) || {
      button: 'Radio',
      placeholder: 'Radio message…',
      send: 'Send',
      quick: 'Quick',
      close: 'Close',
      whereArena: 'Arena',
      whereTeam: 'Team',
      whoEveryone: 'Everyone',
      whoNostr: 'Nostr',
      whoSquadron: 'Squadron',
      publicHint: 'Public in this arena',
      teamPublicHint: 'Visible to your team (including guests)',
      protectedHint: 'End-to-end encrypted',
      noRecipients: 'No eligible recipients currently in this arena.',
      offline: 'Not sent. Check the connection and try again.',
      partial: 'Only some messages could be queued. No automatic retry.',
      unmute: 'Unmute',
      reportFailed: 'Copy failed. Select and copy the summary manually.',
      rateLimit: 'Wait a moment before sending again.',
      duplicate: 'Duplicate message suppressed.',
      unauthorized: 'Channel no longer available. Draft cleared.',
      reply: 'Reply',
      mute: 'Mute',
      report: 'Report',
      mutedDone: 'Pilot muted locally.',
      reportTitle: 'Abuse report preview',
      reportPrivacy: 'Nothing is sent automatically. Private messages are never forwarded. Copy this single-message summary if you want to report it.',
      reportCopy: 'Copy summary',
      reportCopied: 'Report summary copied.',
      reportCancel: 'Cancel',
      presets: [
        'Good game!', 'Check six!', 'Cover me!', 'On my way!', 'Enemy spotted!',
        'Returning to base!', 'Need assistance!', 'Roger!', 'Negative!', 'Good kill!'
      ]
    };
  }

  function renderText(msg) {
    if (RadioCore.validPreset(msg.preset)) {
      const list = tr().presets;
      return (Array.isArray(list) && list[msg.preset]) || `#${msg.preset}`;
    }
    return msg.text;
  }

  function destLabel(scope, audience, squadName = '') {
    const t = tr();
    const w = scope === 'team' ? t.whereTeam : t.whereArena;
    const who = audience === 'squadron'
      ? (squadName || core.ctx?.squadName || t.whoSquadron)
      : audience === 'nostr' ? t.whoNostr : t.whoEveryone;
    return `${w} · ${who}`;
  }

  function showNote(text, isWarn = false) {
    const el = noteEl();
    if (!el) return;
    clearTimeout(noteTimer);
    el.textContent = text || '';
    el.classList.toggle('warn', !!isWarn);
    if (text) {
      noteTimer = setTimeout(() => {
        if (el.textContent === text) el.textContent = '';
      }, 3200);
    }
  }

  function clearHudTimers() {
    for (const timer of hudTimers.values()) clearTimeout(timer);
    hudTimers.clear();
  }

  function renderHudFeed() {
    const el = feedEl();
    if (!el) return;
    clearHudTimers();
    el.replaceChildren();
    const now = Date.now();
    const visible = core.visibleMessages()
      .filter(m => now - m.time < RadioCore.HUD_FADE_MS)
      .slice(-RadioCore.HUD_MAX_LINES);
    for (const msg of visible) {
      const row = document.createElement('div');
      row.className = `chat-line side-${msg.side}` + (msg.audience !== 'everyone' ? ' protected' : '');
      if (msg.scope !== 'arena' || msg.audience !== 'everyone') {
        const tag = document.createElement('span');
        tag.className = 'chat-tag';
        tag.textContent = `${msg.audience !== 'everyone' ? '🔒 ' : ''}${destLabel(msg.scope, msg.audience, msg.squadName)}`;
        row.appendChild(tag);
      }
      const who = document.createElement('span');
      who.className = 'chat-who';
      who.textContent = `[${msg.callsign}]: `;
      const body = document.createElement('span');
      body.className = 'chat-body';
      body.textContent = renderText(msg);
      row.append(who, body);
      el.appendChild(row);
      const remaining = Math.max(200, RadioCore.HUD_FADE_MS - (now - msg.time));
      const fadeTimer = setTimeout(() => {
        row.classList.add('fading');
        setTimeout(() => row.remove(), 450);
      }, remaining);
      hudTimers.set(msg.id, fadeTimer);
    }
  }

  function renderHistory() {
    const el = historyEl();
    if (!el) return;
    el.replaceChildren();
    const visible = core.visibleMessages().slice(-6);
    const muted = core.mutedPilots;
    el.hidden = !visible.length && !muted.length;
    const t = tr();
    for (const [key, name] of muted) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chat-mini-act';
      btn.textContent = `${t.unmute}: ${name}`;
      btn.onclick = () => { core.unmute(key); renderHistory(); };
      el.appendChild(btn);
    }
    for (const msg of visible) {
      const row = document.createElement('div');
      row.className = `chat-hist-row side-${msg.side}`;
      const textWrap = document.createElement('span');
      textWrap.className = 'chat-hist-text';
      const prefix = (msg.scope !== 'arena' || msg.audience !== 'everyone')
        ? `[${destLabel(msg.scope, msg.audience, msg.squadName)}] `
        : '';
      textWrap.textContent = `${prefix}[${msg.callsign}]: ${renderText(msg)}`;
      row.appendChild(textWrap);

      const acts = document.createElement('span');
      acts.className = 'chat-hist-actions';
      if (!msg.self) {
        const replyBtn = document.createElement('button');
        replyBtn.type = 'button';
        replyBtn.className = 'chat-mini-act';
        replyBtn.textContent = t.reply;
        replyBtn.onclick = () => {
          core.setDestination(msg.scope, msg.audience);
          renderComposer();
          inputEl()?.focus();
        };
        const muteBtn = document.createElement('button');
        muteBtn.type = 'button';
        muteBtn.className = 'chat-mini-act';
        muteBtn.textContent = t.mute;
        muteBtn.onclick = () => {
          core.mute(msg.senderKey, msg.callsign);
          if (reportTarget?.id === msg.id) closeReport();
          renderHudFeed();
          renderHistory();
          showNote(t.mutedDone);
        };
        const repBtn = document.createElement('button');
        repBtn.type = 'button';
        repBtn.className = 'chat-mini-act';
        repBtn.textContent = t.report;
        repBtn.onclick = () => openReport(msg);
        acts.append(replyBtn, muteBtn, repBtn);
      }
      row.appendChild(acts);
      el.appendChild(row);
    }
  }

  function closeReport() {
    reportTarget = null;
    const el = reportEl();
    if (el) { el.hidden = true; el.replaceChildren(); }
  }

  function openReport(msg) {
    reportTarget = msg;
    const el = reportEl();
    if (!el) return;
    const t = tr();
    const summary = [
      `Dogfight '44 Arena Radio Report`,
      `Channel: ${destLabel(msg.scope, msg.audience, msg.squadName)}`,
      `Sender: ${msg.callsign}${msg.senderKey && !msg.senderKey.startsWith('peer:') ? ` (${msg.senderKey.slice(0, 12)}…)` : ''}`,
      `Time: ${new Date(msg.time).toISOString()}`,
      `Message: ${renderText(msg)}`
    ].join('\n');

    el.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = t.reportTitle;
    const info = document.createElement('p');
    info.className = 'chat-report-info';
    info.textContent = t.reportPrivacy;
    const pre = document.createElement('pre');
    pre.className = 'chat-report-pre';
    pre.textContent = summary;
    const row = document.createElement('div');
    row.className = 'chat-report-btns';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'chat-mini-act';
    copyBtn.textContent = t.reportCopy;
    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(summary);
      } catch {
        if (reportTarget === msg) showNote(t.reportFailed, true);
        return;
      }
      if (reportTarget !== msg) return;
      showNote(t.reportCopied);
      closeReport();
    };
    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'chat-mini-act';
    muteBtn.textContent = t.mute;
    muteBtn.onclick = () => {
      core.mute(msg.senderKey, msg.callsign);
      closeReport();
      renderHudFeed();
      renderHistory();
      showNote(t.mutedDone);
    };
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'chat-mini-act';
    cancelBtn.textContent = t.reportCancel;
    cancelBtn.onclick = closeReport;
    row.append(copyBtn, muteBtn, cancelBtn);
    el.append(title, info, pre, row);
    el.hidden = false;
  }

  function renderQuickMenu() {
    const el = quickMenuEl();
    const btn = quickBtnEl();
    if (!el) return;
    el.hidden = !quickOpen;
    if (btn) btn.setAttribute('aria-expanded', String(quickOpen));
    if (!quickOpen) return;
    const t = tr();
    el.replaceChildren();
    for (const id of RadioCore.PRESET_ORDER) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chat-quick-item';
      b.textContent = `${id} · ${(t.presets && t.presets[id]) || ''}`;
      b.onclick = () => submit(null, id);
      el.appendChild(b);
    }
  }

  function renderComposer() {
    const c = composerEl();
    const t = tr();
    const active = !!core.ctx?.arenaId;
    const touchBtn = touchBtnEl();
    if (touchBtn) {
      touchBtn.hidden = !active;
      touchBtn.textContent = t.button;
      touchBtn.classList.toggle('active', openState);
    }
    if (!c) return;
    if (!active) {
      openState = false;
      quickOpen = false;
      c.hidden = true;
      return;
    }
    c.hidden = !openState;
    if (!openState) return;

    const scopes = RadioCore.availableScopes(core.ctx);
    const audiences = RadioCore.availableAudiences(core.ctx);
    const sEl = scopeEl();
    const aEl = audienceEl();

    if (sEl) {
      sEl.hidden = scopes.length <= 1;
      sEl.replaceChildren();
      for (const sc of scopes) {
        const opt = document.createElement('option');
        opt.value = sc;
        opt.textContent = sc === 'team' ? t.whereTeam : t.whereArena;
        sEl.appendChild(opt);
      }
      sEl.value = core.scope;
    }

    if (aEl) {
      aEl.hidden = audiences.length <= 1;
      aEl.replaceChildren();
      for (const au of audiences) {
        const opt = document.createElement('option');
        opt.value = au;
        opt.textContent = au === 'squadron'
          ? (core.ctx.squadName || t.whoSquadron)
          : au === 'nostr' ? t.whoNostr : t.whoEveryone;
        aEl.appendChild(opt);
      }
      aEl.value = core.audience;
    }

    const dEl = destEl();
    if (dEl) {
      const isProtected = core.audience !== 'everyone';
      dEl.textContent = `${isProtected ? '🔒 ' : ''}${destLabel(core.scope, core.audience)}`;
      dEl.classList.toggle('protected', isProtected);
      dEl.title = isProtected
        ? t.protectedHint
        : (core.scope === 'team' ? t.teamPublicHint : t.publicHint);
    }

    const inp = inputEl();
    if (inp) {
      inp.placeholder = t.placeholder;
      if (inp.value !== core.draft) inp.value = core.draft;
    }

    const sendBtn = document.getElementById('arena-chat-send');
    if (sendBtn) sendBtn.textContent = t.send;
    const qBtn = quickBtnEl();
    if (qBtn) qBtn.textContent = t.quick;
    const closeBtn = document.getElementById('arena-chat-close');
    if (closeBtn) closeBtn.setAttribute('aria-label', t.close);

    renderQuickMenu();
    renderHistory();
  }

  function clearFlightControls() {
    if (typeof keys === 'object' && keys) {
      for (const code of Object.keys(keys)) keys[code] = false;
    }
    if (typeof resetMouseInputs === 'function') resetMouseInputs();
    if (typeof resetTouchInputs === 'function') resetTouchInputs();
  }

  function open() {
    if (!core.ctx?.arenaId) return false;
    if (typeof releaseMouseCapture === 'function') releaseMouseCapture();
    clearFlightControls();
    openState = true;
    quickOpen = false;
    closeReport();
    renderComposer();
    const inp = inputEl();
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
    return true;
  }

  function close() {
    if (!openState) return;
    showNote('');
    const inp = inputEl();
    if (inp) {
      core.setDraft(inp.value);
      inp.blur();
    }
    openState = false;
    quickOpen = false;
    closeReport();
    renderComposer();
  }

  function submit(rawText = null, preset = null) {
    const inp = inputEl();
    const text = rawText !== null ? rawText : (inp ? inp.value : core.draft);
    const prepared = core.prepareSend(text, preset, envelope => arenaFlight.sendChat(envelope));
    if (!prepared.ok) {
      const t = tr();
      if (prepared.error === 'rateLimit') showNote(t.rateLimit, true);
      else if (prepared.error === 'duplicate') showNote(t.duplicate, true);
      else if (prepared.error === 'noRecipients' || prepared.error === 'offline') showNote(t[prepared.error], true);
      else if (prepared.error === 'unauthorized') {
        showNote(t.unauthorized, true);
        renderComposer();
      } else if (prepared.error === 'empty') {
        close();
      }
      return false;
    }

    if (inp && preset === null) inp.value = '';
    if (prepared.partial) {
      showNote(tr().partial, true);
      return true;
    }
    showNote('');
    close();
    return true;
  }

  function syncContext(nextCtx) {
    const previous = core.ctx;
    const result = core.syncContext(nextCtx);
    if (reportTarget && (previous?.accountPub !== nextCtx?.accountPub ||
        !RadioCore.isAuthorizedRecipient(nextCtx, reportTarget))) closeReport();
    if (result.reset && result.reason === 'scope' && openState) {
      showNote(tr().unauthorized, true);
    }
    if (!nextCtx?.arenaId) {
      openState = false;
      quickOpen = false;
      showNote('');
      closeReport();
    }
    if (!openState) {
      historyEl()?.replaceChildren();
      const input = inputEl();
      if (input) input.value = '';
    }
    renderHudFeed();
    renderComposer();
  }

  function receive(msg) {
    const entry = core.receive(msg);
    if (!entry) return null;
    renderHudFeed();
    if (openState) renderHistory();
    return entry;
  }

  function bindUI() {
    const inp = inputEl();
    if (inp) {
      inp.addEventListener('input', () => core.setDraft(inp.value));
      inp.addEventListener('keydown', e => {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        }
        if (e.code === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          submit();
          return;
        }
        if (quickOpen && !e.ctrlKey && !e.altKey && !e.metaKey && /^[0-9]$/.test(e.key) && !inp.value) {
          e.preventDefault();
          e.stopPropagation();
          submit(null, Number(e.key));
        }
      });
    }
    const c = composerEl();
    if (c) {
      c.addEventListener('keydown', e => {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        }
        if (quickOpen && e.target !== inp && !e.ctrlKey && !e.altKey && !e.metaKey && /^[0-9]$/.test(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          submit(null, Number(e.key));
        }
      });
    }
    const sEl = scopeEl();
    if (sEl) {
      sEl.addEventListener('change', () => {
        core.setDestination(sEl.value, core.audience);
        renderHudFeed();
        renderComposer();
        inputEl()?.focus();
      });
    }
    const aEl = audienceEl();
    if (aEl) {
      aEl.addEventListener('change', () => {
        core.setDestination(core.scope, aEl.value);
        renderHudFeed();
        renderComposer();
        inputEl()?.focus();
      });
    }
    const sendBtn = document.getElementById('arena-chat-send');
    if (sendBtn) sendBtn.addEventListener('click', () => submit());
    const qBtn = quickBtnEl();
    if (qBtn) {
      qBtn.addEventListener('click', () => {
        quickOpen = !quickOpen;
        renderQuickMenu();
      });
    }
    const closeBtn = document.getElementById('arena-chat-close');
    if (closeBtn) closeBtn.addEventListener('click', close);

    window.addEventListener('pilot-change', () => {
      if (typeof arenaFlight !== 'undefined' && typeof arenaFlight.syncRadioContext === 'function') {
        arenaFlight.syncRadioContext();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindUI, { once: true });
  } else {
    bindUI();
  }

  return {
    open,
    close,
    submit,
    receive,
    syncContext,
    applyLanguage() {
      renderHudFeed();
      renderComposer();
    },
    get isOpen() { return openState; },
    get core() { return core; }
  };
})();

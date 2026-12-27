'use strict';

function createSquadPanel(session, renderPilot) {
  const root = document.getElementById('pilot-squads');
  const el = key => document.getElementById('pilot-unit-' + key);
  const tr = () => L().hangar;
  const npub = pub => DuelCrypto.npubEncode(pub);
  const status = el('status'), field = el('members');
  const history = el('history'), owner = el('owner');
  el('key').textContent = npub(squadrons.admin);
  el('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(el('key').textContent);
      el('copied').textContent = tr().historyCopied;
    } catch { el('copied').textContent = tr().historyManual; }
  };
  for (const h of heritageSquads) history.add(new Option(h.name, h.id));
  function showApproval() {
    const grant = squadrons.approval(history.value);
    owner.value = grant?.owner ? npub(grant.owner) : '';
    owner.readOnly = !!grant?.owner;
    el('grant').hidden = !!grant?.owner;
    el('revoke').hidden = !grant?.owner;
  }
  history.onchange = showApproval;
  function changeApproval(action) {
    if (session()?.pub !== squadrons.admin) return;
    const unit = history.value, text = owner.value.trim();
    const previous = squadrons.approval(unit)?.id || '';
    const caption = action === 'grant' ? tr().historyGrant : tr().historyRevokeConfirm;
    return publish(action, { unit, previous, text }, `${caption}\n${history.selectedOptions[0].textContent}\n${text}`);
  }
  el('grant').onclick = () => changeApproval('grant');
  el('revoke').onclick = () => changeApproval('revoke');
  let version, savedText, checked = 0, online = false;
  function node(tag, text) {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  }
  function button(text, fn) {
    const b = node('button', text);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function load(reached) {
    const pub = session()?.pub;
    online = !!reached;
    checked = pub ? Date.now() : 0;
    version = squadrons.version(pub);
    const mine = squadrons.own(pub);
    const draft = mine && !mine.id ? squadrons.draft() : [];
    field.value = savedText = (draft.length ? draft : mine?.members || []).map(npub).join('\n');
    status.textContent = draft.length ? tr().redDraft : '';
    for (const key of ['name','tag','description','search']) el(key).value = '';
    el('position').value = 'prefix';
    for (const key of ['admin','directory','create']) el(key).open = false;
    el('list').replaceChildren();
    el('requests').replaceChildren();
    el('reopen').replaceChildren();
    el('grants').open = false;
    owner.value = '';
    if (pub === squadrons.admin) showApproval();
  }
  async function refresh(force = false) {
    if (!force && Date.now() - checked < 30000) return;
    const a = session();
    const reached = await squadrons.refresh(a?.pub);
    if (a !== session()) return;
    checked = Date.now();
    online = !!reached;
    if (!a?.pub || a.busy) return;
    if (force || (field.value === savedText && version !== squadrons.version(a.pub))) load(reached);
    renderPilot();
  }
  async function publish(action, input, summary) {
    const a = session(), t = tr();
    if (!a?.pub || a.busy) return;
    if (action !== 'save' && field.value !== savedText) {
      status.textContent = t.unitUnsaved;
      return;
    }
    if (!window.confirm(`${summary}\n\n${t.unitPublic}`)) return;
    const previous = version;
    a.busy = true;
    status.textContent = t.pilotSigning;
    renderPilot('pilotSigning');
    try {
      const count = await squadrons.publish(a.signer, a.pub, action, input, previous, () => a === session());
      if (a !== session()) return;
      load(count);
      status.textContent = t.redSaved.replace('{n}', count);
    } catch (err) {
      const messages = new Map([['npub', t.redInvalid], ['stale', t.redStale], ['offline', t.redOffline],
        ['definition', t.unitInvalid], ['reserved', t.unitReserved]]);
      if (a === session()) status.textContent = messages.get(err?.message) || t.redError;
    } finally {
      if (a === session()) { a.busy = false; renderPilot(''); }
    }
  }
  function definition() {
    return { name: el('name').value.trim(), tag: el('tag').value.trim(),
      description: el('description').value.trim(), position: el('position').value };
  }
  function preview() {
    const s = definition();
    el('preview').textContent = tr().squadCall + ': ' +
      squadrons.format(s.tag ? s : null, session()?.name || 'Pilot');
  }
  el('create').oninput = preview;
  el('found').onclick = () => {
    const s = definition();
    return publish('create', s, `${tr().unitFound}: ${s.name} · ${squadrons.format(s, 'Pilot')}\n${s.description}`);
  };
  el('save').onclick = () => {
    const text = field.value.trim();
    return publish('save', { text }, `${tr().redConfirm}\n${text || tr().redEmpty}`);
  };
  el('close').onclick = () => publish('close', {}, tr().unitCloseConfirm);
  el('leave').onclick = () => publish('leave', {}, el('leave').textContent + '?');
  el('reload').onclick = () => {
    if (field.value === savedText || window.confirm(tr().redReloadConfirm)) return refresh(true);
  };
  function directory() {
    const a = session(), pub = a?.pub;
    if (!pub || !el('directory').open) return;
    const t = tr(), q = el('search').value.toLowerCase().trim();
    const container = el('list');
    container.replaceChildren();
    const free = !squadrons.own(pub) && !squadrons.canLeave(pub);
    for (const s of squadrons.list()) {
      const key = npub(s.pub);
      if (!`${s.name} ${s.tag} ${key}`.toLowerCase().includes(q)) continue;
      const row = document.createElement('article');
      const category = s.heritage ? t.historyActive : squadrons.verified(s) ? t.unitVerified : t.unitCommunity;
      const members = s.members.filter(p => squadrons.active(p) === s);
      row.append(node('strong', `${s.name} · ${category}`), node('code', key),
        node('p', `${squadrons.format(s, 'Pilot')} · ${t.unitPilots}: ${members.length + 1}`));
      if (s.description) row.append(node('p', s.description));
      if (members.length) {
        const details = document.createElement('details');
        details.append(node('summary', t.unitPilots));
        for (const p of members) details.append(node('code', npub(p)));
        row.append(details);
      }
      if (free) {
        const token = squadrons.invite(pub, s);
        const caption = token ? t.unitJoin : t.unitRequest;
        const input = { owner: s.pub, generation: s.generation, token };
        const b = button(caption, () => publish(token ? 'join' : 'request', input, `${caption}: ${s.name}\n${key}`));
        b.disabled = !!a.busy;
        row.append(b);
      }
      container.append(row);
    }
    for (const s of heritageSquads) {
      if (squadrons.list().some(row => row.heritage === s.id)) continue;
      if (!`${s.name} ${s.alias || ''} ${s.prefix || s.suffix || ''}`.toLowerCase().includes(q)) continue;
      const row = node('article', `${s.name} · ${t.unitHeritage}`);
      row.append(document.createElement('br'), button(t.historyContact, () => {
        el('contact').open = true;
        el('contact').scrollIntoView({ block: 'center' });
      }));
      container.append(row);
    }
    if (!container.childElementCount) container.append(node('p', t.unitNone));
  }
  el('directory').ontoggle = el('search').oninput = directory;
  function render() {
    const a = session(), pub = a?.pub;
    root.hidden = !pub;
    if (!pub) return;
    const t = tr(), mine = squadrons.own(pub), unit = squadrons.active(pub);
    const request = squadrons.application(pub), canLeave = squadrons.canLeave(pub);
    const role = mine ? (unit ? t.unitCommander : t.unitConflict) : unit ? t.unitMember :
      request ? (request.reviewed ? t.unitDeclined : t.unitPending) : canLeave ? t.unitExpired : t.unitFree;
    const name = (mine || unit || request?.squad)?.name;
    el('role').textContent = name ? `${name} · ${role}` : role;
    el('admin').hidden = !mine;
    el('create').hidden = !!mine || canLeave;
    el('leave').hidden = !canLeave;
    el('leave').textContent = unit ? t.unitLeave : request && !request.reviewed ? t.unitWithdraw : t.unitReset;
    el('cache').hidden = online;
    el('grants').hidden = pub !== squadrons.admin;
    const reopen = el('reopen');
    reopen.replaceChildren();
    if (!mine && !canLeave) for (const h of heritageSquads) {
      const grant = squadrons.approval(h.id);
      if (grant?.owner !== pub) continue;
      const caption = `${tr().historyReopen}: ${h.name}`;
      reopen.append(button(caption, () => publish('reopen', { unit: h.id, grant: grant.id }, caption)));
    }
    const requests = el('requests');
    requests.replaceChildren();
    if (mine) for (const r of squadrons.applications(mine)) {
      const row = document.createElement('article'), key = npub(r.pub);
      row.append(node('strong', t.unitApplication), node('code', key));
      for (const [action, caption] of [['approve', t.unitApprove], ['decline', t.unitDecline]])
        row.append(button(caption, () => publish(action, { id: r.id }, `${caption}: ${mine.name}\n${key}`)));
      requests.append(row);
    }
    preview();
    directory();
    for (const control of root.querySelectorAll('input,textarea,select,button')) control.disabled = !!a.busy;
  }
  return { load, refresh, render };
}

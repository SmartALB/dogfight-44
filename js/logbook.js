'use strict';

// Local career, independent of flight-log.js (optional network diagnostics).
function createLogbook(browser, fleet, owner = '') {
  let storage;
  const key = 'dogfight44_logbook_v1' + (owner ? ':' + owner : '');
  let device, stored, peers = {};
  let paint = {}, paintRevision = 0;
  // Installation preferences never leave this browser or enter an export.
  let autoSync = false, lastSync = 0, pending = false;
  const consent = key + '_enabled';
  const thresholds = [0, 1, 5, 15, 35, 75, 150, 300, 500];
  const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
  const totals = { sorties: 0, kills: 0, rankKills: 0, rankLosses: 0, rankTeamKills: 0, losses: 0, landings: 0, seconds: 0 };
  const teamKillCost = 5;
  const aircraft = Object.create(null);
  let recent = [], current, currentRanked = false, previousKills, airborne, unsaved = 0, temporary = true;
  let loaded = false, failed = false;
  function restore(seed) {
    if (loaded) return;
    stored = storage.getItem(key);
    const saved = seed || JSON.parse(stored || '{}');
    if (owner) {
      if (stored && (!/^[a-f0-9]{32}$/.test(saved.device) || !saved.peers ||
          Object.values(saved.peers).some(row => !validBookData(row?.data)))) throw Error('Invalid local book');
      device = saved.device || Array.from(browser.crypto.getRandomValues(new Uint8Array(16)),
        n => n.toString(16).padStart(2, '0')).join('');
      peers = saved.peers || {};
      autoSync = !seed && saved.autoSync === true;
      lastSync = seed ? 0 : count(saved.lastSync);
      if (!seed && validPaint(saved.paint)) paint = saved.paint;
      pending = (!!saved.totals?.sorties || Object.keys(paint).length > 0) &&
        (!!seed || !lastSync || saved.pending !== false);
    }
    for (const field of Object.keys(totals)) totals[field] += count(saved?.totals?.[field]);
    for (const id of Object.keys(fleet)) aircraft[id] = (aircraft[id] || 0) + count(saved?.aircraft?.[id]);
    if (Array.isArray(saved?.recent)) {
      const older = saved.recent.slice(0, 8).filter(r => r && typeof r.id === 'string' &&
        Object.hasOwn(fleet, r.id) && count(r.date) && r.date < 8.64e15)
        .map(r => ({ id: r.id, date: r.date, seconds: count(r.seconds), kills: count(r.kills) }));
      recent = recent.concat(older).slice(0, 8);
    }
    loaded = true;
  }
  try {
    storage = browser.localStorage;
    if (storage.getItem(consent) === 'yes') {
      restore();
      temporary = false;
    }
  } catch { failed = true; }
  function local() {
    return { totals: { ...totals, seconds: Math.floor(totals.seconds) },
      aircraft: { ...aircraft }, recent: recent.map(r => ({ ...r, seconds: Math.floor(r.seconds) })) };
  }
  function snapshot() {
    const result = local();
    for (const { data } of Object.values(peers)) {
      for (const k of Object.keys(totals)) result.totals[k] += count(data.totals[k]);
      for (const id of Object.keys(fleet)) result.aircraft[id] += data.aircraft[id] || 0;
      result.recent.push(...data.recent.filter(r => Object.hasOwn(fleet, r.id)));
    }
    if (owner) result.recent = result.recent.sort((a,b) => b.date - a.date).slice(0, 8);
    return result;
  }
  // Only publish this installation's edits. A reset is an explicit blank scheme.
  function upload() {
    return Object.keys(paint).length ? { ...local(), paint } : local();
  }
  function paintFor(id) {
    if (!owner || !Object.hasOwn(fleet, id)) return;
    let best = paint[id], source = device;
    for (const peer of Object.values(peers)) {
      const row = peer.data.paint?.[id];
      if (row && (!best || row.time > best.time || (row.time === best.time && peer.device > source))) {
        best = row;
        source = peer.device;
      }
    }
    return best;
  }
  function setPaint(id, { noseArt, emblem, code, name, liveryId }, preset = 'custom') {
    if (!owner || current || !permitted() || !Object.hasOwn(fleet, id)) throw Error('Inactive book');
    const time = Math.max(Date.now(), (paintFor(id)?.time || 0) + 1);
    const row = { time, noseArt, emblem, code, name, preset };
    if (liveryId !== undefined) row.liveryId = liveryId;
    const next = { ...paint, [id]: row };
    if (!validPaint(next)) throw Error('Invalid paint');
    const previous = paint, dirty = pending;
    paint = next;
    pending = true;
    try { write(); } catch (error) { paint = previous; pending = dirty; throw error; }
    paintRevision++;
  }
  function write(next = peers) {
    const value = JSON.stringify(owner ? { ...upload(), device, peers: next, autoSync, lastSync, pending } : local());
    storage.setItem(key, value);
    stored = value;
  }
  function permitted() {
    return !temporary && storage.getItem(consent) === 'yes' &&
      (!owner || storage.getItem(key) === stored);
  }
  function cached(id, event) {
    const row = peers[id];
    return row && (row.time > event.created_at || (row.time === event.created_at && row.id <= event.id));
  }
  function setAutoSync(enabled) {
    if (!owner || current || !permitted()) throw Error('Inactive book');
    const previous = autoSync;
    autoSync = !!enabled;
    try { write(); } catch (error) { autoSync = previous; throw error; }
  }
  function synced(revision = paintRevision) {
    if (!owner || current || !permitted()) throw Error('Inactive book');
    const previous = lastSync;
    const dirty = pending;
    lastSync = Date.now();
    pending = revision !== paintRevision;
    try { write(); } catch (error) { lastSync = previous; pending = dirty; throw error; }
  }
  function merge(updates) {
    if (!owner || !permitted()) throw Error('Consent revoked');
    const next = { ...peers };
    for (const row of updates) {
      if (row.device !== device && !cached(row.device, { created_at: row.time, id: row.id }))
        next[row.device] = row;
    }
    write(next);
    peers = next;
  }
  function persist(enable, seed) {
    try {
      if (enable) {
        restore(seed);
        storage.setItem(consent, 'yes');
        try { write(); }
        catch (error) {
          storage.removeItem(consent);
          throw error;
        }
        temporary = false;
      } else {
        if (owner && storage.getItem(key) !== stored) throw Error('Changed in another tab');
        storage.removeItem(consent);
        temporary = true;
        storage.removeItem(key);
        autoSync = false;
        lastSync = 0;
        pending = false;
      }
      failed = false;
      return true;
    } catch { failed = true; return false; }
  }
  function clear() {
    if (!persist(false)) return;
    for (const field of Object.keys(totals)) totals[field] = 0;
    for (const id of Object.keys(aircraft)) delete aircraft[id];
    recent = [];
    peers = {};
    paint = {};
    current = null;
    unsaved = 0;
    loaded = false;
  }
  function save() {
    if (!current) return;
    unsaved = 0;
    if (temporary) return;
    try {
      // Another tab may have revoked permission or deleted the book.
      if (!permitted()) { temporary = true; failed = !!owner; return; }
      write();
      failed = false;
    } catch { failed = true; }
  }
  function begin(plane, opts = {}) {
    const id = plane.spec.id;
    current = { id, date: Date.now(), seconds: 0, kills: 0 };
    // Arena membership can change between scoring events in the same sortie.
    currentRanked = opts?.ranked ?? false;
    recent.unshift(current);
    recent.length = Math.min(8, recent.length);
    totals.sorties++;
    if (owner) pending = true;
    aircraft[id] = (aircraft[id] || 0) + 1;
    // Multiplayer and practice respawns retain the match's kill count.
    previousKills = plane.kills;
    airborne = !plane.onGround;
    save();
  }
  function ranked() {
    return typeof currentRanked === 'function' ? currentRanked() : currentRanked;
  }
  function sample(plane, dt, rankEligible = true) {
    if (!current) return;
    const gained = Math.max(0, plane.kills - previousKills);
    totals.kills += gained;
    if (gained && rankEligible && ranked()) totals.rankKills += gained;
    current.kills += gained;
    previousKills = plane.kills;
    if (plane.alive && !plane.onGround) {
      airborne = true;
      totals.seconds += dt;
      current.seconds += dt;
    } else if (plane.alive && airborne) {
      totals.landings++;
      airborne = false;
    }
    unsaved += dt;
    if (unsaved >= 15) save();
  }
  function penalizeTeamKill() {
    if (!current || !ranked()) return 0;
    totals.rankTeamKills++;
    save();
    return teamKillCost;
  }
  function finish(plane, lost = false) {
    if (!current) return;
    sample(plane, 0);
    if (lost) {
      totals.losses++;
      if (ranked()) totals.rankLosses++;
    }
    save();
    const result = { aircraft: current.id, kills: current.kills, deaths: lost ? 1 : 0 };
    current = null;
    currentRanked = false;
    return result;
  }
  function summary() {
    const data = snapshot();
    const penalty = data.totals.rankTeamKills * teamKillCost;
    const balance = data.totals.rankKills - data.totals.rankLosses - penalty;
    const rankScore = Math.max(0, balance);
    const rank = thresholds.findLastIndex(minScore => rankScore >= minScore);
    const aircraft = data.aircraft;
    const favorite = Object.keys(aircraft).filter(id => aircraft[id])
      .sort((a, b) => aircraft[b] - aircraft[a])[0];
    const next = thresholds[rank + 1];
    const killsToNext = next === undefined ? 0 : next - balance;
    return { ...data, rank, rankScore, balance, penalty, favorite, temporary, failed, next, killsToNext };
  }
  return { begin, sample, finish, penalizeTeamKill, save, persist, clear, summary, snapshot, owner, local, merge, permitted, cached, validBookData,
    setAutoSync, synced, paintFor, setPaint, upload,
    get paintRevision() { return paintRevision; },
    get autoSync() { return autoSync && !temporary; },
    get pending() { return pending; }, get lastSync() { return lastSync; },
    get rankBalance() { return totals.rankKills - totals.rankLosses - totals.rankTeamKills * teamKillCost; },
    get device() { return device; }, get active() { return !!current; } };
}

function validPaint(paint) {
  return !!paint && typeof paint === 'object' && !Array.isArray(paint) &&
    Object.keys(paint).length <= 64 && Object.entries(paint).every(([id, row]) =>
      /^[a-z0-9_-]{1,32}$/.test(id) && Number.isSafeInteger(row?.time) && row.time > 0 &&
      (row.liveryId === undefined || (typeof row.liveryId === 'string' && row.liveryId.length <= 40)) &&
      row.time < 8.64e15 && ['noseArt','emblem','preset','code','name'].every(k =>
        typeof row[k] === 'string' && row[k].length <= 40));
}
function validBookData(data) {
  const count = v => Number.isSafeInteger(v) && v >= 0 && v <= 1e12;
  return ['sorties','kills','losses','landings','seconds'].every(k => count(data?.totals?.[k])) &&
    (data.paint === undefined || validPaint(data.paint)) &&
    (data.totals.rankKills === undefined || count(data.totals.rankKills)) &&
    (data.totals.rankLosses === undefined || count(data.totals.rankLosses)) &&
    (data.totals.rankTeamKills === undefined || count(data.totals.rankTeamKills)) &&
    data.aircraft && typeof data.aircraft === 'object' && !Array.isArray(data.aircraft) &&
    Object.values(data.aircraft).every(count) && Array.isArray(data.recent) && data.recent.length <= 8 &&
    data.recent.every(r => typeof r?.id === 'string' && Number.isSafeInteger(r.date) &&
      r.date > 0 && r.date < 8.64e15 && count(r.seconds) && count(r.kills));
}
if (typeof module !== 'undefined') module.exports = createLogbook;

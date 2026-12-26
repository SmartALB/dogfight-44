'use strict';

// Local career, independent of flight-log.js (optional network diagnostics).
function createLogbook(browser, fleet) {
  let storage;
  const key = 'dogfight44_logbook_v1';
  const consent = key + '_enabled';
  const thresholds = [0, 5, 15, 30, 60, 120, 240, 480, 960];
  const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
  const totals = { sorties: 0, kills: 0, losses: 0, landings: 0, seconds: 0 };
  const aircraft = Object.create(null);
  let recent = [], current, previousKills, airborne, unsaved = 0, temporary = true;
  let loaded = false, failed = false;
  function restore() {
    if (loaded) return;
    const saved = JSON.parse(storage.getItem(key) || '{}');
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
  function snapshot() {
    return { totals: { ...totals, seconds: Math.floor(totals.seconds) },
      aircraft, recent: recent.map(r => ({ ...r, seconds: Math.floor(r.seconds) })) };
  }
  function persist(enable) {
    try {
      if (enable) {
        restore();
        storage.setItem(consent, 'yes');
        try { storage.setItem(key, JSON.stringify(snapshot())); }
        catch (error) {
          storage.removeItem(consent);
          throw error;
        }
        temporary = false;
      } else {
        storage.removeItem(consent);
        temporary = true;
        storage.removeItem(key);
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
      if (storage.getItem(consent) !== 'yes') { temporary = true; return; }
      storage.setItem(key, JSON.stringify(snapshot()));
      failed = false;
    } catch { failed = true; }
  }
  function begin(plane) {
    const id = plane.spec.id;
    current = { id, date: Date.now(), seconds: 0, kills: 0 };
    recent.unshift(current);
    recent.length = Math.min(8, recent.length);
    totals.sorties++;
    aircraft[id] = (aircraft[id] || 0) + 1;
    // Multiplayer and practice respawns retain the match's kill count.
    previousKills = plane.kills;
    airborne = !plane.onGround;
    save();
  }
  function sample(plane, dt) {
    if (!current) return;
    const gained = Math.max(0, plane.kills - previousKills);
    totals.kills += gained;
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
  function finish(plane, lost = false) {
    if (!current) return;
    sample(plane, 0);
    if (lost) totals.losses++;
    save();
    current = null;
  }
  function summary() {
    const rank = thresholds.findLastIndex(min => totals.seconds >= min * 60);
    const favorite = Object.keys(aircraft).filter(id => aircraft[id])
      .sort((a, b) => aircraft[b] - aircraft[a])[0];
    return { ...snapshot(), rank, favorite, temporary, failed, next: thresholds[rank + 1] };
  }
  return { begin, sample, finish, save, persist, clear, summary, snapshot, get active() { return !!current; } };
}

if (typeof module !== 'undefined') module.exports = createLogbook;

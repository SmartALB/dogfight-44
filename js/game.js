'use strict';

/* ============================================================================
   9. GAME STATE, ARENA SPAWNING & UI
   ============================================================================ */
let planes = [];
let playerPlane = null;
let selectedSpecId = 'p51';
let pilotPersonality = 'adaptive';
let showPilotDebug = false;
let showAirTraffic = true;
try {
  const saved = localStorage.getItem('dogfight44_personality');
  if (Object.hasOwn(L().profiles, saved)) pilotPersonality = saved;
} catch (_) {}
let gameMode = 'team'; // 'team' | 'duel' | 'ffa' | 'practice'
let teamNations = null;
let scores = { allied: 0, axis: 0 };
let practiceStats = { shots: 0, hits: 0 };
let blackoutLevel = 0;
let lockedTargetId = null;
let matchEnded = false;

const guestBook = createLogbook(window, AIRCRAFT_SPECS);
let logbook = guestBook;
window.addEventListener('pagehide', () => logbook.save());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) logbook.save();
});
const bookButton = document.getElementById('book-open');
let lastRank = logbook.summary().rank;
const bookEl = key => document.getElementById('book-' + key);
let syncingBook, bookResult = '', pendingBookChange = false;
let bookGeneration = 0;
function inHangar() {
  return !gameActive && document.getElementById('menu-overlay').style.display !== 'none';
}
function refreshCareer() {
  const tr = L().hangar;
  const status = bookResult || (logbook.pending ? 'bookPending' : logbook.lastSync ? 'bookDone' : '');
  const time = logbook.lastSync ? new Date(logbook.lastSync).toLocaleString(currentLang) : '';
  const label = [tr[status], time && `${tr.bookLast}: ${time}`].filter(Boolean).join(' · ');
  bookEl('result').textContent = label;
  bookButton.title = label;
  if (logbook.owner && status) {
    bookButton.dataset.sync = ({ bookBusy: '↻', bookDone: '✓', bookPending: '…' })[status] || '!';
  } else delete bookButton.dataset.sync;
  if (inHangar()) {
    const victories = logbook.summary().totals.rankKills;
    const option = markingKillsEl?.querySelector('option[value="auto"]');
    if (option) option.textContent = `${tr.victoryMarks.auto}: ${victories}`;
    _hangarViewer?.refreshKills(victories);
  }
}
function selectBook(book) {
  clearTimeout(paintTimer);
  bookGeneration++;
  logbook = book;
  if (inHangar()) updateAircraftPreview();
  else pendingMarkPreview = true;
  lastRank = book.summary().rank;
  bookResult = '';
  bookButton.textContent = L().hangar.bookTitle;
  if (document.getElementById('book').open) showLogbook();
  else refreshCareer();
  // pilot-change fires just before the signer finishes its login sequence.
  if (book.autoSync) queueMicrotask(() => { if (book === logbook) autoSyncBook(); });
}
const careerOffer = document.getElementById('career-offer');
const careerImport = document.getElementById('career-import');
const localChoiceKey = pub => `dogfight44_career_local_v1:${pub}`;
let offerOwner = '';
function showCareerOffer() {
  if (!offerOwner || offerOwner !== pilotID.bookOwner || logbook.owner ||
      logbook.active || !inHangar() || careerOffer.open) return;
  careerImport.checked = false;
  document.getElementById('career-import-wrap').hidden = !guestBook.local().totals.sorties;
  careerOffer.showModal();
}
function closeCareerOffer() {
  offerOwner = '';
  careerOffer.close();
}
careerOffer.oncancel = () => { offerOwner = ''; };
document.getElementById('career-local').onclick = () => {
  if (offerOwner && pilotID.bookOwner === offerOwner) {
    try { localStorage.setItem(localChoiceKey(offerOwner), 'yes'); } catch {}
  }
  closeCareerOffer();
};
document.getElementById('career-enable').onclick = () => {
  const pub = offerOwner;
  closeCareerOffer();
  if (!pub || pub !== pilotID.bookOwner || logbook.active || !inHangar()) return;
  const account = createLogbook(window, AIRCRAFT_SPECS, pub);
  const { temporary, failed } = account.summary();
  if (failed || (temporary && !account.persist(true, careerImport.checked ? guestBook.local() : undefined))) {
    bookResult = 'bookError';
    return showLogbook();
  }
  // selectBook schedules exactly one sync, after the signer's login has settled.
  try { account.setAutoSync(true); }
  catch {
    selectBook(account);
    bookResult = 'bookError';
    return showLogbook();
  }
  selectBook(account);
  showLogbook();
};
function pilotBookChanged() {
  closeCareerOffer();
  pendingBookChange = logbook.active;
  if (pendingBookChange) return;
  const pub = pilotID.bookOwner;
  const account = pub && createLogbook(window, AIRCRAFT_SPECS, pub);
  pilotMarkChoices.clear();
  selectBook(account && !account.summary().temporary ? account : guestBook);
  if (pub && !logbook.owner) {
    let localOnly = false;
    try { localOnly = localStorage.getItem(localChoiceKey(pub)) === 'yes'; } catch {}
    if (!localOnly) {
      offerOwner = pub;
      queueMicrotask(showCareerOffer);
    }
  }
}
window.addEventListener('pilot-change', pilotBookChanged);
let sortieOwner = '', aceReports = [], aceRequest = 0, publishingAce = null;
function resetAces() {
  sortieOwner = '';
  aceReports = [];
  publishingAce = null;
  aceRequest++;
  bookEl('aces').open = false;
  bookEl('aces').hidden = !pilotID.pub;
  bookEl('board').replaceChildren();
  bookEl('report').replaceChildren();
  bookEl('board-status').textContent = bookEl('published').textContent = '';
}
window.addEventListener('pilot-change', resetAces);
function beginSortie(ranked) {
  sortieOwner = pilotID.pub;
  logbook.begin(playerPlane, { ranked });
}
function isRankedSortie() {
  return (gameMode === 'flight' && typeof arenaFlight !== 'undefined' && arenaFlight.active && !arenaFlight.squadTraining()) ||
    (gameMode === 'duel' && aiDifficulty === 'legend');
}
function finishSortie(lost = false) {
  rankHud.hidden = true;
  const result = logbook.finish(playerPlane, lost);
  if (result && sortieOwner && sortieOwner === pilotID.pub) {
    const duel = gameMode === 'flight' && result.kills <= 1 && arenaFlight.duelReference;
    const match = duel?.match || Array.from(crypto.getRandomValues(new Uint8Array(32)),
      b => b.toString(16).padStart(2, '0')).join('');
    aceReports.unshift({ ...result, match, opponent: duel?.opponent, name: pilotID.rawName,
      mode: gameMode, time: Math.floor(Date.now() / 1000) });
    aceReports.length = Math.min(aceReports.length, 8);
    bookEl('published').textContent = '';
  }
  sortieOwner = '';
  if (pendingBookChange) pilotBookChanged();
}
function showAceReports() {
  bookEl('aces').hidden = !pilotID.pub;
  if (!pilotID.pub) return;
  const select = bookEl('report'), selected = select.value;
  const modes = { team: L().modeTeam, duel: L().modeDuel, ffa: L().modeFfa,
    practice: L().modePractice, flight: L().modeArena };
  select.replaceChildren(...aceReports.map(r => new Option(
    `${new Date(r.time * 1000).toLocaleTimeString(currentLang)} · ${modes[r.mode]} · ${AIRCRAFT_SPECS[r.aircraft].name} · K/D ${r.kills}/${r.deaths}`, r.match)));
  if (aceReports.some(r => r.match === selected)) select.value = selected;
  if (!aceReports.length) select.add(new Option(L().hangar.aceEmpty));
  select.disabled = bookEl('publish').disabled = !!publishingAce || !aceReports.length;
}
async function loadAces(follows) {
  if (!pilotID.pub) return;
  const request = ++aceRequest, tr = L().hangar;
  const status = bookEl('board-status'), board = bookEl('board');
  for (const key of ['global', 'follows']) {
    const on = (key === 'follows') === follows;
    bookEl(key).classList.toggle('active', on);
    bookEl(key).setAttribute('aria-pressed', String(on));
  }
  board.replaceChildren();
  status.textContent = tr.aceLoading;
  try {
    const rows = await aceBoard.load(follows ? pilotID.follows : null, AIRCRAFT_SPECS);
    if (request !== aceRequest) return;
    status.textContent = rows.length ? '' : tr.aceEmpty;
    for (const p of rows) {
      const item = document.createElement('li');
      const kd = p.deaths ? (p.kills / p.deaths).toFixed(2) : '—';
      item.textContent = `✓ ${p.name} ${pilotID.shortNpub(p.pubkey)} · ${tr.bookStats[2]}: ${p.kills} · K/D ${kd} · ${AIRCRAFT_SPECS[p.favorite].name} · ⇄ ${p.mutual}`;
      board.append(item);
    }
  } catch { if (request === aceRequest) status.textContent = tr.aceFailed; }
}
bookEl('global').onclick = () => loadAces(false);
bookEl('follows').onclick = () => loadAces(true);
bookEl('aces').ontoggle = () => {
  if (bookEl('aces').open) loadAces(false);
};
bookEl('publish').onclick = async () => {
  const select = bookEl('report'), tr = L().hangar;
  const report = aceReports.find(r => r.match === select.value);
  if (!report || publishingAce || !pilotID.pub) return;
  const peer = report.opponent ? `\n${tr.aceOpponent} ${report.opponent}` : '';
  if (!window.confirm(`${tr.aceConfirm}\n${pilotID.label} · ${select.selectedOptions[0].text}${peer}`)) return;
  publishingAce = report;
  showAceReports();
  const status = bookEl('published');
  status.textContent = tr.aceSigning;
  try {
    await pilotID.publishAce(report, pilotID.pub);
    if (publishingAce !== report) return;
    aceReports = aceReports.filter(r => r !== report);
    status.textContent = tr.aceSent;
    loadAces(bookEl('follows').classList.contains('active'));
  } catch {
    if (publishingAce === report) status.textContent = tr.aceFailed;
  } finally {
    if (publishingAce === report) { publishingAce = null; showAceReports(); }
  }
};
function showLogbook() {
  showAceReports();
  const { totals: t, rank, rankScore, balance, penalty, favorite, next, killsToNext, recent, temporary, failed } = logbook.summary();
  const tr = L().hangar;
  const el = bookEl;
  const duration = seconds => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  const loading = syncingBook === logbook && !t.sorties;
  el('rank').textContent = loading ? tr.bookBusy :
    pilotID.squad ? `${tr.bookRanks[rank]} · ${pilotID.squad}` : tr.bookRanks[rank];
  el('next').hidden = el('progress').hidden = loading;
  el('progress').max = next || 1;
  el('progress').value = next ? rankScore : 1;
  el('progress').setAttribute('aria-label', tr.bookStats[3]);
  el('next').textContent = next ? tr.bookNext.replace('{kills}', killsToNext)
    .replace('{rank}', tr.bookRanks[rank + 1]) : tr.bookTop;
  const rankStat = t.rankLosses || penalty
    ? `${balance} (${t.rankKills}−${t.rankLosses}${penalty ? `−${penalty}` : ''})` : `${balance}`;
  const values = [duration(t.seconds), t.sorties, t.kills, rankStat, t.losses,
    t.losses ? (t.kills / t.losses).toFixed(2) : '—', t.landings, AIRCRAFT_SPECS[favorite]?.name || '—'];
  const node = (tag, text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };
  el('stats').replaceChildren(...values.flatMap((v, i) => [node('dt', tr.bookStats[i]), node('dd', v)]));
  el('recent').replaceChildren(...recent.map(r => node('li',
    `${new Date(r.date).toLocaleDateString(currentLang)} · ${AIRCRAFT_SPECS[r.id].name} · ${duration(r.seconds)} · ${tr.bookStats[2]}: ${r.kills}`)));
  if (!recent.length) el('recent').append(node('li', tr.bookEmpty));
  el('persist').checked = !temporary;
  const personal = !!logbook.owner;
  el('account').hidden = !pilotID.bookOwner;
  el('private').checked = personal;
  el('private').disabled = syncingBook === logbook;
  el('auto-wrap').hidden = !personal;
  el('auto').checked = logbook.autoSync;
  el('persist').parentElement.hidden = personal;
  el('delete').hidden = personal;
  el('sync').hidden = !personal;
  el('sync').disabled = syncingBook === logbook;
  refreshCareer();
  el('storage').textContent = failed ? tr.bookError : personal ? pilotID.label :
    temporary ? tr.bookTemporary : tr.bookLocal;
  lastRank = rank;
  bookButton.textContent = tr.bookTitle;
  const dialog = document.getElementById('book');
  if (!dialog.open) dialog.showModal();
}
bookButton.onclick = () => {
  showLogbook();
};
bookEl('private').onchange = e => {
  const tr = L().hangar;
  const pub = pilotID.bookOwner;
  if (!pub || logbook.active || syncingBook === logbook) return showLogbook();
  if (e.target.checked) {
    const account = createLogbook(window, AIRCRAFT_SPECS, pub);
    if (!account.summary().temporary) return selectBook(account);
    if (!account.summary().failed) {
      const seed = guestBook.local();
      const copy = seed.totals.sorties && window.confirm(tr.bookImport);
      if (account.persist(true, copy ? seed : undefined)) return selectBook(account);
    }
    bookResult = 'bookError';
  } else if (window.confirm(tr.bookDisconnect)) {
    if (logbook.persist(false)) return selectBook(guestBook);
    bookResult = 'bookError';
  }
  showLogbook();
};
bookEl('auto').onchange = e => {
  try {
    logbook.setAutoSync(e.target.checked);
    bookResult = '';
  } catch { bookResult = 'bookError'; }
  showLogbook();
  if (logbook.autoSync && !bookResult) autoSyncBook();
};
function autoSyncBook() {
  if (logbook.autoSync && inHangar()) return syncCareer(true);
}
window.addEventListener('online', autoSyncBook);
bookEl('sync').onclick = () => syncCareer(false);
async function syncCareer(automatic) {
  const book = logbook;
  if (!book.owner || book.active || syncingBook === book || !inHangar()) return;
  const generation = bookGeneration;
  const previousPaint = book.paintFor(selectedSpecId);
  const revision = book.paintRevision;
  const selected = () => logbook === book && generation === bookGeneration && inHangar() &&
    (!automatic || book.autoSync);
  syncingBook = book;
  bookResult = 'bookBusy';
  if (document.getElementById('book').open) showLogbook();
  else refreshCareer();
  try {
    await pilotID.syncBook(book, selected, automatic);
    if (selected()) bookResult = book.pending ? '' : 'bookDone';
  } catch (error) {
    if (selected()) bookResult = error?.message === 'NIP-44' ? 'bookUnsupported' :
      error?.message === 'No backup found' ? 'bookNoBackup' : 'bookFailed';
  } finally {
    if (syncingBook === book) syncingBook = null;
    if (book === logbook) {
      if (inHangar() && previousPaint !== book.paintFor(selectedSpecId)) updateAircraftPreview();
      if (book.pending && revision !== book.paintRevision && book.autoSync) schedulePaintSync();
      if (bookResult === 'bookBusy') bookResult = '';
      if (document.getElementById('book').open) showLogbook();
      else refreshCareer();
      if (generation !== bookGeneration && inHangar()) autoSyncBook();
    }
  }
}
document.getElementById('book-persist').onchange = e => {
  if (e.target.checked || window.confirm(L().hangar.bookRevoke)) logbook.persist(e.target.checked);
  showLogbook();
};
document.getElementById('book-delete').onclick = () => {
  if (window.confirm(L().hangar.bookConfirm)) { logbook.clear(); resetAces(); }
  showLogbook();
};
document.getElementById('book-export').onclick = () => {
  const link = document.createElement('a');
  link.download = 'dogfight-44-logbook.json';
  link.href = URL.createObjectURL(new Blob([JSON.stringify(logbook.snapshot(), null, 2)], { type: 'application/json' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

function checkMatchEnd() {
  if (gameMode === 'flight') return;
  if (!gameActive || matchEnded || gameMode === 'practice' || !playerPlane || !playerPlane.alive) return;
  let hostilesAlive = 0;
  let hostilesCrashing = 0;
  for (const p of planes) {
    if (!isHostile(playerPlane, p)) continue;
    if (p.alive) hostilesAlive++;
    else if (p.dyingMode) hostilesCrashing++;
  }
  // Wait until the last enemy has finished spiraling down and impacted/exploded before ending the match!
  if (hostilesAlive === 0 && hostilesCrashing === 0) {
    matchEnded = true;
    setTimeout(() => {
      if (!gameActive || !matchEnded) return;
      showVictoryScreen();
    }, 1800);
  }
}

function lockClosestTargetToCrosshair() {
  if (!playerPlane) return;
  let best = null, bestErr = Infinity;
  for (const other of planes) {
    if (!other.alive || !isHostile(playerPlane, other)) continue;
    const dist = playerPlane.pos.distanceTo(other.pos);
    if (dist > 2200 || !canVisuallyTarget(playerPlane, other, other.id === lockedTargetId)) continue;
    _v1.copy(other.pos).project(camera);
    if (_v1.z > 1) continue;
    if (other.spec.radarStealth && (Math.abs(_v1.x) > 1 || Math.abs(_v1.y) > 1)) continue;
    const err = Math.hypot(_v1.x, _v1.y);
    if (err < bestErr) { bestErr = err; best = other; }
  }
  lockedTargetId = best ? best.id : null;
}

function isSoloEnemyMode() {
  return gameMode === 'ffa' || gameMode === 'duel';
}
function displaySide(entity) {
  if (!entity) return 'axis';
  if (isSoloEnemyMode()) {
    if (entity.isFlak) return isFlakHostile(entity.fb || entity.side, playerPlane) ? 'axis' : 'allied';
    return entity.isPlayer ? 'allied' : 'axis';
  }
  return entity.side;
}
function isHostile(a, b) {
  if (!a || !b || a === b) return false;
  if (gameMode === 'flight') return flight.isHostile(a, b);
  if (gameMode === 'practice') return a.isPlayer && !b.isPlayer;
  if (gameMode === 'duel') return a !== b;
  return gameMode === 'ffa' ? true : (a.side !== b.side);
}

function spawnPlaneInArena(plane) {
  if (gameMode === 'flight') return plane.spawn(new THREE.Vector3(0, 700, 750), 0);
  // In runway duels both pilots launch from opposite main fields.
  if (inputOpts.runwayStart && (plane.isPlayer || gameMode === 'duel')) {
    const homeAF = plane.side === 'allied' ? AIRFIELDS[0] : AIRFIELDS[1];
    // Face local -Z from the threshold.
    const cosA = Math.cos(homeAF.angle), sinA = Math.sin(homeAF.angle);
    const lz = RUNWAY_START;
    const rx = homeAF.x + lz * sinA;
    const rz = homeAF.z + lz * cosA;
    plane.spawn(new THREE.Vector3(rx, homeAF.y + 3.4, rz), homeAF.angle, true);
    if (!plane.isPlayer) plane.airfieldPlan = { af: homeAF, angle: homeAF.angle, phase: 'takeoff' };
    return;
  }

  let pos, heading;
  if (gameMode === 'duel') {
    // Symmetric head-on start over the river valley, distances in metres.
    const duelSeparation = 3000;
    pos = new THREE.Vector3(0, 700, (plane.isPlayer ? 1 : -1) * duelSeparation / 2);
    heading = plane.isPlayer ? 0 : Math.PI;
    plane.spawn(pos, heading);
    return;
  }
  if (gameMode === 'practice') {
    if (plane.isPlayer) {
      // Spawn behind the training circuit facing straight north toward the first target drone
      pos = new THREE.Vector3(0, 630, 1250);
      heading = 0;
    } else {
      const idx = plane.id - 1;
      const ang = (idx / 6) * Math.PI * 2;
      pos = new THREE.Vector3(
        Math.sin(ang) * 700,
        620 + (idx % 3) * 65,
        680 - idx * 240
      );
      heading = 0;
      plane.respawnTimer = 3.0;
    }
    plane.spawn(pos, heading);
    return;
  }
  if (gameMode === 'ffa') {
    const angle = Math.random() * Math.PI * 2;
    const dist = 900 + Math.random() * 2200;
    pos = new THREE.Vector3(
      Math.cos(angle) * dist,
      580 + Math.random() * 720,
      Math.sin(angle) * dist
    );
  } else {
    const isAllied = plane.side === 'allied';
    // Spread large formations across both main & forward airfields + wider altitude bands to avoid spawn collisions
    const base = isAllied
      ? (plane.id % 2 === 0 ? AIRFIELDS[0] : AIRFIELDS[2])
      : (plane.id % 2 === 0 ? AIRFIELDS[1] : AIRFIELDS[3]);
    const angle = (plane.id * 1.37) + Math.random() * 0.4;
    const dist = 160 + (plane.id % 5) * 140 + Math.random() * 120;
    pos = new THREE.Vector3(
      base.x + Math.cos(angle) * dist,
      580 + (plane.id % 6) * 110 + Math.random() * 90,
      base.z + Math.sin(angle) * dist
    );
  }
  // Forward is local -Z. Team formations face the river; keep FFA's outward start.
  heading = gameMode === 'team' ? Math.atan2(pos.x, pos.z) : Math.atan2(-pos.x, -pos.z);
  plane.spawn(pos, heading);
}

// Gate rare prototypes once per roster, preserving normal rotation and strike slots.
function aiPool(pool, random = Math.random) {
  return pool.filter(s => s.aiWeight == null || random() < s.aiWeight);
}

// Reserve NPC slots even for a four-plane squadron. Cycle the eligible
// national fleet separately so specialists never replace the whole escort.
function teamRoster(pool, count) {
  const strike = pool.filter(s => s.groundAttack);
  const slots = strike.length ? Math.max(1, Math.round(count / 5)) : 0;
  const offset = Math.floor(Math.random() * strike.length);
  // Draw rotation before rare entries so normal seeded rosters stay stable.
  const rotation = Math.random();
  const fighters = aiPool(pool.filter(s => !s.groundAttack));
  const fighterOffset = Math.floor(rotation * fighters.length);
  return Array.from({ length: count }, (_, i) =>
    i < count - slots ? fighters[(i + fighterOffset) % fighters.length] : strike[(i + offset) % strike.length]);
}

function createPlayerAircraft(spec) {
  const nick = typeof pilotID !== 'undefined' ? pilotID.nickname : '';
  const markings = typeof loadAircraftMarkings === 'function' ? playerMarkings(spec.id) : null;
  const plane = new Aircraft(0, spec, true, nick || `${L().you} (${spec.name})`, markings);
  plane.syncVictoryMarks();
  document.getElementById('hud-plane-name').textContent = spec.name.toUpperCase();
  sound.setAircraft(spec.id);
  return plane;
}

async function startArena() {
  const mode = document.getElementById('opt-mode').value;
  if (mode === 'flight' && !canFlyAircraft(selectedSpecId)) return;
  if (!canFlyAircraft(selectedSpecId, pilotID.pub)) {
    pilotID.openDialog();
    return;
  }
  let invite = mode === 'arena' ? nostrArena.take() : null;
  if (invite instanceof Promise) invite = await invite;
  if (mode === 'arena' && !invite) return;
  if (invite && !canFlyAircraft(selectedSpecId, invite.proof)) return;
  bookGeneration++;
  bookResult = '';
  finishSortie();
  if (gameMode === 'flight') flight.stop();
  llmPilot.benchmark?.abort();
  showPilotDebug = document.getElementById('opt-pilot-debug').checked;
  showAirTraffic = document.getElementById('opt-traffic').checked && document.getElementById('opt-mode').value !== 'practice';
  resetAirfieldStats();
  nextTrafficDisplay = 0;
  if (mode === 'flight' || invite) showAirTraffic = showPilotDebug = false;
  document.getElementById('air-traffic').hidden = !showAirTraffic;
  sound.init();
  sound.updateFlight(0, 0, 0, false);
  // Clean old planes & projectiles
  for (const p of planes) disposeAircraftModel(p.mesh);
  planes = [];
  for (const pr of projectiles) scene.remove(pr.mesh);
  projectiles.length = 0;
  if (typeof clearTrailSegments === 'function') clearTrailSegments();
  if (typeof resetLlmPilotState === 'function') resetLlmPilotState();
  if (typeof clearFlakShells === 'function') clearFlakShells();
  if (typeof resetFlakBatteries === 'function') resetFlakBatteries();

  inputOpts.controlMode = document.getElementById('opt-control').value || inputOpts.controlMode;
  inputOpts.floating = document.getElementById('opt-floating').checked;
  inputOpts.combined = document.getElementById('opt-combined').checked;
  inputOpts.invertPitch = true;
  inputOpts.showMarkers = true;
  inputOpts.infiniteAmmo = document.getElementById('opt-inf-ammo').checked;
  const rwStartEl = document.getElementById('opt-runway-start');
  inputOpts.runwayStart = mode === 'arena' || !!rwStartEl?.checked;
  const ffEl = document.getElementById('opt-friendly-fire');
  inputOpts.friendlyFire = ffEl ? ffEl.checked : true;
  syncFlakMode(mode);
  inputOpts.flakEnabled = flakInitEl.checked;
  gameMode = invite ? 'flight' : mode === 'nations' ? 'team' : mode;
  const aiDiffEl = document.getElementById('opt-ai-diff');
  if (aiDiffEl) {
    aiDifficulty = aiDiffEl.value || 'veteran';
    try { localStorage.setItem('dogfight44_ai_diff', aiDifficulty); } catch (_) {}
  }
  const perSide = parseInt(document.getElementById('opt-bots').value, 10) || 6;

  scores = { allied: 0, axis: 0 };
  practiceStats = { shots: 0, hits: 0 };
  lockedTargetId = null;
  matchEnded = false;
  document.getElementById('killfeed').innerHTML = '';
  clearKillBanner();
  hideLeaderboards();

  const pSpec = AIRCRAFT_SPECS[selectedSpecId];
  // Keep the existing arena slots for bases, radar, AI and friendly fire.
  const opposite = pSpec.side === 'allied' ? 'axis' : 'allied';
  teamNations = mode === 'nations' ? {
    [pSpec.side]: getAircraftNation(selectedSpecId),
    [opposite]: document.getElementById('opt-nation').value
  } : null;
  playerPlane = createPlayerAircraft(pSpec);
  spawnPlaneInArena(playerPlane);
  planes.push(playerPlane);

  const alliedPool = Object.values(AIRCRAFT_SPECS).filter(s => s.side === 'allied');
  const axisPool = Object.values(AIRCRAFT_SPECS).filter(s => s.side === 'axis');
  const allPool = [...alliedPool, ...axisPool];
  const allNames = [...CALLSIGNS_ALLIED, ...CALLSIGNS_AXIS];
  const activeOpPreset = playerPreset(pSpec.id);
  const aiMarkings = createBattleMarkings(gameMode, activeOpPreset, playerPlane);

  let nextId = 1;
  if (gameMode === 'flight') {
    inputOpts.flakEnabled = true;
    inputOpts.infiniteAmmo = false;
    flight.start(invite);
  } else if (gameMode === 'duel') {
    const rivalChoice = document.getElementById('opt-rival').value;
    const rivalPool = aiPool(pSpec.side === 'allied' ? axisPool : alliedPool);
    const rivalSpec = (rivalChoice && rivalChoice !== 'random' && AIRCRAFT_SPECS[rivalChoice])
      ? AIRCRAFT_SPECS[rivalChoice]
      : rivalPool[Math.floor(Math.random() * rivalPool.length)];
    const rivalName = (rivalSpec.side === 'axis' ? CALLSIGNS_AXIS : CALLSIGNS_ALLIED)[0];
    const ai = new Aircraft(nextId++, rivalSpec, false, rivalName, aiMarkings(rivalSpec));
    // A manually selected rival can fly the same aircraft as the player.
    if (inputOpts.runwayStart) ai.side = opposite;
    setPilotProfile(ai, pilotPersonality);
    spawnPlaneInArena(ai);
    planes.push(ai);
    lockedTargetId = canVisuallyTarget(playerPlane, ai) ? ai.id : null;
  } else if (gameMode === 'practice') {
    const labels = L().practiceLabels;
    for (let i = 0; i < 6; i++) {
      const sp = allPool[i % allPool.length];
      const ai = new Aircraft(nextId++, sp, false, labels[i], aiMarkings(sp));
      spawnPlaneInArena(ai);
      planes.push(ai);
    }
  } else if (gameMode === 'ffa') {
    inputOpts.flakEnabled = false;
    const totalBots = perSide * 2 - 1;
    const roster = aiPool(allPool);
    const offset = Math.floor(Math.random() * roster.length);
    for (let i = 0; i < totalBots; i++) {
      const sp = roster[(i + offset) % roster.length];
      const ai = new Aircraft(nextId++, sp, false, allNames[i % allNames.length], aiMarkings(sp));
      assignBattlePilot(ai);
      spawnPlaneInArena(ai);
      planes.push(ai);
    }
  } else {
    for (const side of ['allied', 'axis']) {
      const pool = teamNations ? nationalFleets[teamNations[side]]
        : (side === 'allied' ? alliedPool : axisPool);
      const names = side === 'allied' ? CALLSIGNS_ALLIED : CALLSIGNS_AXIS;
      const count = perSide - (pSpec.side === side ? 1 : 0);
      const roster = teamRoster(pool, count);
      for (let i = 0; i < count; i++) {
        const ai = new Aircraft(nextId++, roster[i], false, names[i % names.length], aiMarkings(roster[i]));
        ai.side = side;
        assignBattlePilot(ai);
        spawnPlaneInArena(ai);
        planes.push(ai);
      }
    }
  }
  updateScoreUI();

  document.getElementById('menu-overlay').style.display = 'none';
  document.getElementById('death-overlay').style.display = 'none';
  document.getElementById('pause-overlay').style.display = 'none';
  document.getElementById('hud').style.display = 'block';
  document.getElementById('markers-layer').style.display = inputOpts.showMarkers ? 'block' : 'none';
  const leadSvg = document.getElementById('lead-svg');
  if (leadSvg) leadSvg.style.display = inputOpts.showMarkers ? 'block' : 'none';
  resetMouseInputs();
  smoothPitch = 0; smoothRoll = 0; smoothYaw = 0;
  resetTouchInputs();
  if (inputOpts.controlMode === 'gyro') requestGyroPermission();
  const mgBtn = document.getElementById('btn-fire-mg');
  const cnBtn = document.getElementById('btn-fire-cn');
  if (mgBtn) mgBtn.classList.toggle('unavailable', !(pSpec.mgAmmo > 0));
  if (cnBtn) cnBtn.classList.toggle('unavailable', !(pSpec.cannonAmmo > 0));
  paused = false;
  gameActive = true;
  requestMouseCapture();
  if (gameMode !== 'flight') {
    resetSoloClock();
    beginSortie(isRankedSortie());
  }
  updateCameraVisibility();
  updateMouseJoyVisibility();
}

function togglePause() {
  if (!gameActive) return;
  paused = !paused;
  if (!paused && gameMode !== 'flight') resetSoloClock();
  if (typeof arenaRadio !== 'undefined' && arenaRadio) arenaRadio.close();
  mouseDownL = false; mouseDownR = false;
  resetTouchInputs();
  const hostGuard = gameMode === 'flight' && flight.isHostWithGuests;
  document.getElementById('btn-pause-hangar').textContent = hostGuard ? L().btnCloseArena : L().btnToHangar;
  document.getElementById('pause-overlay').style.display = paused ? 'flex' : 'none';
  if (paused) {
    releaseMouseCapture();
    logbook.save();
    renderLeaderboard('pause-leaderboard', { limit: 10, onlyScorers: false });
    sound.updateFlight(0, 0, 0, false);
  } else {
    requestMouseCapture();
  }
}

function syncRespawnPlanePicker(show) {
  const wrap = document.getElementById('respawn-plane-wrap');
  const select = document.getElementById('respawn-plane');
  const label = document.getElementById('respawn-plane-label');
  if (!wrap || !select) return;
  wrap.hidden = !show;
  if (!show || !playerPlane) return;
  if (label) label.textContent = L().respawnPlane;
  const nations = L().nations;
  select.replaceChildren(...Object.entries(nationalFleets).map(([key, fleet]) => {
    const group = document.createElement('optgroup');
    group.label = nations[key];
    group.append(...fleet.filter(s => canFlyAircraft(s.id, arenaFlight.verifiedPilot))
      .map(s => new Option(s.name, s.id)));
    return group;
  }));
  select.onchange = () => select.blur();
  select.value = playerPlane.spec.id;
}

function respawnPlayer() {
  if (!playerPlane) return;
  if (gameMode === 'flight') {
    const nextSpec = document.getElementById('respawn-plane')?.value;
    if (!flight.respawn(nextSpec)) return openHangar();
    selectedSpecId = playerPlane.spec.id;
    updateScoreUI();
  } else {
    if (!canFlyAircraft(playerPlane.spec.id, pilotID.pub)) return openHangar();
    spawnPlaneInArena(playerPlane);
  }
  if (gameMode !== 'flight') resetSoloClock();
  beginSortie(isRankedSortie);
  syncRespawnPlanePicker(false);
  blackoutLevel = 0;
  resetMouseInputs();
  smoothPitch = 0; smoothRoll = 0; smoothYaw = 0;
  resetTouchInputs();
  paused = false;
  document.getElementById('death-overlay').style.display = 'none';
  document.getElementById('pause-overlay').style.display = 'none';
  gameActive = true;
  requestMouseCapture();
  updateCameraVisibility();
  updateMouseJoyVisibility();
}

function openHangar() {
  releaseMouseCapture();
  finishSortie();
  if (typeof arenaRadio !== 'undefined' && arenaRadio) arenaRadio.close();
  const rank = logbook.summary().rank;
  if (rank > lastRank) bookButton.textContent = `★ ${L().hangar.bookRanks[rank]}`;
  else if (rank < lastRank) bookButton.textContent = `↓ ${L().hangar.bookRanks[rank]}`;
  else bookButton.textContent = L().hangar.bookTitle;
  if (gameMode === 'flight') flight.stop();
  document.getElementById('arena-notices').replaceChildren();
  gameActive = false;
  paused = false;
  resetTouchInputs();
  sound.updateFlight(0, 0, 0, false);
  sound.wilhelm?.pause();
  sound.tireScreech?.pause();
  document.getElementById('death-overlay').style.display = 'none';
  document.getElementById('pause-overlay').style.display = 'none';
  document.getElementById('hud').style.display = 'none';
  clearKillBanner();
  hideLeaderboards();
  document.getElementById('menu-overlay').style.display = 'flex';
  showCareerOffer();
  if (pendingMarkPreview) {
    pendingMarkPreview = false;
    updateAircraftPreview();
  }
  refreshCareer();
  autoSyncBook();
  if (_hangarViewer) _hangarViewer.scheduleRender();
  if (document.getElementById('opt-mode').value === 'arena') nostrArena.sync(true);
  updateMouseJoyVisibility();
}

function showDeathScreen(reason) {
  releaseMouseCapture();
  finishSortie(true);
  if (typeof arenaRadio !== 'undefined' && arenaRadio) arenaRadio.close();
  renderAirTraffic(true);
  clearKillBanner();
  renderLeaderboard('match-leaderboard', { limit: 10, onlyScorers: false });
  gameActive = false;
  resetTouchInputs();
  matchEnded = gameMode !== 'practice' && gameMode !== 'flight';
  const titleEl = document.getElementById('death-title');
  titleEl.textContent = L().deathTitle;
  titleEl.style.color = '#ff6b5e';
  document.getElementById('death-sub').textContent = `${L().deathCause}: ${reason}`;
  document.getElementById('btn-respawn').textContent = matchEnded ? L().btnNewBattle : L().btnRespawn;
  const hostGuard = gameMode === 'flight' && flight.isHostWithGuests;
  document.getElementById('btn-hangar').textContent = hostGuard ? L().btnCloseArena : L().btnHangar;
  syncRespawnPlanePicker(gameMode === 'flight' && flight.ready);
  document.getElementById('death-overlay').style.display = 'flex';
  updateMouseJoyVisibility();
}

function showVictoryScreen() {
  releaseMouseCapture();
  finishSortie();
  updateRankHud(playerPlane);
  if (typeof arenaRadio !== 'undefined' && arenaRadio) arenaRadio.close();
  renderAirTraffic(true);
  clearKillBanner();
  renderLeaderboard('match-leaderboard', { limit: 10, onlyScorers: false });
  syncRespawnPlanePicker(false);
  gameActive = false;
  resetTouchInputs();
  const tr = L();
  const titleEl = document.getElementById('death-title');
  titleEl.textContent = gameMode === 'duel' ? tr.victoryDuel : tr.victoryTitle;
  titleEl.style.color = '#f2dfa8';
  const sub = gameMode === 'duel' ? tr.victoryDuelSub
            : (gameMode === 'ffa' ? tr.victoryFfaSub : tr.victoryTeamSub);
  const myKills = playerPlane ? playerPlane.kills : 0;
  document.getElementById('death-sub').textContent = `${sub} (${tr.hudKills}: ${myKills})`;
  document.getElementById('btn-respawn').textContent = tr.btnNewBattle;
  document.getElementById('death-overlay').style.display = 'flex';
  updateMouseJoyVisibility();
}

function updateCameraVisibility() {
  if (!playerPlane) return;
  const inCockpit = inputOpts.cameraMode === 'cockpit';
  if (playerPlane.cockpit) playerPlane.cockpit.group.visible = inCockpit;
  playerPlane.canopyMesh.visible = !inCockpit;
}

function updateMouseJoyVisibility() {
  const mode = inputOpts.controlMode;
  const ring = document.getElementById('mj-ring');
  const dot = document.getElementById('mj-dot');
  const lbl = document.getElementById('hud-ctrl-mode');
  const touchEl = document.getElementById('touch-controls');
  const hintEl = document.getElementById('controls-hint');
  const isTouch = isTouchControlMode(mode);

  if (lbl) lbl.textContent = L().ctrlShort[mode] || mode;
  ring.style.display = (gameActive && mode === 'mousejoy') ? 'block' : 'none';
  dot.style.display  = (gameActive && (mode === 'mousejoy' || mode === 'mouseaim')) ? 'block' : 'none';
  if (touchEl) touchEl.style.display = (gameActive && isTouch) ? 'block' : 'none';
  if (hintEl) {
    hintEl.style.display = isTouch ? 'none' : 'block';
    const tr = L();
    hintEl.innerHTML = mode === 'gamepad'
      ? tr.controlsHintGamepad()
      : tr.controlsHint(tr.ctrlShort[mode] || mode);
  }
  document.body.classList.toggle('touch-mode', gameActive && isTouch);
  document.body.classList.remove('touch-details');
  document.getElementById('btn-touch-more').setAttribute('aria-expanded', 'false');
  if (touchEl) touchEl.classList.toggle('combined', inputOpts.combined);
  document.body.classList.toggle('gyro-mode', gameActive && mode === 'gyro');

  if (mode === 'mouseaim') {
    dot.style.width = '22px'; dot.style.height = '22px';
    dot.style.marginLeft = '-11px'; dot.style.marginTop = '-11px';
    dot.style.borderColor = 'rgba(255, 255, 255, 0.85)';
    dot.style.background = 'transparent';
  } else {
    dot.style.width = '10px'; dot.style.height = '10px';
    dot.style.marginLeft = '-5px'; dot.style.marginTop = '-5px';
    dot.style.borderColor = 'rgba(255, 220, 120, 0.85)';
    dot.style.background = 'rgba(255, 200, 80, 0.25)';
  }
}

function updateScoreUI() {
  if (gameMode === 'flight') return flight.display();
  const left = document.getElementById('hud-score-left');
  const right = document.getElementById('hud-score-right');
  const tr = L();
  if (gameMode === 'duel') {
    const myKills = playerPlane ? playerPlane.kills : 0;
    const rival = planes[1];
    const rivalKills = rival ? rival.kills : 0;
    const rivalLbl = rival ? shortAircraftType(rival.spec.name).toUpperCase() : 'ACE';
    left.innerHTML = `${tr.you} <span id="sc-allied">${myKills}</span>`;
    right.innerHTML = `${rivalLbl} <span id="sc-axis">${rivalKills}</span>`;
  } else if (gameMode === 'practice') {
    const myKills = playerPlane ? playerPlane.kills : 0;
    const acc = practiceStats.shots > 0 ? Math.min(100, Math.round((practiceStats.hits / practiceStats.shots) * 100)) : 0;
    left.innerHTML = `${tr.hudHits} <span id="sc-allied">${practiceStats.hits}</span> (${acc}%)`;
    right.innerHTML = `${tr.hudKills} <span id="sc-axis">${myKills}</span> · ${tr.hudInfAmmo}`;
  } else if (gameMode === 'ffa') {
    const myKills = playerPlane ? playerPlane.kills : 0;
    let aliveCount = 0;
    for (const p of planes) if (p.alive) aliveCount++;
    left.innerHTML = `${tr.hudKills} <span id="sc-allied">${myKills}</span>`;
    right.innerHTML = `${tr.hudRemaining} <span id="sc-axis">${aliveCount}/${planes.length}</span>`;
  } else {
    let aAlive = 0, aTotal = 0, xAlive = 0, xTotal = 0;
    for (const p of planes) {
      if (p.side === 'allied') { aTotal++; if (p.alive) aAlive++; }
      else { xTotal++; if (p.alive) xAlive++; }
    }
    const leftName = teamNations ? tr.nations[teamNations.allied] : tr.hudAllies;
    const rightName = teamNations ? tr.nations[teamNations.axis] : tr.hudAxis;
    left.innerHTML = `${leftName} <span id="sc-allied">${aAlive}/${aTotal}</span>`;
    right.innerHTML = `${rightName} <span id="sc-axis">${xAlive}/${xTotal}</span>`;
  }
  renderLeaderboard('leaderboard-hud', { limit: 5, onlyScorers: true });
}

function hideLeaderboards() {
  for (const id of ['leaderboard-hud', 'match-leaderboard', 'pause-leaderboard']) {
    const el = document.getElementById(id);
    if (el) { el.hidden = true; el.innerHTML = ''; }
  }
}

function renderLeaderboard(elId, { limit = 8, onlyScorers = false } = {}) {
  const el = document.getElementById(elId);
  if (!el) return;
  const isMp = gameMode === 'flight';
  if (gameMode !== 'team' && gameMode !== 'ffa' && !isMp) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  if (isMp && (typeof flight === 'undefined' || !flight.ready)) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const ranked = planes.slice().sort((a, b) =>
    (b.kills - a.kills) ||
    ((b.alive ? 1 : 0) - (a.alive ? 1 : 0)) ||
    ((b.isPlayer ? 1 : 0) - (a.isPlayer ? 1 : 0)) ||
    a.callsign.localeCompare(b.callsign)
  );
  const scorers = isMp ? ranked : ranked.filter(p => p.kills > 0);
  if (!isMp && onlyScorers && scorers.length === 0) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.hidden = false;
  el.innerHTML = '';
  const tr = L();
  const title = document.createElement('div');
  title.className = 'lb-title';
  title.textContent = tr.leaderboardTitle;
  el.appendChild(title);

  if (scorers.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'lb-empty';
    empty.textContent = tr.leaderboardEmpty;
    el.appendChild(empty);
    return;
  }

  const shown = scorers.slice(0, limit);
  if (playerPlane && (isMp || playerPlane.kills > 0) && !shown.includes(playerPlane)) {
    shown.push(playerPlane);
  }
  for (const p of shown) {
    const rank = scorers.indexOf(p) + 1;
    const row = document.createElement('div');
    const sideCls = displaySide(p);
    row.className = `lb-row ${sideCls}${p.isPlayer ? ' me' : ''}${p.alive ? '' : ' down'}`;

    const rEl = document.createElement('span');
    rEl.className = `lb-rank${rank <= 3 ? ' r' + rank : ''}`;
    rEl.textContent = `${rank}.`;

    const nEl = document.createElement('span');
    nEl.className = 'lb-name';
    nEl.textContent = `${p.callsign}${p.isPlayer ? ` (${tr.you})` : ''}${p.alive ? '' : ' †'}`;

    const pEl = document.createElement('span');
    pEl.className = 'lb-plane';
    pEl.textContent = shortAircraftType(p.spec.name);

    const kEl = document.createElement('span');
    kEl.className = 'lb-kills';
    kEl.textContent = `${p.kills} ✈`;

    row.append(rEl, nEl, pEl, kEl);
    el.appendChild(row);
  }
}

function addKillFeed(text, side) {
  const kf = document.getElementById('killfeed');
  const el = document.createElement('div');
  el.className = 'kf-item ' + side;
  el.textContent = text;
  kf.prepend(el);
  while (kf.children.length > 5) kf.removeChild(kf.lastChild);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 8000);
}

let killBannerTimer = 0;
function showKillBanner(title, target, detail) {
  const el = document.getElementById('kill-banner');
  if (!el) return;
  document.getElementById('kb-title').textContent = title || '';
  document.getElementById('kb-target').textContent = target || '';
  document.getElementById('kb-detail').textContent = detail || '';
  killBannerTimer = 3.8;
  el.classList.add('visible');
}
function clearKillBanner() {
  killBannerTimer = 0;
  const el = document.getElementById('kill-banner');
  if (el) el.classList.remove('visible');
}

let dmgTimer = 0;
function flashDamage() {
  dmgTimer = 0.25;
  document.getElementById('damage-flash').style.opacity = '0.9';
}
let hitTimer = 0;
const ZONE_COLORS = {
  engine: '#ff6e3a', cockpit: '#ff3b30', wingL: '#ffe078', wingR: '#ffe078', tail: '#ffb84d', fuselage: '#e8e0c8', flak: '#ffaa44', friendlyFire: '#ff3b30'
};
function showHitMarker(zone = 'fuselage') {
  hitTimer = 0.42;
  document.getElementById('hit-marker').style.opacity = '1';
  const toast = document.getElementById('hit-zone-toast');
  toast.textContent = (L().zones && L().zones[zone]) || L().zones.fuselage;
  toast.style.color = ZONE_COLORS[zone] || '#e8e0c8';
  toast.style.opacity = '1';
}

/* Build Plane Selection Cards */
const PLANE_SIDE_KEY = {
  ho229: 'lwJet',
  spitfire: 'raf', hurricane: 'raf', p51: 'usaaf', p47: 'usaaf', corsair: 'usn', yak3: 'vvs', la7: 'vvs', p38: 'usaaf',
  tempest: 'raf', typhoon: 'raf', mosquito: 'raf', meteor: 'raf', hellcat: 'usn', p39: 'usaaf', mig3: 'vvs',
  beaufighter: 'raf', a36: 'usaaf', il2: 'vvs', hs129: 'lw', ki51: 'ija',
  la5fn: 'vvs', yak9t: 'vvs', yak9u: 'vvs', ki61: 'ija', ki44: 'ija', n1k1: 'ijn', ki45: 'ija',
  bf109: 'lw', fw190: 'lw', fw190d9: 'lw', ta152: 'lw', me262: 'lwJet', he162: 'lwJet', zero: 'ijn', ki84: 'ija', me410: 'lw'
};
const PLANE_ARMOR_KEY = {
  ho229: 'light',
  spitfire: 'light', hurricane: 'medium', p51: 'medium', p47: 'veryHeavy', corsair: 'heavy', yak3: 'light', la7: 'heavy', p38: 'heavy',
  tempest: 'heavy', typhoon: 'heavy', mosquito: 'medium', meteor: 'heavy', hellcat: 'heavy', p39: 'medium', mig3: 'medium',
  beaufighter: 'veryHeavy', a36: 'medium', il2: 'veryHeavy', hs129: 'veryHeavy', ki51: 'medium',
  la5fn: 'heavy', yak9t: 'medium', yak9u: 'medium', ki61: 'medium', ki44: 'medium', n1k1: 'medium', ki45: 'heavy',
  bf109: 'medium', fw190: 'heavy', fw190d9: 'heavy', ta152: 'heavy', me262: 'medium', he162: 'light', zero: 'veryLight', ki84: 'medium', me410: 'veryHeavy'
};
let factionFilter = 'all';
let nationFilter = null;
const nationalFleets = { raf: [], usaaf: [], vvs: [], lw: [], jp: [] };
for (const spec of Object.values(AIRCRAFT_SPECS)) {
  nationalFleets[getAircraftNation(spec.id)].push(spec);
}

function syncNationOpponent() {
  const tr = L();
  const own = getAircraftNation(selectedSpecId);
  const select = document.getElementById('opt-nation');
  const previous = select.value;
  document.getElementById('lbl-nations').textContent = `${tr.nations[own]} ${tr.against}`;
  select.replaceChildren();
  for (const key of Object.keys(nationalFleets)) {
    if (key !== own) select.add(new Option(tr.nations[key], key));
  }
  if (previous && previous !== own) select.value = previous;
}

function buildNationFilters() {
  const filters = document.getElementById('nation-filters');
  filters.replaceChildren();
  for (const [key, fleet] of Object.entries(nationalFleets)) {
    const side = fleet[0].side;
    if (factionFilter !== 'all' && side !== factionFilter) continue;
    const button = document.createElement('button');
    button.className = side;
    button.value = key;
    button.textContent = `${L().nations[key]} (${fleet.length})`;
    button.setAttribute('aria-pressed', nationFilter === key);
    button.addEventListener('click', () => {
      nationFilter = nationFilter === key ? null : key;
      buildMenuCards();
      filters.querySelector(`button[value="${key}"]`).focus({ preventScroll: true });
    });
    filters.appendChild(button);
  }
}

let cardsSignedIn = false;
function refreshAircraftAccess() {
  if (cardsSignedIn !== !!pilotID.pub) buildMenuCards();
}

function buildMenuCards() {
  const grid = document.getElementById('plane-grid');
  const tr = L();
  cardsSignedIn = !!pilotID.pub;
  const visible = Object.values(nationalFleets).flat().filter(s =>
    (factionFilter === 'all' || s.side === factionFilter) &&
    (!nationFilter || getAircraftNation(s.id) === nationFilter));
  if (!visible.some(s => s.id === selectedSpecId && canFlyAircraft(s.id, pilotID.pub))) {
    selectedSpecId = visible.find(s => canFlyAircraft(s.id, pilotID.pub)).id;
  }
  grid.innerHTML = '';
  buildNationFilters();
  for (const s of visible) {
    const id = s.id;
    const card = document.createElement('button');
    card.type = 'button';
    card.value = id;
    card.disabled = !canFlyAircraft(id, pilotID.pub);
    if (card.disabled) card.title = tr.arena.aircraftLogin;
    card.setAttribute('aria-pressed', id === selectedSpecId);
    card.className = 'plane-card' + (id === selectedSpecId ? ' selected' : '');
    const sideTxt = tr.nations[getAircraftNation(id)];
    const thumbSrc = (typeof getAircraftThumbnail === 'function') ? getAircraftThumbnail(id) : '';
    const thumbHtml = thumbSrc ? `<img src="${thumbSrc}" alt="" draggable="false">` : '';
    card.innerHTML = `
      ${thumbHtml}
      ${card.disabled ? '<span class="plane-lock">🔒 Nostr</span>' : ''}
      <span class="plane-name">${s.name}</span>
      <span class="plane-side ${s.side}">${sideTxt}</span>
    `;
    card.addEventListener('click', () => {
      selectedSpecId = id;
      for (const item of grid.children) {
        item.classList.toggle('selected', item === card);
        item.setAttribute('aria-pressed', item === card);
      }
      updateAircraftPreview();
    });
    grid.appendChild(card);
  }
  updateAircraftPreview();
}

const comparison = document.getElementById('compare-plane');
comparison.addEventListener('change', updateAircraftPreview);

const markingPresetEl = document.getElementById('marking-preset');
const markingRandomEl = document.getElementById('marking-random');
const markingNoseEl = document.getElementById('marking-nose');
const markingEmblemEl = document.getElementById('marking-emblem');
const markingKillsEl = document.getElementById('marking-kills');
const markingCodeEl = document.getElementById('marking-code');
const markingNameEl = document.getElementById('marking-name');
const markingResetEl = document.getElementById('marking-reset');
const markingActiveTagEl = document.getElementById('markings-active-tag');
const markingsPanel = document.getElementById('markings-panel');
const markingsSummary = markingsPanel.querySelector('summary');
markingsSummary.addEventListener('click', event => {
  if (!pilotID.pub) event.preventDefault();
});

function populateMarkingsOptions() {
  const h = L().hangar;
  if (!markingNoseEl || !h.noseArt) return;
  const fill = (el, ids, labels) => {
    if (!el) return;
    const prev = el.value;
    el.replaceChildren(...ids.map(id => new Option(labels[id] || id, id)));
    if (ids.includes(prev)) el.value = prev;
  };
  fill(markingPresetEl, OPERATION_PRESET_IDS, h.operationPresets || {});
  fill(markingNoseEl, NOSE_ART_IDS, h.noseArt);
  fill(markingEmblemEl, EMBLEM_IDS, h.emblems);
  fill(markingKillsEl, VICTORY_MARK_IDS, h.victoryMarks);
  if (markingPresetEl && typeof loadOperationPreset === 'function') {
    markingPresetEl.value = playerPreset(selectedSpecId);
  }
  if (markingCodeEl) markingCodeEl.placeholder = h.markingsCodePlaceholder || '44';
  if (markingNameEl) markingNameEl.placeholder = h.markingsNamePlaceholder || 'Old Crow';
  if (markingRandomEl) {
    markingRandomEl.title = h.markingsRandom;
    markingRandomEl.setAttribute('aria-label', h.markingsRandom);
  }
  if (markingResetEl) {
    markingResetEl.title = h.markingsReset;
    markingResetEl.setAttribute('aria-label', h.markingsReset);
  }
}

// A signed-in pilot starts on career marks even with an older guest paint scheme.
// Manual overrides last for this login and never replace the guest's choice.
const pilotMarkChoices = new Map();
let paintTimer;
function schedulePaintSync() {
  clearTimeout(paintTimer);
  const book = logbook;
  paintTimer = setTimeout(() => {
    if (book === logbook && book.pending) autoSyncBook();
  }, 1200);
}
let pendingMarkPreview = false;
// Guest choices stay local, separate from each private logbook.
const localLiveries = new Map();
function playerLivery(id) {
  if (logbook.owner) {
    const saved = logbook.paintFor(id)?.liveryId;
    return aircraftLiveries(id).includes(saved) ? saved : 'standard';
  }
  if (!localLiveries.has(id)) {
    let saved;
    try { saved = localStorage.getItem('dogfight44_livery_' + id); } catch {}
    localLiveries.set(id, aircraftLiveries(id).includes(saved) ? saved : 'standard');
  }
  return localLiveries.get(id);
}

// Sources document the identifying pattern, not an exact RGB match. Never
// fetch these pages at startup or include them in the offline asset cache.
const LIVERY_SOURCES = {
  gothaV3: 'https://airandspace.si.edu/explore/researchers/projects/horten-ho-229-v3-preservation/construction',
  wald: 'https://airandspace.si.edu/collection-objects/horten-ho-229-v3/nasm_A19600324000',
  hoNight: 'https://airandspace.si.edu/collection-objects/horten-ho-229-v3/nasm_A19600324000',
  museum: 'https://airandspace.si.edu/multimedia-gallery/image/10017hjpg',
  jv44: 'https://ipmsdeutschland.de/archiv/FirstLook/Eduard/Kits/Fw190D_JV44_DC/Edu_JV44_Platzschutzschwarm.html',
  green9: 'https://verde9.com/en/painting-of-green-9-ta-152-h-1-w-nr-150168/5/',
  jg300: 'https://www.eagle-editions.com/product/eaglecals-77-32-fw-190-a-8s/',
  white3: 'https://armahobbynews.pl/en/blog/2026/03/18/70083-messerschmitt-me-262-a-1a-wnr-500071-history-camouflage-and-final-flight/',
  redArrow: 'https://www.staplesandvine.com/index.php/aircraft/struck-off-charge/struck-off-charge-1-72-scale/heinkel-he-162a-2/',
  blueNose: 'https://www.113wg.ang.af.mil/History/',
  redTails: 'https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/195963/escort-excellence/',
  checker78: 'https://americanairmuseum.com/aircraft/21933',
  apache: 'https://www.joebaugher.com/usaf_fighters/p51_6.html',
  bunker: 'https://ww2db.com/image.php?image_id=24415',
  essex: 'https://making-history.ca/2018/10/30/cv-9-uss-essex-avg-83-march-august-1945/',
  overlord: 'https://www.eduard.com/out/media/R0008.pdf',
  intruder87: 'https://armahobbynews.pl/en/blog/2022/08/13/night-hurricanes-in-the-sun-of-dieppe-70054/',
  recognition: 'https://silverhawkauthor.com/aviation/canadian-warplanes-3-hawker-typhoon/',
  white: 'https://www.iwm.org.uk/collections/item/object/205211785',
  leopard: 'http://www.aviationofjapan.com/2017/02/26-colourful-tonys-and-2-nates-148.html',
  yokosuka: 'http://www.aviationofjapan.com/2021/04/302-ku-collection-from-rising.html',
  normandie: 'https://www.hyperscale.com/2013/reviews/kits/zvezda4814reviewbf_1.htm',
  white27: 'https://massimotessitori.altervista.org/sovietwarplanes/pages/la-7/la-7colors/27kozhedub/27kozhedub.htm',
  moscow: 'https://massimotessitori.altervista.org/sovietwarplanes/pages/mig3/winter.html'
};

function renderLiveries(spec, labels) {
  // Keep the original standard/night IDs for saved and multiplayer paint.
  const labelKey = id => spec.flyingWing ? ({ standard: 'hoStandard', night: 'hoNight' }[id] || id) : id;
  const bar = document.getElementById('liveries');
  const selected = playerLivery(spec.id);
  bar.setAttribute('aria-label', labels.title);
  bar.replaceChildren(...aircraftLiveries(spec.id).map(id => {
    const btn = document.createElement('button');
    const paint = LIVERIES[id];
    const base = paint?.base || '#' + spec.color.toString(16).padStart(6, '0');
    const accent = paint?.nose || (paint?.fin?.startsWith('#') ? paint.fin : paint?.fin ? '#fff' : null);
    const second = accent || paint?.pattern || '#' + (paint?.belly ?? spec.belly).toString(16).padStart(6, '0');
    btn.type = 'button';
    btn.textContent = labels[labelKey(id)];
    const bands = paint?.bands || (paint?.stripes || paint?.wing === 'recognition' ? ['#fff', '#111', '#fff', '#111', '#fff'] : null);
    const swatch = bands ? `linear-gradient(90deg, ${bands.map((colour, i) =>
      `${colour} ${100 * i / bands.length}% ${100 * (i + 1) / bands.length}%`).join(',')})`
      : `linear-gradient(125deg, ${base} 50%, ${second} 50%)`;
    btn.style.setProperty('--swatch', swatch);
    if (labels.notes[labelKey(id)]) btn.title = labels.notes[labelKey(id)];
    btn.setAttribute('aria-pressed', String(id === selected));
    btn.onclick = () => {
      if (selected === id) return;
      if (logbook.owner) {
        savePlayerMarkings(playerMarkings(spec.id), playerPreset(spec.id), id);
      } else {
        localLiveries.set(spec.id, id);
        try { localStorage.setItem('dogfight44_livery_' + spec.id, id); } catch {}
      }
      updateAircraftPreview();
      bar.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    };
    return btn;
  }));
  const key = labelKey(selected);
  if (labels.notes[key]) {
    const note = document.createElement('small');
    note.setAttribute('role', 'status');
    const source = document.createElement('a');
    source.textContent = labels.history + ' ↗';
    source.href = LIVERY_SOURCES[key];
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    note.append(source, ` · ${labels.notes[key]}`, pilotID.pub ? ` ${labels.custom}` : '');
    bar.append(note);
  }
}

function playerMarkings(specId) {
  const livery = playerLivery(specId);
  if (!pilotID.pub) return normalizeAircraftMarkings({ liveryId: livery });
  const saved = logbook.paintFor(specId);
  const m = saved ? normalizeAircraftMarkings(saved) : loadAircraftMarkings(specId, pilotID.pub);
  if (livery !== 'standard') m.liveryId = livery;
  else delete m.liveryId;
  if (pilotID.bookOwner) m.kills = pilotMarkChoices.get(specId) ?? 'auto';
  return m;
}
function playerPreset(specId) {
  if (!pilotID.pub) return 'custom';
  if (!logbook.owner) return loadOperationPreset(pilotID.pub);
  const preset = logbook.paintFor(specId)?.preset;
  return OPERATION_PRESET_IDS.includes(preset) ? preset : 'custom';
}
function savePlayerMarkings(markings, preset = 'custom', liveryId = playerLivery(selectedSpecId)) {
  if (!pilotID.pub) return;
  if (logbook.owner) {
    try {
      logbook.setPaint(selectedSpecId, normalizeAircraftMarkings({ ...markings, liveryId }), preset);
      if (!syncingBook) bookResult = '';
      if (logbook.autoSync) schedulePaintSync();
    } catch { bookResult = 'bookError'; }
    refreshCareer();
    return;
  }
  saveAircraftMarkings(selectedSpecId, markings, pilotID.pub);
}

function syncMarkingsControls(specId) {
  if (!markingNoseEl || typeof loadAircraftMarkings !== 'function') return normalizeAircraftMarkings(null);
  const locked = !pilotID.pub;
  markingsPanel.classList.toggle('locked', locked);
  markingsSummary.setAttribute('aria-disabled', String(locked));
  markingsSummary.tabIndex = locked ? -1 : 0;
  document.getElementById('markings-fields').disabled = locked;
  if (locked) markingsPanel.open = false;
  const m = playerMarkings(specId);
  const preset = playerPreset(specId);
  if (markingPresetEl) markingPresetEl.value = preset;
  markingNoseEl.value = m.noseArt;
  markingEmblemEl.value = m.emblem;
  markingKillsEl.value = m.kills;
  if (markingCodeEl && markingCodeEl.value !== m.code) markingCodeEl.value = m.code;
  if (markingNameEl && (locked || document.activeElement !== markingNameEl) && markingNameEl.value !== m.name) {
    markingNameEl.value = m.name;
  }
  if (markingActiveTagEl) {
    const h = L().hangar;
    const parts = [];
    if (preset !== 'custom') parts.push(h.operationPresets?.[preset] || preset);
    if (m.noseArt !== 'none') parts.push(h.noseArt?.[m.noseArt] || m.noseArt);
    if (m.emblem !== 'none') parts.push(h.emblems?.[m.emblem] || m.emblem);
    if (m.kills !== 'none') parts.push(h.victoryMarks?.[m.kills] || m.kills);
    if (m.code) parts.push(m.code);
    if (m.name) parts.push(`„${m.name}“`);
    markingActiveTagEl.textContent = locked ? '🔒 Nostr' : parts.join(' · ');
  }
  return m;
}

function onMarkingsChange(event) {
  if (!pilotID.pub || !markingNoseEl || typeof saveAircraftMarkings !== 'function') return;
  if (pilotID.bookOwner && event?.target === markingKillsEl) {
    pilotMarkChoices.set(selectedSpecId, markingKillsEl.value);
    updateAircraftPreview();
    return;
  }
  const cleanCode = sanitizeTacticalCode(markingCodeEl?.value || '');
  if (markingCodeEl && markingCodeEl.value !== cleanCode) markingCodeEl.value = cleanCode;
  const cleanName = sanitizeAircraftName(markingNameEl?.value || '');
  savePlayerMarkings({
    noseArt: markingNoseEl.value,
    emblem: markingEmblemEl.value,
    kills: markingKillsEl.value,
    code: cleanCode,
    name: cleanName
  });
  updateAircraftPreview();
}

if (markingPresetEl) {
  markingPresetEl.addEventListener('change', () => {
    if (!pilotID.pub) return;
    const preset = logbook.owner ? markingPresetEl.value : saveOperationPreset(markingPresetEl.value, pilotID.pub);
    const presetMarkings = getOperationPresetMarkings(preset, selectedSpecId);
    if (presetMarkings) {
      savePlayerMarkings(presetMarkings, preset);
      if (markingNameEl) markingNameEl.value = presetMarkings.name;
    } else if (logbook.owner) savePlayerMarkings(playerMarkings(selectedSpecId));
    updateAircraftPreview();
  });
}
if (markingRandomEl) {
  markingRandomEl.addEventListener('click', () => {
    if (!pilotID.pub) return;
    const preset = playerPreset(selectedSpecId);
    const next = randomNationalMarkings(selectedSpecId, Math.random, true, preset);
    next.kills = markingKillsEl.value;
    savePlayerMarkings(next, preset);
    if (markingNameEl) markingNameEl.value = next.name;
    updateAircraftPreview();
  });
}
for (const el of [markingNoseEl, markingEmblemEl, markingKillsEl]) {
  if (el) el.addEventListener('change', onMarkingsChange);
}
if (markingCodeEl) markingCodeEl.addEventListener('input', onMarkingsChange);
if (markingNameEl) markingNameEl.addEventListener('input', onMarkingsChange);
if (markingResetEl) {
  markingResetEl.addEventListener('click', () => {
    if (!pilotID.pub) return;
    if (!logbook.owner) saveOperationPreset('custom', pilotID.pub);
    pilotMarkChoices.delete(selectedSpecId);
    savePlayerMarkings(null);
    if (markingNameEl) markingNameEl.value = '';
    updateAircraftPreview();
  });
}
for (const [id, step] of [['plane-prev', -1], ['plane-next', 1]]) {
  document.getElementById(id).addEventListener('click', () => {
    const grid = document.getElementById('plane-grid');
    const cards = [...grid.children].filter(card => !card.disabled);
    const index = cards.findIndex(card => card.classList.contains('selected'));
    if (index < 0) return;
    const card = cards[(index + step + cards.length) % cards.length];
    card.click();
    if (grid.scrollWidth > grid.clientWidth) {
      grid.scrollLeft += card.getBoundingClientRect().left - grid.getBoundingClientRect().left
        - (grid.clientWidth - card.offsetWidth) / 2;
    }
  });
}

function updateHangarBrief() {
  const tr = L().hangar;
  const full = L();
  const mode = document.getElementById('opt-mode');
  const aiDiffSel = document.getElementById('opt-ai-diff');
  const isDuel = mode.value === 'duel';
  if (aiDiffSel?.options[3]) {
    aiDiffSel.options[3].textContent = isDuel ? full.aiLegendRanked : full.aiLegend;
  }
  const baseBrief = tr.briefs[mode.value] || '';
  const duelNote = isDuel
    ? ` ${(aiDiffSel ? aiDiffSel.value : aiDifficulty) === 'legend' ? full.duelRankedActive : full.duelRankedHint}`
    : '';
  document.getElementById('mission-brief').textContent = baseBrief + duelNote;
  const needsLogin = !canFlyAircraft(selectedSpecId, pilotID.pub);
  if (mode.value !== 'arena') {
    const lanLocked = mode.value === 'flight' && !canFlyAircraft(selectedSpecId);
    const launch = document.getElementById('btn-launch');
    launch.disabled = lanLocked;
    launch.textContent = needsLogin && !lanLocked ? full.arena.aircraftSignIn : full.btnLaunch;
    if (lanLocked || needsLogin) document.getElementById('mission-brief').textContent =
      lanLocked ? full.arena.aircraftLan : full.arena.aircraftLogin;
  }
  document.getElementById('launch-aircraft').textContent = AIRCRAFT_SPECS[selectedSpecId].name;
  document.getElementById('arena-aircraft').textContent = AIRCRAFT_SPECS[selectedSpecId].name +
    (mode.value === 'arena' && needsLogin ? ` · ${full.arena.aircraftLogin}` : '');
  const runway = mode.value === 'arena' || (mode.value !== 'flight' && document.getElementById('opt-runway-start').checked);
  const start = runway ? tr.runwayStart : tr.airStart;
  const pilotName = typeof pilotID !== 'undefined' ? (pilotID.label || pilotID.nickname) : '';
  const pilot = mode.value === 'arena' && pilotName ? ` · ${pilotName}` : '';
  document.getElementById('launch-mission').textContent = `${mode.selectedOptions[0].textContent} · ${start}${pilot}`;
}

let _hangarViewer = null;
let _hangarViewerFailed = false;

function getHangarViewer() {
  if (_hangarViewerFailed || typeof THREE === 'undefined' || typeof buildAircraftMesh !== 'function') return null;
  if (_hangarViewer) return _hangarViewer;
  try {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement;
    canvas.className = 'aircraft-canvas';

    const vScene = new THREE.Scene();
    vScene.add(new THREE.HemisphereLight(0xdceeff, 0x364034, 1.25));
    const keyLight = new THREE.DirectionalLight(0xfff5dc, 1.65);
    keyLight.position.set(14, 18, -14);
    vScene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x88b6ff, 0.65);
    rimLight.position.set(-14, 8, 12);
    vScene.add(rimLight);

    const vCam = new THREE.PerspectiveCamera(32, 2, 0.5, 140);
    const defDir = new THREE.Vector3(0.88, 0.38, -0.78).normalize();
    let defaultYaw = Math.atan2(defDir.x, defDir.z);
    let defaultPitch = Math.asin(defDir.y);

    const box = new THREE.Box3();
    const sphere = new THREE.Sphere();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const quat = new THREE.Quaternion();
    const offset = new THREE.Vector3();
    const up = new THREE.Vector3();

    const state = {
      canvas,
      currentId: null,
      spec: null,
      meshRoot: null,
      propGroup: null,
      gunfire: null,
      firing: true,
      center: new THREE.Vector3(),
      radius: 6.0,
      yaw: defaultYaw,
      targetYaw: defaultYaw,
      pitch: defaultPitch,
      targetPitch: defaultPitch,
      dragging: false,
      ptrId: null,
      lastX: 0,
      lastY: 0,
      lastW: 0,
      lastH: 0,
      rafId: 0,
      lastFrame: 0
    };

    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) return false;
      if (w !== state.lastW || h !== state.lastH) {
        state.lastW = w;
        state.lastH = h;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h, false);
        vCam.aspect = w / h;
        vCam.updateProjectionMatrix();
      }
      return true;
    };

    const renderFrame = (now) => {
      state.rafId = 0;
      if (!canvas.isConnected || gameActive) { state.lastFrame = 0; return; }
      if (!resize()) return;
      const dt = state.lastFrame ? Math.min(0.05, Math.max(0.001, (now - state.lastFrame) / 1000)) : 0.016;
      state.lastFrame = now;
      const alpha = Math.min(1, dt * (state.dragging ? 24 : 12));
      state.yaw += (state.targetYaw - state.yaw) * alpha;
      state.pitch += (state.targetPitch - state.pitch) * alpha;
      const settled = Math.abs(state.targetYaw - state.yaw) < 0.0008 && Math.abs(state.targetPitch - state.pitch) < 0.0008;
      if (settled) {
        state.yaw = state.targetYaw;
        state.pitch = state.targetPitch;
      }

      // Reuse scheduled viewer frames; a stationary preview needs no idle loop.
      if (state.jetPlumes?.length) {
        for (const jet of state.jetPlumes) updateJetExhaust(jet, state.firing ? 1 : 0, 1, dt);
      } else if (state.firing && state.propGroup) {
        const spinStep = dt * 28;
        if (state.propGroup.userData && state.propGroup.userData.twinProps) {
          state.propGroup.userData.twinProps[0].rotation.z += spinStep;
          state.propGroup.userData.twinProps[1].rotation.z += state.spec?.twinBoom ? -spinStep : spinStep;
        } else {
          state.propGroup.rotation.z += spinStep;
        }
        const discs = state.propGroup.userData?.blurDiscs;
        if (discs) for (const d of discs) d.material.opacity = 0.28;
      } else if (state.propGroup?.userData?.blurDiscs) {
        for (const d of state.propGroup.userData.blurDiscs) d.material.opacity = 0;
      }
      if (state.gunfire) state.gunfire.update(dt, state.firing);

      const aspect = vCam.aspect || 2;
      const dist = Math.max(7.8, state.radius * 1.78 / Math.min(1, aspect * 0.62));
      euler.set(-state.pitch, state.yaw, 0, 'YXZ');
      quat.setFromEuler(euler);
      offset.set(0, 0, 1).applyQuaternion(quat);
      up.set(0, 1, 0).applyQuaternion(quat);
      if (state.inspectMarks && state.mark?.visible) {
        const distance = Math.max(2.2, 3.5 / aspect);
        vCam.position.copy(state.mark.position).addScaledVector(offset.set(1, 0.42, 0), distance);
        vCam.up.set(0, 1, 0);
        vCam.lookAt(state.mark.position);
      } else {
        vCam.position.copy(state.center).addScaledVector(offset, dist);
        vCam.up.copy(up);
        vCam.lookAt(state.center);
      }
      renderer.render(vScene, vCam);

      if (!settled || state.firing) state.rafId = requestAnimationFrame(renderFrame);
      else state.lastFrame = 0;
    };

    const scheduleRender = () => {
      if (!state.rafId) state.rafId = requestAnimationFrame(renderFrame);
    };

    const inspectMarks = enabled => {
      state.inspectMarks = !!(enabled && state.mark?.visible);
      state.markButton?.setAttribute('aria-pressed', String(state.inspectMarks));
      scheduleRender();
    };
    const showVictories = count => {
      state.setVictoryCount?.(count);
      if (!state.markButton) return;
      state.markButton.hidden = !state.mark?.visible;
      state.markButton.textContent = `★ ${count}`;
      state.markButton.setAttribute('aria-label', `${L().hangar.inspectMarks}: ${count}`);
      if (state.markButton.hidden) inspectMarks(false);
    };
    const resetView = () => {
      inspectMarks(false);
      state.yaw = defaultYaw + normalizeAngleRad(state.yaw - defaultYaw);
      state.pitch = defaultPitch + normalizeAngleRad(state.pitch - defaultPitch);
      state.targetYaw = defaultYaw;
      state.targetPitch = defaultPitch;
      scheduleRender();
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (state.inspectMarks) inspectMarks(false);
      state.dragging = true;
      state.ptrId = e.pointerId;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('dragging');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!state.dragging || e.pointerId !== state.ptrId) return;
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.targetYaw -= dx * 0.011;
      state.targetPitch += dy * 0.011;
      scheduleRender();
    });
    const endDrag = (e) => {
      if (e.pointerId !== state.ptrId) return;
      state.dragging = false;
      state.ptrId = null;
      canvas.classList.remove('dragging');
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('lostpointercapture', endDrag);
    canvas.addEventListener('dblclick', resetView);
    canvas.addEventListener('wheel', (e) => {
      if (!(e.altKey || keys['AltLeft'] || keys['AltRight'])) return;
      e.preventDefault();
      if (e.deltaY < 0) state.targetYaw += CHASE_LOOK_STEP;
      else if (e.deltaY > 0) state.targetPitch += CHASE_LOOK_STEP;
      scheduleRender();
    }, { passive: false });
    window.addEventListener('resize', () => {
      if (canvas.isConnected && !gameActive) scheduleRender();
    });

    _hangarViewer = {
      mount(container, id, markings = null) {
        const mKey = `${id}::${typeof markingsKey === 'function' ? markingsKey(markings) : ''}`;
        if (state.currentKey !== mKey) {
          if (state.meshRoot) disposeAircraftModel(state.meshRoot);
          if (state.gunfire) vScene.remove(state.gunfire.group);
          const spec = AIRCRAFT_SPECS[id];
          // A shallow side view hides the far half of the swept wing.
          // Preserve the inspection angle when switching between finishes.
          if (!!spec.flyingWing !== !!state.spec?.flyingWing) {
            const view = spec.flyingWing ? hortenHangarView() : defDir;
            defaultYaw = Math.atan2(view.x, view.z);
            defaultPitch = Math.asin(view.y);
            state.yaw = state.targetYaw = defaultYaw;
            state.pitch = state.targetPitch = defaultPitch;
          }
          const built = buildAircraftMesh(spec, markings);
          state.setVictoryCount = built.setVictoryCount;
          state.mark = built.root.getObjectByName('victory-right');
          state.inspectMarks = false;
          state.spec = spec;
          state.meshRoot = built.root;
          state.propGroup = built.propGroup;
          state.jetPlumes = built.jetPlumes;
          state.currentId = id;
          state.currentKey = mKey;
          vScene.add(built.root);
          box.setFromObject(built.root);
          box.getBoundingSphere(sphere);
          state.center.copy(sphere.center);
          state.radius = Math.max(3.5, sphere.radius);
          if (typeof createHangarGunfireEffect === 'function') {
            state.gunfire = createHangarGunfireEffect(spec, built.gunMuzzles || [], { animated: true });
            vScene.add(state.gunfire.group);
            if (state.firing) state.gunfire.seedInitialBurst();
          } else {
            state.gunfire = null;
          }
        }
        state.markButton = container.querySelector('#aircraft-marks');
        state.markButton.onclick = () => inspectMarks(!state.inspectMarks);
        state.markButton.setAttribute('aria-pressed', String(!!state.inspectMarks));
        showVictories(logbook.summary().totals.rankKills);
        container.prepend(canvas);
        state.lastW = 0;
        state.lastH = 0;
        scheduleRender();
      },
      resetView,
      refreshKills(victories) {
        showVictories(victories);
        scheduleRender();
      },
      toggleFire() {
        state.firing = !state.firing;
        if (state.gunfire) {
          if (state.firing) state.gunfire.seedInitialBurst();
          else state.gunfire.clearAll();
        }
        scheduleRender();
        return state.firing;
      },
      isFiring: () => state.firing,
      scheduleRender
    };
    return _hangarViewer;
  } catch (_) {
    _hangarViewerFailed = true;
    return null;
  }
}

function updateAircraftPreview() {
  syncNationOpponent();
  const id = selectedSpecId;
  const s = AIRCRAFT_SPECS[id];
  const tr = L();
  const viewer = getHangarViewer();
  const src = viewer ? '' : getAircraftThumbnail(id);
  const cards = [...document.getElementById('plane-grid').children];
  const index = cards.findIndex(card => card.classList.contains('selected'));
  document.getElementById('fleet-count').textContent = `${index + 1} / ${cards.length}`;
  const reference = AIRCRAFT_SPECS[comparison.value];
  document.getElementById('comparison-note').textContent = reference ? tr.hangar.points : '';
  const stats = [
    [tr.statSpeed, 'speed'], [tr.statTurn, 'turn'],
    [tr.statClimb, 'climb'], [tr.statFire, 'fire'],
    [`${tr.statArmor} (${tr.armor[PLANE_ARMOR_KEY[id]] || s.armorLabel})`, 'armor']
  ];
  document.getElementById('aircraft-preview').innerHTML = `
    <div class="aircraft-view">
      <span class="style-badge">${s.multirole ? tr.multirole + ' · ' : ''}${s.groundAttack ? tr.strikeRole : tr.combatStyles[PILOT_STYLES[id]]}</span>
      <div class="plane-side ${s.side}">${tr.sides[PLANE_SIDE_KEY[id]] || s.sideLabel}</div>
      <h2>${s.name}</h2>
      ${viewer ? `<div class="aircraft-stage" id="aircraft-stage">
        <div class="aircraft-orbit-bar">
          <button type="button" class="aircraft-orbit-reset" id="aircraft-marks" title="${tr.hangar.inspectMarks}" hidden></button>
          <button type="button" class="aircraft-fire-toggle" id="aircraft-fire-toggle" aria-pressed="${viewer.isFiring()}" title="${tr.hangar.fireToggle}" aria-label="${tr.hangar.fireToggle}">✦</button>
          <button type="button" class="aircraft-orbit-reset" id="aircraft-orbit-reset" title="${tr.hangar.orbitReset}" aria-label="${tr.hangar.orbitReset}">↺</button>
        </div>
      </div>` : (src ? `<img src="${src}" alt="" draggable="false">` : '')}
      <div class="plane-guns">${tr.guns[id] || s.gunsDesc}${s.rearGun
        ? `<br>${tr.rearLabel}: ${s.rearGun.label.replace(',', currentLang === 'en' ? '.' : ',')} · AUTO` : ''}</div>
      <p class="handling-tip">${tr.handlingTips[id]}<br>${tr.flapTips[s.flaps.type]}</p>
    </div>
    <div class="aircraft-stats">
      <div class="flight-specs">
        <span>${tr.hangar.topSpeed}<strong>${Math.round(s.maxSpeed * 3.6)} km/h</strong></span>
        <span>${tr.hangar.ceiling}<strong>${s.serviceCeiling.toLocaleString(currentLang)} m</strong></span>
      </div>
      ${stats.map(([label, key]) => {
        const value = s.stats[key];
        const diff = reference ? value - reference.stats[key] : 0;
        const delta = reference ? `<span class="stat-delta ${diff > 0 ? 'gain' : diff < 0 ? 'loss' : ''}">${diff > 0 ? '+' : ''}${diff}</span>` : '';
        return `<div class="stat-row"><div class="stat-line"><span>${label}</span><b>${value}${delta}</b></div>
          <div class="stat-bar"><div class="stat-fill" style="width:${value}%"></div></div>
        </div>`;
      }).join('')}
    </div>`;
  const activeMarkings = syncMarkingsControls(id);
  renderLiveries(s, tr.hangar.liveries);
  if (viewer) {
    const stage = document.getElementById('aircraft-stage');
    if (stage) viewer.mount(stage, id, activeMarkings);
    const fireBtn = document.getElementById('aircraft-fire-toggle');
    if (fireBtn) fireBtn.addEventListener('click', () => {
      fireBtn.setAttribute('aria-pressed', String(viewer.toggleFire()));
    });
    const resetBtn = document.getElementById('aircraft-orbit-reset');
    if (resetBtn) resetBtn.addEventListener('click', viewer.resetView);
  }
  updateHangarBrief();
}

function applyLanguage(lang) {
  currentLang = (lang === 'de' || lang === 'en') ? lang : 'en';
  try { localStorage.setItem('dogfight44_lang', currentLang); } catch (_) {}
  document.documentElement.lang = currentLang;
  const tr = L();
  for (const element of document.querySelectorAll('[data-hangar-text]')) {
    element.textContent = tr.hangar[element.dataset.hangarText];
  }
  flightGraphics.refresh();
  // The itch.io build runs on a separate host without the history pages.
  document.getElementById('privacy-link').href = './privacy.html#' + currentLang;
  const itchHost = /(^|\.)itch\.(io|zone)$/i.test(location.hostname);
  document.getElementById('heritage-link').href =
    `${itchHost ? 'https://smartalb.github.io/dogfight-44/' : './'}${currentLang === 'de' ? 'de/' : ''}air-attack/index.html`;
  pilotID.render();
  document.getElementById('opt-llm-model').setAttribute('aria-label', tr.hangar.model);
  document.getElementById('plane-prev').setAttribute('aria-label', tr.hangar.previous);
  document.getElementById('plane-next').setAttribute('aria-label', tr.hangar.next);
  const previousComparison = comparison.value;
  comparison.replaceChildren(new Option(tr.hangar.noCompare, ''),
    ...Object.values(nationalFleets).flat().map(s => new Option(s.name, s.id)));
  comparison.value = previousComparison;
  populateMarkingsOptions();
  syncMarkingsControls(selectedSpecId);

  document.getElementById('lang-de').classList.toggle('active', currentLang === 'de');
  document.getElementById('lang-en').classList.toggle('active', currentLang === 'en');

  document.getElementById('menu-sub').textContent = tr.menuSub;
  document.getElementById('mission-title').textContent = tr.missionTitle;
  document.getElementById('flight-summary').textContent = tr.flightSummary;
  const fleet = Object.values(AIRCRAFT_SPECS);
  for (const [side, label] of [['all', tr.ftabAll], ['allied', tr.ftabAllied], ['axis', tr.ftabAxis]]) {
    const count = side === 'all' ? fleet.length : fleet.filter(s => s.side === side).length;
    document.getElementById('ftab-' + side).textContent = `${label} (${count})`;
  }
  document.getElementById('lbl-opt-inf-ammo').textContent = tr.optInfAmmo;
  const rwLbl = document.getElementById('lbl-opt-runway-start');
  if (rwLbl) rwLbl.textContent = tr.optRunwayStart;
  const ffLbl = document.getElementById('lbl-opt-friendly-fire');
  if (ffLbl) ffLbl.textContent = tr.optFriendlyFire;
  const flakLbl = document.getElementById('lbl-opt-flak');
  if (flakLbl) flakLbl.textContent = tr.optFlak;
  const flakMpLbl = document.getElementById('lbl-opt-flak-mp');
  if (flakMpLbl) flakMpLbl.textContent = tr.optFlak;
  const kmLbl = document.getElementById('lbl-opt-killminer');
  if (kmLbl) kmLbl.textContent = tr.kmLabel;
  const kmHelpEl = document.getElementById('killminer-help');
  if (kmHelpEl) kmHelpEl.innerHTML = tr.kmHelp || '';
  if (typeof updateKillMinerUI === 'function') updateKillMinerUI();
  document.getElementById('lbl-opt-control').textContent = tr.optControl;
  document.getElementById('lbl-opt-pointer-lock').textContent = tr.optPointerLock;
  document.getElementById('lbl-pause-pointer-lock').textContent = tr.optPointerLock;
  document.getElementById('lbl-opt-mode').textContent = tr.optMode;
  document.getElementById('flight-log-label').textContent = tr.flightLog;
  document.getElementById('lbl-opt-rival').textContent = tr.optRival;
  const aiDiffLbl = document.getElementById('lbl-opt-ai-diff');
  if (aiDiffLbl) aiDiffLbl.textContent = tr.optAiDiff;
  const llmLbl = document.getElementById('lbl-opt-llm');
  if (llmLbl) llmLbl.textContent = tr.llmLabel;
  const llmTestBtn = document.getElementById('btn-llm-test');
  if (llmTestBtn) llmTestBtn.textContent = tr.llmTest;
  const llmHelpEl = document.getElementById('llm-help');
  if (llmHelpEl) llmHelpEl.innerHTML = tr.llmHelp || '';
  document.getElementById('lbl-opt-bots').textContent = tr.optBots;

  const rivalSel = document.getElementById('opt-rival');
  const prevRival = rivalSel.value || 'random';
  rivalSel.innerHTML = `<option value="random">${tr.rivalRandom}</option>`;
  for (const id of Object.keys(AIRCRAFT_SPECS)) {
    const sp = AIRCRAFT_SPECS[id];
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = sp.name;
    rivalSel.appendChild(opt);
  }
  rivalSel.value = prevRival;
  updateRivalPreview();

  const ctrlSel = document.getElementById('opt-control');
  ctrlSel.options[0].textContent = tr.ctrlKeyboard;
  ctrlSel.options[1].textContent = tr.ctrlMousejoy;
  ctrlSel.options[2].textContent = tr.ctrlMouseaim;
  if (ctrlSel.options[3]) ctrlSel.options[3].textContent = tr.ctrlTouch;
  if (ctrlSel.options[4]) ctrlSel.options[4].textContent = tr.ctrlGyro;
  if (ctrlSel.options[5]) ctrlSel.options[5].textContent = tr.ctrlGamepad;

  const modeSel = document.getElementById('opt-mode');
  if (typeof nostrArena !== 'undefined') nostrArena.sync(modeSel.value === 'arena');
  for (const option of modeSel.options) {
    option.textContent = tr['mode' + option.value[0].toUpperCase() + option.value.slice(1)];
  }

  const botsSel = document.getElementById('opt-bots');
  botsSel.options[0].textContent = tr.bots4;
  botsSel.options[1].textContent = tr.bots6;
  botsSel.options[2].textContent = tr.bots8;
  if (botsSel.options[3]) botsSel.options[3].textContent = tr.bots12;
  if (botsSel.options[4]) botsSel.options[4].textContent = tr.bots16;
  if (botsSel.options[5]) botsSel.options[5].textContent = tr.bots20;

  const aiDiffSel = document.getElementById('opt-ai-diff');
  document.getElementById('pilot-label').textContent = tr.pilotLabel;
  document.getElementById('debug-label').textContent = tr.debugLabel;
  document.getElementById('traffic-label').textContent = tr.traffic.title;
  const styles = document.getElementById('pilot-style');
  styles.replaceChildren(...Object.entries(tr.profiles).map(([id,label]) => new Option(label,id)));
  styles.value = pilotPersonality;
  if (aiDiffSel) {
    aiDiffSel.options[0].textContent = tr.aiRookie;
    aiDiffSel.options[1].textContent = tr.aiVeteran;
    aiDiffSel.options[2].textContent = tr.aiAce;
    aiDiffSel.options[3].textContent = modeSel.value === 'duel' ? tr.aiLegendRanked : tr.aiLegend;
    aiDiffSel.value = aiDifficulty;
  }

  document.getElementById('controls-summary').innerHTML = tr.controlsSummary;
  document.getElementById('btn-donate').textContent = tr.btnDonate;
  document.getElementById('pause-title').textContent = tr.pauseTitle;
  document.getElementById('pause-sub').innerHTML = tr.pauseSub;
  document.getElementById('btn-resume').textContent = tr.btnResume;
  document.getElementById('btn-pause-hangar').textContent = tr.btnToHangar;
  document.getElementById('death-title').textContent = tr.deathTitle;
  document.getElementById('btn-respawn').textContent = tr.btnRespawn;
  document.getElementById('btn-hangar').textContent = tr.btnHangar;

  document.getElementById('warn-stall').textContent = tr.warnStall;
  document.getElementById('warn-overspeed').textContent = tr.warnOverspeed;
  document.getElementById('warn-temp').textContent = tr.warnTemp;
  document.getElementById('warn-low').textContent = tr.warnLow;

  for (const key of ['flaps', 'gear']) {
    const light = document.getElementById('light-' + key);
    light.textContent = tr[key + 'Light'];
    light.setAttribute('aria-label', tr[key + 'Label']);
  }
  document.getElementById('lbl-hp').textContent = tr.lblHp;
  document.getElementById('pt-engine').textContent = tr.parts.engine;
  document.getElementById('pt-wingL').textContent = tr.parts.wingL;
  document.getElementById('pt-wingR').textContent = tr.parts.wingR;
  document.getElementById('pt-tail').textContent = tr.parts.tail;

  document.getElementById('controls-hint').innerHTML = inputOpts.controlMode === 'gamepad'
    ? tr.controlsHintGamepad()
    : tr.controlsHint(tr.ctrlShort[inputOpts.controlMode] || '');
  updateGamepadBadge();

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('btn-fire-mg', tr.touchMg);
  setTxt('btn-fire-cn', tr.touchCannon);
  setTxt('btn-fire-all', tr.touchFire);
  setTxt('lbl-opt-floating', tr.floatingStick);
  setTxt('lbl-opt-combined', tr.combinedFire);
  setTxt('btn-touch-lock', tr.touchLock);
  setTxt('btn-touch-flaps', tr.touchFlaps);
  setTxt('btn-touch-gear', tr.touchGear);
  setTxt('btn-touch-cam', tr.touchCam);
  setTxt('btn-touch-mute', tr.touchMute);
  setTxt('btn-touch-pause', tr.touchPause);
  setTxt('btn-gyro-cal', tr.touchCal);
  setTxt('lbl-touch-thr', tr.touchThr);
  setTxt('rotate-hint', tr.rotateHint);

  buildMenuCards();
  refreshCareer();
  updateScoreUI();
  if (typeof arenaRadio !== 'undefined' && arenaRadio) arenaRadio.applyLanguage();
  if (typeof readyRoom !== 'undefined' && readyRoom) readyRoom.applyLanguage();
}

document.getElementById('lang-de').addEventListener('click', () => applyLanguage('de'));
document.getElementById('lang-en').addEventListener('click', () => applyLanguage('en'));
for (const f of ['all', 'allied', 'axis']) {
  document.getElementById('ftab-' + f).addEventListener('click', () => {
    factionFilter = f;
    nationFilter = null;
    for (const k of ['all', 'allied', 'axis']) {
      document.getElementById('ftab-' + k).classList.toggle('active', k === f);
      document.getElementById('ftab-' + k).setAttribute('aria-pressed', k === f);
    }
    buildMenuCards();
  });
}
function updateRivalPreview() {
  const id = document.getElementById('opt-rival').value;
  const preview = document.getElementById('rival-preview');
  const src = AIRCRAFT_SPECS[id] ? getAircraftThumbnail(id) : '';
  preview.hidden = !src;
  if (src) preview.querySelector('img').src = src;
}
document.getElementById('opt-rival').addEventListener('change', updateRivalPreview);

let lastSoloMode = 'team';
let lastMultiMode = 'arena';
const multiModes = new Set(['arena', 'flight']);

function syncModeOptionVisibility() {
  const modeSel = document.getElementById('opt-mode');
  const m = modeSel.value;
  syncFlakMode(m);
  const isMulti = multiModes.has(m);
  if (isMulti) lastMultiMode = m;
  else lastSoloMode = m;
  const hasMulti = [...modeSel.options].some(o => multiModes.has(o.value));
  const tabs = document.getElementById('mode-group-tabs');
  if (tabs) {
    tabs.hidden = !hasMulti;
    document.getElementById('mode-tab-solo').setAttribute('aria-pressed', String(!isMulti));
    document.getElementById('mode-tab-multi').setAttribute('aria-pressed', String(isMulti));
  }
  for (const opt of modeSel.options) {
    opt.hidden = hasMulti && multiModes.has(opt.value) !== isMulti;
  }
  modeSel.closest('label').hidden = isMulti && [...modeSel.options].filter(o => !o.hidden).length === 1;
  document.querySelector('.mission-switches').hidden = isMulti;
  const flightOpts = document.querySelector('.flight-options');
  if (flightOpts) flightOpts.hidden = isMulti;
  const arenaFlakBox = document.getElementById('arena-flak-box');
  if (arenaFlakBox) arenaFlakBox.hidden = !isMulti;
  document.getElementById('opt-flak').closest('label').hidden = isMulti || m === 'ffa';
  document.getElementById('opt-friendly-fire').closest('label').hidden = isMulti || m === 'ffa';
  document.getElementById('opt-runway-start').closest('label').style.display = m === 'arena' ? 'none' : '';
  if (typeof nostrArena !== 'undefined') nostrArena.sync(m === 'arena');
  document.getElementById('wrap-flight-log').style.display = m === 'flight' && !sshFlightTest ? 'flex' : 'none';
  document.getElementById('wrap-duel-rival').style.display = m === 'duel' ? 'flex' : 'none';
  const llmWrap = document.getElementById('wrap-llm-pilot');
  if (llmWrap) llmWrap.style.display = m === 'duel' ? 'flex' : 'none';
  document.getElementById('llm-panel').hidden = m !== 'duel';
  document.getElementById('wrap-nations').style.display = m === 'nations' ? 'flex' : 'none';
  document.getElementById('wrap-bots').style.display = ['team', 'nations', 'ffa'].includes(m) ? 'flex' : 'none';
  const aiWrap = document.getElementById('wrap-ai-diff');
  const noAI = m === 'practice' || m === 'flight' || m === 'arena';
  if (aiWrap) aiWrap.style.display = noAI ? 'none' : 'flex';
  for (const id of ['opt-runway-start', 'opt-flak', 'opt-friendly-fire', 'opt-inf-ammo']) {
    document.getElementById(id).disabled = (id !== 'opt-flak' && (m === 'flight' || m === 'arena')) || (m === 'ffa' && (id === 'opt-flak' || id === 'opt-friendly-fire'));
  }
  document.getElementById('wrap-personality').style.display = m === 'duel' ? 'flex' : 'none';
  for (const id of ['wrap-debug','wrap-traffic']) {
    document.getElementById(id).style.display = noAI ? 'none' : 'flex';
  }
  updateHangarBrief();
}
document.getElementById('pilot-style').addEventListener('change', event => {
  pilotPersonality = event.target.value;
  try { localStorage.setItem('dogfight44_personality', pilotPersonality); } catch (_) {}
});
const pilotResults = new Map();
document.getElementById('pilot-bench').addEventListener('click', async event => {
  const button = event.currentTarget;
  const result = document.getElementById('pilot-result');
  if (!llmPilot.model || llmPilot.warming || llmPilot.inFlight || llmModelEl.value !== llmPilot.model) {
    result.textContent = L().benchHint;
    return;
  }
  if (!confirm(`${L().benchConfirm}\n${llmPilot.model}\n${llmPilot.endpoint}`)) return;
  const controls = [button, llmModelEl, llmBtn, llmChk, llmUrlEl];
  const disabled = controls.map(el => el.disabled);
  controls.forEach(el => { el.disabled = true; });
  try {
    await benchmarkPilotModel(text => { result.textContent = text; });
    pilotResults.set(llmPilot.model, result.textContent);
    result.textContent = [...pilotResults.values()].join('\n\n');
  } catch (e) {
    result.textContent = e.message;
  } finally { controls.forEach((el,i) => { el.disabled = disabled[i]; }); }
});
document.getElementById('opt-control').value = inputOpts.controlMode;
{
  const control = document.getElementById('opt-control');
  const captureOptions = ['opt-pointer-lock', 'pause-pointer-lock'].map(id => document.getElementById(id));
  const captureKey = 'dogfight44_pointer_lock';
  try { inputOpts.pointerLock = localStorage.getItem(captureKey) !== '0'; } catch (_) {}
  const syncCapture = () => {
    for (const option of captureOptions) {
      option.checked = inputOpts.pointerLock;
      option.parentElement.style.display = canvas.requestPointerLock && mouseMode(control.value) ? 'flex' : 'none';
    }
  };
  for (const option of captureOptions) {
    option.addEventListener('change', () => {
      inputOpts.pointerLock = option.checked;
      try { localStorage.setItem(captureKey, option.checked ? '1' : '0'); } catch (_) {}
      syncCapture();
      option.blur();
    });
  }
  control.addEventListener('change', syncCapture);
  syncCapture();
  for (const name of ['floating', 'combined']) {
    const option = document.getElementById(`opt-${name}`);
    const key = `dogfight44_${name}`;
    try { option.checked = localStorage.getItem(key) !== '0'; } catch (_) {}
    option.addEventListener('change', () => {
      try { localStorage.setItem(key, option.checked ? '1' : '0'); } catch (_) {}
    });
    const sync = () => {
      const visible = name === 'floating' ? control.value === 'touch' : isTouchControlMode(control.value);
      option.parentElement.style.display = visible ? 'flex' : 'none';
    };
    control.addEventListener('change', sync);
    sync();
  }
}
const flakInitEl = document.getElementById('opt-flak');
const flakMpEl = document.getElementById('opt-flak-mp');
let duelFlak = false, regularFlak = inputOpts.flakEnabled, showingDuelFlak = false;
try { duelFlak = localStorage.getItem('dogfight44_duel_flak') === '1'; } catch (_) {}
function syncFlakMode(mode) {
  if (showingDuelFlak === (mode === 'duel')) return;
  showingDuelFlak = mode === 'duel';
  flakInitEl.checked = showingDuelFlak ? duelFlak : regularFlak;
}
if (flakInitEl) {
  flakInitEl.checked = inputOpts.flakEnabled;
  if (flakMpEl) flakMpEl.checked = inputOpts.flakEnabled;
  const syncFlak = (checked, duel) => {
    inputOpts.flakEnabled = checked;
    if (duel) duelFlak = checked;
    else {
      regularFlak = checked;
      if (flakMpEl) flakMpEl.checked = checked;
    }
    if (showingDuelFlak === duel) flakInitEl.checked = checked;
    try { localStorage.setItem(duel ? 'dogfight44_duel_flak' : 'dogfight44_flak', checked ? '1' : '0'); } catch (_) {}
  };
  flakInitEl.addEventListener('change', () => syncFlak(flakInitEl.checked, showingDuelFlak));
  if (flakMpEl) flakMpEl.addEventListener('change', () => syncFlak(flakMpEl.checked, false));
}
const llmChk = document.getElementById('opt-llm-pilot');
const llmUrlEl = document.getElementById('opt-llm-url');
const llmModelEl = document.getElementById('opt-llm-model');
const llmBtn = document.getElementById('btn-llm-test');
const llmStatusEl = document.getElementById('llm-status');
if (llmChk && llmUrlEl && typeof llmPilot !== 'undefined') {
  llmChk.checked = llmPilot.enabled;
  document.getElementById('llm-panel').open = llmPilot.enabled;
  llmUrlEl.value = llmPilot.endpoint;
  llmChk.addEventListener('change', () => {
    llmPilot.enabled = llmChk.checked;
    try { localStorage.setItem('dogfight44_llm_enabled', llmPilot.enabled ? '1' : '0'); } catch (_) {}
    if (llmPilot.enabled && !llmPilot.connected && typeof testLlmPilotConnection === 'function') {
      testLlmPilotConnection(llmStatusEl, llmModelEl);
    }
  });
  llmUrlEl.addEventListener('change', () => {
    llmPilot.endpoint = llmUrlEl.value.trim() || 'http://127.0.0.1:1234/v1';
    try { localStorage.setItem('dogfight44_llm_url', llmPilot.endpoint); } catch (_) {}
  });
  if (llmModelEl) {
    llmModelEl.addEventListener('change', () => {
      llmPilot.model = llmModelEl.value;
      try { localStorage.setItem('dogfight44_llm_model', llmPilot.model); } catch (_) {}
      // Pre-warm the selected model right in the Hangar so LM Studio finishes JIT loading before takeoff!
      if (typeof warmupLlmModel === 'function') warmupLlmModel(llmStatusEl);
    });
  }
  if (llmBtn) {
    llmBtn.addEventListener('click', () => {
      llmPilot.endpoint = llmUrlEl.value.trim() || 'http://127.0.0.1:1234/v1';
      testLlmPilotConnection(llmStatusEl, llmModelEl);
    });
  }
  const llmInfoBtn = document.getElementById('btn-llm-info');
  const llmHelpBox = document.getElementById('llm-help');
  if (llmInfoBtn && llmHelpBox) {
    llmInfoBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      llmHelpBox.style.display = llmHelpBox.style.display === 'none' ? 'block' : 'none';
    });
  }
  // Auto-populate model dropdown on startup if LLM pilot is already enabled
  if (llmPilot.enabled && typeof testLlmPilotConnection === 'function') {
    testLlmPilotConnection(llmStatusEl, llmModelEl);
  }
}
const aiDiffInit = document.getElementById('opt-ai-diff');
if (aiDiffInit) {
  aiDiffInit.value = aiDifficulty;
  aiDiffInit.addEventListener('change', () => {
    aiDifficulty = aiDiffInit.value || 'veteran';
    try { localStorage.setItem('dogfight44_ai_diff', aiDifficulty); } catch (_) {}
    updateHangarBrief();
  });
}
const botsInit = document.getElementById('opt-bots');
if (botsInit) {
  try {
    const savedBots = localStorage.getItem('dogfight44_bots');
    if (savedBots && [...botsInit.options].some((o) => o.value === savedBots)) botsInit.value = savedBots;
  } catch (_) {}
  botsInit.addEventListener('change', () => {
    try { localStorage.setItem('dogfight44_bots', botsInit.value); } catch (_) {}
  });
}
document.getElementById('opt-mode').addEventListener('change', syncModeOptionVisibility);
document.getElementById('arena-change-plane').onclick = () => {
  const card = document.querySelector('#plane-grid .selected') || document.getElementById('plane-next');
  card.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'center', inline: 'center' });
};
document.getElementById('mode-tab-solo').addEventListener('click', () => {
  const sel = document.getElementById('opt-mode');
  if (!multiModes.has(sel.value)) return;
  sel.value = lastSoloMode;
  syncModeOptionVisibility();
});
document.getElementById('mode-tab-multi').addEventListener('click', () => {
  const sel = document.getElementById('opt-mode');
  if (multiModes.has(sel.value)) return;
  const target = [...sel.options].find(o => o.value === lastMultiMode)
    || [...sel.options].find(o => o.value === 'arena')
    || [...sel.options].find(o => o.value === 'flight');
  if (!target) return;
  sel.value = target.value;
  syncModeOptionVisibility();
});
document.getElementById('opt-runway-start').addEventListener('change', updateHangarBrief);
window.addEventListener('pilot-change', updateHangarBrief);
applyLanguage(currentLang);
syncModeOptionVisibility();

document.getElementById('btn-launch').addEventListener('click', startArena);
document.getElementById('btn-respawn').addEventListener('click', () => {
  if (matchEnded) startArena();
  else respawnPlayer();
});
function requestLeaveToHangar() {
  if (gameMode === 'flight' && flight.isHostWithGuests && !confirm(L().confirmCloseArena)) return;
  openHangar();
}
document.getElementById('btn-hangar').addEventListener('click', requestLeaveToHangar);
document.getElementById('btn-resume').addEventListener('click', togglePause);
document.getElementById('btn-pause-hangar').addEventListener('click', requestLeaveToHangar);

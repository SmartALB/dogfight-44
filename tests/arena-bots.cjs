'use strict';

// Two real Chromium clients with local signaling or the isolated Nostr relay.
module.exports = async function run(port) {
  const id = name => document.getElementById(name);
  const wait = async fn => {
    const end = performance.now() + 18000;
    while (!fn()) {
      if (performance.now() > end) throw Error(`Arena bot timeout: ${fn}`);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };
  id('opt-mode').value = 'arena';
  syncModeOptionVisibility();
  id('arena-host').click();
  if (id('arena-bots').checked) throw Error('Bots must be opt-in');
  id('arena-bots').checked = true;
  id('arena-max').value = '4';
  id('arena-mode').value = port ? 'team' : 'ffa';
  let host, offer, listed;
  if (port) {
    id('arena-connection').value = 'nostr';
    id('arena-connection').dispatchEvent(new Event('change'));
    id('arena-preset').value = '';
    id('arena-preset').dispatchEvent(new Event('change'));
    id('arena-endpoint').value = `ws://127.0.0.1:${port}`;
  } else {
    const take = nostrArena.take;
    nostrArena.take = async () => ({ ...await take(), rtcConfig: { iceTransportPolicy: 'all', iceServers: [] } });
    nostrArena.host = (_, callbacks) => {
      host = callbacks;
      return { close() {}, clearPending() {}, setPlayers(n) { listed = n; },
        sendOffer: (_, sdp) => offer({ type: 'offer', sdp }) };
    };
  }
  id('arena-create').click();
  const frame = document.createElement('iframe');
  const invite = new URL(id('arena-link').value);
  const guestUrl = new URL(location.pathname, location.origin);
  if (!/^https?:$/.test(invite.protocol) || invite.origin !== location.origin ||
      invite.pathname !== location.pathname || !invite.hash.startsWith('#arena=')) {
    throw Error('Expected a local arena invite');
  }
  guestUrl.hash = invite.hash;
  frame.src = guestUrl.href;
  id('btn-launch').click();
  const bots = () => planes.filter(p => p.localBot);
  await wait(() => bots().length === 3);
  if (arenaFlight.isHostWithGuests || !id('hud-score-right').textContent.endsWith('1/4')) throw Error('Bot counted as guest');
  const loaded = new Promise(resolve => frame.onload = resolve);
  document.body.appendChild(frame);
  await loaded;
  const guest = frame.contentWindow;
  if (port) guest.document.getElementById('arena-endpoint').value = id('arena-endpoint').value;
  else {
    const arena = guest.eval('nostrArena');
    guest.eval(`{
      const take = nostrArena.take;
      nostrArena.take = async () => ({ ...await take(), rtcConfig: { iceTransportPolicy: 'all', iceServers: [] } });
    }`);
    arena.join = (_, receive) => {
      offer = receive;
      return { close() {}, publish: (type, sdp) => host.onAnswer('guest', { type, sdp }) };
    };
  }
  guest.document.getElementById('btn-launch').click();
  if (!port) {
    await wait(() => offer);
    await host.onHello('guest');
  }
  await wait(() => arenaFlight.isHostWithGuests && bots().length === 2 && guest.eval('planes.length === 4'));
  if (!port && listed !== 2) throw Error('Lobby count');
  const bot = bots().find(p => isHostile(playerPlane, p));
  const remote = guest.eval(`planes.find(p => p.id === ${bot.id})`);
  if (!remote || remote.localBot || remote.callsign !== bot.callsign || !bot.callsign.startsWith('[AI]') ||
      !guest.document.getElementById('leaderboard-hud').textContent.includes('[AI]')) throw Error('Bot identity');
  const start = bot.pos.clone();
  await wait(() => start.distanceTo(bot.pos) > 40 && remote.pos.distanceTo(bot.pos) < 150);
  fireProjectile(bot, false);
  await wait(() => guest.eval('projectiles.some(p => p.owner.arenaBot)'));
  const ranked = logbook.summary().totals.rankKills;
  bot.takeDamage(5000, playerPlane, true, 'fuselage');
  await wait(() => !remote.alive);
  if (playerPlane.kills !== 1 || guest.eval('planes[1].kills') !== 1 ||
      logbook.summary().totals.rankKills !== ranked) throw Error('Bot score or rank mismatch');
  bot.respawnTimer = 0;
  await wait(() => remote.alive && remote.hp > 0);
  guest.openHangar();
  await wait(() => !arenaFlight.isHostWithGuests && bots().length === 3);
  if (!port && listed !== 1) throw Error('Refill changed lobby count');
  openHangar();
};

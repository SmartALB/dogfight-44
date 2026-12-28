'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Aircraft, specs, ctx, noop } = require('./aircraft-fixture.cjs');
const createBook = require('../js/logbook.js');
const source = name => fs.readFileSync(`js/${name}.js`, 'utf8');
const pilot = new Aircraft(0, specs.spitfire, false, 'Pilot');
const mate = new Aircraft(1, specs.spitfire, false, 'Mate');
const guest = new Aircraft(2, specs.spitfire, false, 'Guest');
const roster = { accountPub: 'pilot', mode: 'team', peers: new Map() };
const book = createBook({}, specs);
const hud = { hidden: true };
const hangar = { bookRanks: ['Cadet', 'Private'], bookStats: ['', '', 'Kills'] };
const feed = [];
Object.assign(ctx, {
  roster, gameMode: 'flight', playerPlane: pilot, planes: [pilot],
  flight: { ready: true }, logbook: book, addEventListener: noop,
  addKillFeed: text => feed.push(text), checkMatchEnd: noop, updateScoreUI: noop,
  spawnParticle: noop, L: () => ({ hangar, friendlyFireTag: 'Friendly fire' }),
  squadrons: { active: pub => ['pilot', 'mate'].includes(pub) ? { pub: 'squad' } : null }
});
ctx.sound.playExplosion = noop;
ctx.document.getElementById = id => id === 'rank-hud' ? hud : { getContext: noop };
// Inject a roster instead of opening network connections.
vm.runInContext(source('arena').replace('let session = null;', 'let session = roster;'), ctx);
vm.runInContext(source('hud'), ctx);
const game = source('game');
for (const name of ['isRankedSortie', 'isHostile']) {
  const start = game.indexOf(`function ${name}(`);
  vm.runInContext(game.slice(start, game.indexOf('\n}', start) + 2), ctx);
}
ctx.flight.isHostile = vm.runInContext('arenaFlight.isHostile', ctx);
pilot.alive = mate.alive = guest.alive = true;
pilot.side = 'allied';
mate.side = guest.side = 'axis';
const begin = () => book.begin(pilot, { ranked: ctx.isRankedSortie });
const display = () => { ctx.updateRankHud(pilot); return !hud.hidden; };
begin();
assert.equal(display(), false, 'empty arena');
roster.peers.set(1, { id: 1, plane: mate, accountPub: 'mate' });
ctx.planes.push(mate);
assert.equal(display(), false, 'pure squad training');
mate.kill(pilot, 'training');
assert.equal(pilot.kills, 1, 'practice kill counts in match');
book.finish(pilot, true);
assert.equal(book.summary().totals.rankKills, 0);
assert.equal(book.summary().totals.rankLosses, 0);
mate.alive = true;
begin();
roster.peers.set(2, { id: 2, plane: guest });
ctx.planes.push(guest);
assert.ok(display(), 'unverified outsider ends training');
guest.kill(pilot, 'enemy');
assert.ok(display());
assert.match(hud.textContent, /Private · Kills: 2 · ↑ 4/);
mate.kill(pilot, 'same squad on opposing team');
assert.equal(book.summary().balance, -4);
assert.match(feed.at(-1), /−5/);
assert.ok(display(), 'last opponent down but still in the arena');
assert.match(hud.textContent, /Cadet · Kills: 2 · ↑ 5/);
guest.side = pilot.side;
mate.side = pilot.side;
mate.alive = true;
assert.equal(display(), false, 'teammates only');
mate.kill(pilot, 'same squad and team');
mate.kill(pilot, 'duplicate');
assert.equal(book.summary().balance, -9);
guest.side = pilot.side;
guest.alive = true;
guest.kill(pilot, 'team only');
assert.equal(book.summary().balance, -14);
assert.equal(pilot.kills, 2);
roster.peers.delete(2);
ctx.planes.pop();
book.finish(pilot, true);
assert.equal(book.summary().balance, -14, 'training resumes when outsider leaves');
ctx.gameMode = 'duel';
ctx.aiDifficulty = 'legend';
mate.alive = true;
assert.ok(display());
assert.match(hud.textContent, /↑ 15/);
mate.kill(pilot, 'last opponent');
assert.ok(display(), 'keep the final kill visible in a Legend duel');
assert.match(hud.textContent, /Kills: 3/);
ctx.gameMode = 'practice';
assert.equal(display(), false);
console.log('PASS: rank HUD, live arena membership, squad training and single team penalties');

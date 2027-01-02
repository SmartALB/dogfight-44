'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const suites = {
  unit: `flak-sirens head-on level-speed corner-speed negative-g ai-recovery ai-reversals buffet takeoff-speed
    input-controls cockpit-fit control-surfaces flaps jet-exhaust matchups shot-budget
    nostr-limits nostr-lobby markings logbook rank-hud book-sync aces squadrons friends-invite
    arena-radio ready-room flight-telemetry frame-rate pursuit`,
  quick: 'hangar combat-scenarios',
  hangar: 'terrain graphics touch-controls touch-team-intercept',
  combat: 'arena-regression runway-traffic aircraft-resources',
  soak: 'ffa-soak',
  helpers: 'aircraft-fixture chromium-renderer browser-failure',
  manualPlaywright: 'airfield defense engines traffic-battles',
  manualArena: 'arena-bots nostr-shots',
  hardware: 'flight-gpu'
};
const files = group => group.split(/\s+/).map(name => `${name}.cjs`);
const actual = fs.readdirSync('tests', {recursive:true}).filter(f => f.endsWith('.cjs'));
assert.deepEqual(Object.values(suites).flatMap(files).sort(), actual.sort(),
  'Assign each tests/**/*.cjs file exactly once in tools/test-inventory.cjs');
for (const [entry, group] of [['hangar', suites.hangar], ['combat-scenarios', suites.combat]]) {
  const source = fs.readFileSync(`tests/${entry}.cjs`, 'utf8');
  for (const file of files(group)) assert.ok(source.includes(`require('./${file}')`), `Disconnected: ${file}`);
}
for (const file of files(suites.unit)) {
  const result = spawnSync(process.execPath, [`tests/${file}`], {stdio:'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(1);
}

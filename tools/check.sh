#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> Checking JavaScript syntax (js/*.js, sw.js, tests/*.cjs, server/*.cjs)"
for f in js/*.js sw.js tests/*.cjs server/*.cjs; do
  node --check "$f"
done

echo "==> Running pure-Node unit tests"
node tests/flak-sirens.cjs
node tests/head-on.cjs
node tests/level-speed.cjs
node tests/corner-speed.cjs
node tests/ai-recovery.cjs
node tests/buffet.cjs
node tests/takeoff-speed.cjs
node tests/input-controls.cjs
node tests/cockpit-fit.cjs
node tests/control-surfaces.cjs
node tests/flaps.cjs
node tests/jet-exhaust.cjs
node tests/matchups.cjs
node tests/shot-budget.cjs
node tests/nostr-shots.cjs
node tests/nostr-limits.cjs
node tests/nostr-lobby.cjs
node tests/markings.cjs
node tests/logbook.cjs
node tests/rank-hud.cjs
node tests/book-sync.cjs
node tests/squadrons.cjs
node tests/friends-invite.cjs
node tests/arena-radio.cjs
node tests/ready-room.cjs
node tests/flight-telemetry.cjs
node tests/frame-rate.cjs

echo "==> Checking i18n DE/EN key parity (js/i18n.js)"
node -e '
const fs = require("fs"), vm = require("vm");
const ctx = { window: {}, navigator: { language: "en" }, localStorage: { getItem: () => null } };
vm.runInNewContext(fs.readFileSync("js/i18n.js", "utf8") + "\nthis.__I18N = I18N;", ctx);
const I18N = ctx.__I18N;
function flatKeys(obj, prefix = "") {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) out.push(...flatKeys(v, p));
    else out.push(p);
  }
  return out;
}
const de = new Set(flatKeys(I18N.de));
const en = new Set(flatKeys(I18N.en));
const onlyDe = [...de].filter(k => !en.has(k));
const onlyEn = [...en].filter(k => !de.has(k));
if (onlyDe.length || onlyEn.length) {
  if (onlyDe.length) console.error("Keys missing in I18N.en:", onlyDe);
  if (onlyEn.length) console.error("Keys missing in I18N.de:", onlyEn);
  process.exit(1);
}
console.log(`Verified ${de.size} matching DE/EN i18n keys.`);
'

echo "==> Checking index.html & sw.js local asset references"
python3 -c '
import os, re, sys
html = open("index.html", encoding="utf-8").read()
html_refs = sorted(set(re.findall(r"(?:src|href)=\"\./([^\"]+)\"", html)))
missing_html = [r for r in html_refs if not os.path.exists(r)]
if missing_html:
    print("Missing local assets referenced in index.html:", missing_html)
    sys.exit(1)

sw = open("sw.js", encoding="utf-8").read()
sw_refs = sorted(set(re.findall(r"'\''\./([^'\'']+)'\''", sw)))
missing_sw = [r for r in sw_refs if not os.path.exists(r)]
if missing_sw:
    print("Missing local assets listed in sw.js:", missing_sw)
    sys.exit(1)

uncached = [r for r in html_refs if r not in sw_refs]
if uncached:
    print("Local assets in index.html missing from sw.js ASSETS:", uncached)
    sys.exit(1)

print(f"Verified {len(html_refs)} index.html assets and {len(sw_refs)} sw.js cache entries.")
'

echo "==> Checking for accidentally tracked local/secret files"
for forbidden in bridge/config.json bridge/kill_shares.json .env; do
  if git ls-files --error-unmatch "$forbidden" >/dev/null 2>&1; then
    echo "ERROR: Forbidden local/secret file is tracked in git: $forbidden"
    exit 1
  fi
done

echo "==> Checking Python bridge syntax & JSON configs"
python3 -m py_compile bridge/server.py
python3 -m json.tool bridge/config.example.json > /dev/null
python3 -m json.tool manifest.webmanifest > /dev/null

echo "==> Compiling C fast_miner & verifying double-SHA256"
gcc -O3 -Wall -Wextra -Wno-deprecated-declarations bridge/fast_miner.c -lcrypto -lpthread -o /tmp/fast_miner
python3 -c '
import hashlib, json, struct, subprocess
hdr = bytes(range(76))
out = json.loads(subprocess.check_output(["/tmp/fast_miner", hdr.hex(), "12345", "10000", "0", "2"]).decode())
ref = hashlib.sha256(hashlib.sha256(hdr + struct.pack("<I", out["bestNonce"])).digest()).digest()[::-1].hex()
assert out["hashes"] == 10000, f"Unexpected hash count: {out}"
bh = out["bestHash"]
assert bh == ref, f"Hash mismatch: {bh} != {ref}"
print("fast_miner verified OK:", out)
'
rm -f /tmp/fast_miner

echo "ALL CHECKS PASSED"

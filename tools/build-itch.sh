#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
OUT_ZIP="$DIST_DIR/dogfight-44-itch.zip"

mkdir -p "$DIST_DIR"
rm -f "$OUT_ZIP"

(
  cd "$ROOT_DIR"
  zip -rq "$OUT_ZIP" \
    index.html \
    privacy.html \
    LICENSE \
    three.min.js \
    wilhelm.mp3 \
    tire-screech.mp3 \
    audio \
    css \
    js \
    icons \
    -x "*.DS_Store" "*~"
)

for notice in LICENSE privacy.html; do
  unzip -p "$OUT_ZIP" "$notice" | cmp - "$ROOT_DIR/$notice"
done
FILE_COUNT="$(zipinfo -1 "$OUT_ZIP" | wc -l | tr -d ' ')"
ZIP_SIZE="$(du -h "$OUT_ZIP" | cut -f1)"

echo "Created: $OUT_ZIP"
echo "Entries: $FILE_COUNT (itch.io limit: 1000)"
echo "ZIP size: $ZIP_SIZE (itch.io extracted limit: 500 MB)"

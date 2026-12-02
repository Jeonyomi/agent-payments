#!/usr/bin/env bash
# Check that the scripts parse and that public/index.html is exactly what the
# sources build. The rebuild reuses the time stamp of the committed file, so the
# two files must be identical byte for byte. Usage: bash tools/check.sh
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && (pwd -W 2>/dev/null || pwd))"
PY="${PYTHON:-python3}"
for f in engine.js deck.js fx.js; do node --check "$W/src/$f"; done
STAMP="$(grep -o -m1 -E 'built [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}' "$W/public/index.html" | sed 's/^built //')"
test -n "$STAMP" || { echo "no build stamp in public/index.html"; exit 1; }
T="$W/.build-check"
rm -rf "$T"
"$PY" -I "$W/tools/build.py" "$W" "$T/index.html" --stamp "$STAMP"
if cmp -s "$T/index.html" "$W/public/index.html"; then
  echo "ok: public/index.html is the build of the sources (stamp $STAMP)"
  rm -rf "$T"
else
  echo "FAIL: public/index.html differs from a rebuild of the sources. Run: bash tools/b.sh"
  cmp "$T/index.html" "$W/public/index.html" || true
  exit 1
fi

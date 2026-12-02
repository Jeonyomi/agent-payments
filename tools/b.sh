#!/usr/bin/env bash
# Syntax-check the scripts and rebuild public/index.html.
# Usage: bash tools/b.sh [--stamp "YYYY-MM-DD HH:MM"]
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && (pwd -W 2>/dev/null || pwd))"
PY="${PYTHON:-python3}"
for f in engine.js deck.js fx.js; do node --check "$W/src/$f"; done
"$PY" -I "$W/tools/build.py" "$W" "$W/public/index.html" "$@"

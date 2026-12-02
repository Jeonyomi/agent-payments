#!/usr/bin/env bash
# Rebuild the deck and syntax-check the scripts. Usage: bash tools/b.sh
W="C:/Users/USER/Downloads/Agent_Payment_Explosion/work"
for f in engine.js deck.js fx.js; do node --check "$W/src/$f" || exit 1; done
python3 -I "$W/tools/build.py" "$W" "$W/dist/deck.html"

#!/usr/bin/env bash
set -euo pipefail
CFG="$HOME/.cc-g2/config.json"
TOKEN=$(python3 -c "import json; print(json.load(open('$CFG'))['token'])")
BASE="http://127.0.0.1:8787/api/o3"
CMD="${1:-status}"

if [[ "$CMD" == "status" ]]; then
  curl -sS -H "Authorization: Bearer $TOKEN" "$BASE/status"
  echo ""
elif [[ "$CMD" == "mock" || "$CMD" == "live" ]]; then
  curl -sS -X POST "$BASE/target" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"mode\":\"$CMD\"}"
  echo ""
else
  echo "Usage: ./set-o3-mode.sh [status|mock|live]"
  exit 1
fi

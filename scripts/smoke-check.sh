#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== 1. MODIFIED TRACKED FILES ==="
git diff --stat

echo "=== 2. BACKEND SERVICE & CPU-ONLY CHECK ==="
systemctl --user is-active om3ga-backend.service
if command -v nvidia-smi >/dev/null 2>&1; then
  GPU_HITS=$(nvidia-smi --query-compute-apps=process_name --format=csv,noheader 2>/dev/null | grep -iE "whisper|claude-code-g2" || true)
  [ -z "$GPU_HITS" ] && echo "GPU CHECK OK: zero whisper/backend GPU processes" || echo "WARNING GPU HIT: $GPU_HITS"
fi

echo "=== 3. LIVE API REGRESSION CHECKS ==="
python3 - <<'PY'
import json, pathlib, urllib.request
tok = json.loads((pathlib.Path.home() / ".cc-g2" / "config.json").read_text())["token"]
def get(path):
    req = urllib.request.Request(f"http://127.0.0.1:8787{path}", headers={"Authorization": f"Bearer {tok}"})
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.loads(r.read().decode())

vp = get("/api/voiceprint/status")
sms = get("/api/sms")
sms_list = sms if isinstance(sms, list) else sms.get("messages", [])
calls = get("/api/calls")
call_list = calls if isinstance(calls, list) else calls.get("calls", [])
ru_bad = [m for m in sms_list if "Понравилось" in (m.get("body") or "")]
print(f"voiceprint_samples={vp.get('samples')} loaded={vp.get('modelLoaded')}")
print(f"sms_total={len(sms_list)} russian_tapbacks_remaining={len(ru_bad)}")
print(f"calls_total={len(call_list)} unique_callers={len({c.get('caller') for c in call_list})}")
assert len(ru_bad) == 0, "Russian tapback still present in /api/sms!"
PY

echo "=== 4. FRONTEND TYPECHECK ==="
cd "$ROOT_DIR/frontend"
bunx tsc -b && echo "SMOKE CHECK PASSED"

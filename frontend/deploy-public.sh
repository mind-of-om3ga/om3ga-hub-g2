#!/usr/bin/env bash
set -euo pipefail

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

PACK_ONLY=0
PROMOTE_BETA=0
ARG_VER=""

for arg in "$@"; do
  case "$arg" in
    --pack-only) PACK_ONLY=1 ;;
    --beta) PROMOTE_BETA=1 ;;
    *) [ -z "$ARG_VER" ] && ARG_VER="$arg" ;;
  esac
done

# 1) Version guardrail (ensures TARGET_VER > every previously burned version)
read -r TARGET_VER GUARD_MSG < <(python3 - "$ARG_VER" << 'PY'
import glob, json, os, re, sys

def parse_ver(v: str):
    parts = [int(x) for x in v.strip().lstrip('v').split('.')]
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts[:3])

def fmt_ver(t):
    return f"{t[0]}.{t[1]}.{t[2]}"

seen = []
ledger = os.path.expanduser('~/.cc-g2/last-deployed-version')
if os.path.exists(ledger):
    try:
        for tok in open(ledger).read().split():
            if re.match(r'^v?\d+\.\d+\.\d+$', tok):
                seen.append(parse_ver(tok))
    except Exception:
        pass

max_burned = max(seen) if seen else (0, 2, 216)
next_safe = (max_burned[0], max_burned[1], max_burned[2] + 1)

req_raw = (sys.argv[1] if len(sys.argv) > 1 else '').strip()
if req_raw:
    req = parse_ver(req_raw)
    if req <= max_burned:
        print(f"{fmt_ver(next_safe)} auto-bumped_past_{fmt_ver(max_burned)}")
    else:
        print(f"{fmt_ver(req)} explicit_clean")
else:
    print(f"{fmt_ver(next_safe)} auto")
PY
)

echo "=== Building CLEAN SINGLE PUBLIC RELEASE: OM3GA HUB v${TARGET_VER} (${GUARD_MSG}) ==="

python3 - "$TARGET_VER" << 'PY'
import json, re, sys
ver = sys.argv[1]

cfg_path = 'src/om3gaConfig.ts'
s = open(cfg_path, encoding='utf-8').read()
assert "hostedReleaseStage: 'public'" in s, "om3gaConfig.ts hostedReleaseStage is NOT 'public'!"
s = re.sub(r"version:\s*['\"][^'\"]+['\"]", f"version: '{ver}'", s, count=1)
open(cfg_path, 'w', encoding='utf-8').write(s)

app_path = 'app.json'
d = json.load(open(app_path, encoding='utf-8'))
d['version'] = ver
json.dump(d, open(app_path, 'w', encoding='utf-8'), indent=2)
open(app_path, 'a', encoding='utf-8').write('\n')
PY

rm -rf dist fbo-terminal*.ehpk om3ga-hub*.ehpk
node scripts/apply-ring-patches.mjs

export VITE_OM3GA_PUBLIC=true
bunx tsc -b
bun run build

# 2) Pre-pack public release audit on dist/ and app.json
python3 - "$TARGET_VER" << 'PY'
import json, re, sys
from pathlib import Path

ver = sys.argv[1]
app = json.load(open('app.json', encoding='utf-8'))
assert app['version'] == ver, f"app.json version mismatch: {app['version']} != {ver}"
mic = next((p for p in app.get('permissions', []) if p.get('name') == 'g2-microphone'), None)
assert mic and len(mic.get('desc', '')) <= 250, "g2-microphone desc missing or >250 chars"

js_files = list(Path('dist').rglob('*.js'))
assert js_files, "No JS bundles found in dist/"
bundle = "\n".join(p.read_text(encoding='utf-8', errors='ignore') for p in js_files)

assert re.search(r'hostedReleaseStage\s*:\s*["\']public["\']', bundle), "hostedReleaseStage:'public' missing from bundle"
assert ver in bundle, f"Version {ver} missing from bundle"
assert 'OM3GA TERMINAL' not in bundle, "Personal edition string ('OM3GA TERMINAL') leaked into public bundle"
assert 'XRP-USD' not in bundle, "Personal default ticker ('XRP-USD') leaked into public bundle"
assert '178.156.202.241' not in bundle, "Raw Hetzner IP leaked into public bundle"
assert 'example.com' not in bundle, "Placeholder example.com URL leaked into public bundle"
token_hits = [
    m.group(0) for m in re.finditer(r'om3ga_[A-Za-z0-9_-]{20,}', bundle)
    if not (
        re.fullmatch(r'[a-z]+(?:_[a-z0-9]+)+', m.group(0)[6:])
        and not re.search(r'[a-z0-9]{16,}', m.group(0)[6:])
    )
]
assert not token_hits, f"Real om3ga_ bearer token leaked into public bundle ({len(token_hits)} hit(s))"
assert not re.search(r'sk_(live|test)_[A-Za-z0-9]{16,}', bundle), "Stripe secret key leaked into public bundle"

print(f"AUDIT PASS: v{ver} | edition=public | mic_desc={len(mic['desc'])} chars | 0 leaked IPs/secrets/personal markers")
PY

PKG="om3ga-hub-${TARGET_VER}.ehpk"
bunx @evenrealities/evenhub-cli@0.2.0 pack app.json dist -o "$PKG"
ls -lh "$PKG"

if [ "$PACK_ONLY" -eq 1 ]; then
  echo "=== PACK-ONLY COMPLETE: ${PKG} ready (not uploaded) ==="
  exit 0
fi

NOTES="${RELEASE_NOTES:-Om3ga Hub v${TARGET_VER} — Voice-first HUD for Even Realities G2: ClearVoice live captions, 2-way Language Co-Pilot translation, Grok AI, Notes, Navigation, Weather, Crypto & Calendar.}"
bunx @evenrealities/evenhub-cli@0.2.0 upload "$PKG" -m "$NOTES"

if [ "$PROMOTE_BETA" -eq 1 ]; then
  bunx @evenrealities/evenhub-cli@0.2.0 promote "$TARGET_VER" --to beta
  echo "=== UPLOADED & PROMOTED SINGLE BUILD v${TARGET_VER} TO BETA FOR G2 QA ==="
else
  echo "=== UPLOADED SINGLE BUILD v${TARGET_VER} (ready in Even Hub Portal) ==="
fi

mkdir -p "$HOME/.cc-g2"
echo "${TARGET_VER}" > "$HOME/.cc-g2/last-deployed-version"

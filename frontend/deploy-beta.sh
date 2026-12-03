#!/usr/bin/env bash
set -euo pipefail

# 1) Auto-backup all user vault JSONs (~/.cc-g2) before every deploy
if [ -d "$HOME/.cc-g2" ]; then
  mkdir -p "$HOME/.cc-g2/backups"
  for f in "$HOME/.cc-g2"/*.json; do
    [ -f "$f" ] || continue
    base="$(basename "$f")"
    cp -p "$f" "$HOME/.cc-g2/backups/${base}.last.bak"
  done
fi

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

DRY_RUN=0
ARG_VER=""
for arg in "$@"; do
  if [ "$arg" = "--dry-run" ]; then
    DRY_RUN=1
  elif [ -z "$ARG_VER" ]; then
    ARG_VER="$arg"
  fi
done

# 2) Version Guardrail: never allow a target <= highest burned version
read -r TARGET_VER CHASER_VER GUARD_MSG < <(python3 - "$ARG_VER" << 'PY'
import glob, json, os, re, sys

def parse_ver(v: str):
    parts = [int(x) for x in v.strip().lstrip('v').split('.')]
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts[:3])

def fmt_ver(t):
    return f"{t[0]}.{t[1]}.{t[2]}"

def bump(t, n=1):
    return (t[0], t[1], t[2] + n)

seen = []

# Check app.json
if os.path.exists('app.json'):
    try:
        seen.append(parse_ver(json.load(open('app.json'))['version']))
    except Exception:
        pass

# Check src/om3gaConfig.ts
if os.path.exists('src/om3gaConfig.ts'):
    m = re.search(r"version:\s*['\"]([^'\"]+)['\"]", open('src/om3gaConfig.ts').read())
    if m:
        seen.append(parse_ver(m.group(1)))

# Check persistent ledger in ~/.cc-g2/last-deployed-version
ledger = os.path.expanduser('~/.cc-g2/last-deployed-version')
if os.path.exists(ledger):
    try:
        for tok in open(ledger).read().split():
            if re.match(r'^v?\d+\.\d+\.\d+$', tok):
                seen.append(parse_ver(tok))
    except Exception:
        pass

# Check any local .ehpk artifacts
for pkg in glob.glob('om3ga-hub-*.ehpk'):
    m = re.search(r'om3ga-hub-(\d+\.\d+\.\d+)\.ehpk$', pkg)
    if m:
        seen.append(parse_ver(m.group(1)))

max_burned = max(seen) if seen else (0, 2, 92)
next_safe = bump(max_burned, 1)

req_raw = (sys.argv[1] if len(sys.argv) > 1 else '').strip()
note = "auto"

if req_raw:
    req = parse_ver(req_raw)
    if req <= max_burned:
        target = next_safe
        note = f"auto-bumped_from_burned_{fmt_ver(req)}_past_{fmt_ver(max_burned)}"
    else:
        target = req
        note = "explicit_clean"
else:
    target = next_safe

chaser = bump(target, 1)
print(f"{fmt_ver(target)} {fmt_ver(chaser)} {note}")
PY
)

if [[ "$GUARD_MSG" == auto-bumped* ]]; then
  echo "[guardrail] Requested version was already burned! Auto-advancing -> v${TARGET_VER} (flush v${CHASER_VER})"
fi

if [ "$DRY_RUN" -eq 1 ]; then
  echo "[dry-run] Next clean deploy pair -> TARGET=v${TARGET_VER} | FLUSH_CHASER=v${CHASER_VER} (${GUARD_MSG})"
  exit 0
fi

echo "=== 1/2 Building OM3GA HUB v${TARGET_VER} (with v${CHASER_VER} queue flush) ==="

python3 - "$TARGET_VER" << 'PY'
import re, sys
ver = sys.argv[1]
p = 'src/om3gaConfig.ts'
s = open(p).read()
s = re.sub(r"version:\s*[^\n]+", f"version: '{ver}',", s)
open(p, 'w').write(s)
PY

rm -rf dist fbo-terminal*.ehpk om3ga-hub*.ehpk
node scripts/apply-ring-patches.mjs
bunx tsc -b
bun run build

python3 -c "import json; p='app.json'; d=json.load(open(p)); d['version']='$TARGET_VER'; json.dump(d, open(p,'w'), indent=2)"
PKG1="om3ga-hub-${TARGET_VER}.ehpk"
bunx @evenrealities/evenhub-cli pack app.json dist -o "$PKG1"
bunx @evenrealities/evenhub-cli upload "$PKG1" -m "${RELEASE_NOTES:-OM3GA HUB v${TARGET_VER} — If the Update button stays visible after updating, force-close and reopen the Even app once.}"
bunx @evenrealities/evenhub-cli promote "$TARGET_VER" --to beta

python3 - "$CHASER_VER" << 'PY_CHASER'
import re, sys
ver = sys.argv[1]
p = 'src/om3gaConfig.ts'
s = open(p).read()
s = re.sub(r"version:\s*[^\n]+", f"version: '{ver}',", s)
open(p, 'w').write(s)
PY_CHASER
bun run build

python3 -c "import json; p='app.json'; d=json.load(open(p)); d['version']='$CHASER_VER'; json.dump(d, open(p,'w'), indent=2)"
PKG2="om3ga-hub-${CHASER_VER}.ehpk"
bunx @evenrealities/evenhub-cli pack app.json dist -o "$PKG2"
bunx @evenrealities/evenhub-cli upload "$PKG2" -m "${RELEASE_NOTES:-OM3GA HUB v${CHASER_VER} — If the Update button stays visible after updating, force-close and reopen the Even app once.}"
bunx @evenrealities/evenhub-cli promote "$CHASER_VER" --to beta

mkdir -p "$HOME/.cc-g2"
echo "${TARGET_VER} ${CHASER_VER}" > "$HOME/.cc-g2/last-deployed-version"

echo "=== DONE: v${TARGET_VER} is now flushed and ready to install on your iPhone! ==="

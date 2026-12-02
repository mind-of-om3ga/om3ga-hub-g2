#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
PORT="${SIM_VITE_PORT:-5173}"
URL="http://127.0.0.1:${PORT}/"

export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
if [ -z "${DISPLAY:-}" ]; then
  if [ -S /tmp/.X11-unix/X1 ]; then
    export DISPLAY=":1"
  elif [ -S /tmp/.X11-unix/X0 ]; then
    export DISPLAY=":0"
  fi
fi

export WEBKIT_DISABLE_DMABUF_RENDERER=1
export WEBKIT_DISABLE_COMPOSITING_MODE=1

echo "[sim] Cleaning stale simulator / WebKit / Vite processes..."
pkill -9 -f evenhub-simulator 2>/dev/null || true
pkill -9 -f "com.evenrealities.evenhub-simulator" 2>/dev/null || true
fuser -k "${PORT}/tcp" 2>/dev/null || true
sleep 0.4

cleanup() {
  if [ -n "${VITE_PID:-}" ] && kill -0 "$VITE_PID" 2>/dev/null; then
    kill "$VITE_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "[sim] Starting Vite on ${URL}..."
bun run dev -- --host 0.0.0.0 --port "$PORT" >/tmp/om3ga-vite-sim.log 2>&1 &
VITE_PID=$!
for _ in $(seq 1 40); do
  curl -fsS "$URL" >/dev/null 2>&1 && break
  sleep 0.25
done

echo "[sim] Opening EvenHub Simulator on DISPLAY=${DISPLAY:-unset} (keep this terminal open while using simulator)..."
evenhub-simulator --automation-port 9898 "$URL"

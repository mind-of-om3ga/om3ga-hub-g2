#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
PORT="${DEV_QR_PORT:-5173}"
LAN_IP="${DEV_QR_IP:-$(tailscale ip -4 | head -n 1)}"
URL="http://${LAN_IP}:${PORT}/"

fuser -k "${PORT}/tcp" 2>/dev/null || true
sleep 0.3

bun run dev -- --host 0.0.0.0 --port "$PORT" </dev/null >/tmp/om3ga-dev-qr.log 2>&1 &
VITE_PID=$!
trap 'kill "$VITE_PID" 2>/dev/null || true' EXIT INT TERM

READY=0
for _ in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:${PORT}/" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 0.25
done

if [ "$READY" -ne 1 ]; then
  echo "[dev-qr] Vite failed to start. Log:"
  cat /tmp/om3ga-dev-qr.log
  exit 1
fi

echo "[dev-qr] Live at $URL (phone must be on the same Wi-Fi)"
if command -v evenhub >/dev/null 2>&1; then
  evenhub qr --url "$URL"
elif command -v eh >/dev/null 2>&1; then
  eh qr --url "$URL"
else
  npx --yes @evenrealities/evenhub-cli qr --url "$URL"
fi

echo "[dev-qr] Scan in Even Realities -> Even Hub -> Developer -> Scan QR"
echo "[dev-qr] Leave this terminal open while testing (Ctrl+C to stop)..."
wait "$VITE_PID"

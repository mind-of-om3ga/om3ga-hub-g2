# OM3GA HUB — Even Realities G2 Smart Glasses Suite

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue.svg)](https://www.typescriptlang.org/)
[![Runtime: Bun](https://img.shields.io/badge/Runtime-Bun-black.svg)](https://bun.sh)
[![Hardware: Even Realities G2](https://img.shields.io/badge/Hardware-Even%20Realities%20G2-orange.svg)](https://www.evenrealities.com)

**OM3GA HUB** is a voice-first, offline-capable heads-up display (HUD) suite for **Even Realities G2** smart glasses and the **R1 Ring**. Connect out of the box to the managed **OM3GA Hosted Server (`https://api.om3ga.ai`)** or point the app at your own self-hosted Bun backend for complete local control.

Project home: **[om3ga.ai](https://om3ga.ai)** · AI Setup Guide: **[OM3GA_HUB_AI_GUIDE.txt](./OM3GA_HUB_AI_GUIDE.txt)** · Privacy Policy: **[www.om3ga.ai/hub/privacy](https://www.om3ga.ai/hub/privacy)** · Support: `support@om3ga.ai`

---

## Key Features

### Offline-Capable (Phone + G2 Glasses Only)
- **ClearVoice Live Captions:** Real-time speech-to-text captions directly on the G2 HUD with Clear View lower-lens positioning and `Flip 180°` table mode. *(Communication convenience tool; not a medical device or hearing aid.)*
- **Language Co-Pilot:** Live bidirectional conversation translation on the glasses and companion phone view, with optional spoken playback.
- **Optional Voice Wake (`"Hey Omega"`):** Hands-free command launcher for ClearVoice, Language Co-Pilot, notes, and modules (toggleable anytime in Settings).
- **Home Favorites & Widget Shade:** Pin up to 4 favorite modules directly on the home screen for instant silent launching, plus a swipe-down quick widget shade.
- **Local Notes, Weather, Navigation & Crypto Ticker:** On-device notes and public-API utilities that stay responsive even if your backend is offline. *(Crypto displays are informational only, not financial advice.)*

### With Hosted (`https://api.om3ga.ai`) or Self-Hosted Backend
- **Cloud Live Captions & Translation:** Streaming Soniox STT/translation and batch Whisper/Gemini fallback with pass-through audio handling (zero audio or transcript disk/log storage on `api.om3ga.ai`).
- **AI Assistants (Grok & Custom/O3 Bridge):** Fast voice queries with tenant-isolated chat history (up to 50 recent threads in hosted mode) or local O3 routing in self-hosted mode.
- **Daily Utilities:** Calendar & agenda sync, turn-by-turn Drive/Walk Navigation, Crypto/Portfolio tracker, Email triage, and synced Markdown notes.
- **Self-Hosted Extras (Your Own Hardware Only):**
  - **Dim Own Voice:** Local speaker voiceprint dimming in ClearVoice (disabled on `api.om3ga.ai`; processed strictly on your own machine when self-hosting).
  - **Claude Code Terminals:** Voice-controlled AI coding sessions with live-streamed transcripts on the G2 display.
  - **Personal Mac Relay (`backend/mac_relay.py`):** Optional user-configured bridge to an always-on Mac you own for Contacts-filtered SMS/iMessage, live Call Alerts, and media controls.

---

## Architecture

```text
Even Realities G2 (Display + Mics)
  <-- BLE --> Even App Companion View (React / TypeScript HUD)
    <-- HTTPS (REST + SSE Push) --> OM3GA Hosted Server (https://api.om3ga.ai)
                                 OR Self-Hosted Bun Backend (https://<host>.<tailnet>.ts.net)
      <-- Optional SSH (Self-Hosted) --> backend/mac_relay.py (Personal Mac: Messages, Calls, Media)
```

- **`frontend/`** — Even Hub React/TypeScript app packaged as `.ehpk` (`even-toolkit` + Even Realities G2 SDK).
- **`backend/`** — Bun/Express API server, SSE event hub, cloud/local speech transcription, Piper TTS, and optional integrations.
- **`backend/mac_relay.py`** — Optional macOS bridge for iMessage/SMS (`chat.db`), Contacts sync, and Call History forwarding on self-hosted setups.
- **`OM3GA_HUB_AI_GUIDE.txt`** — Paste-ready onboarding guide for Grok, Gemini, ChatGPT, or Claude (synced with `llms-full.txt` and `frontend/public/OM3GA_HUB_AI_GUIDE.txt`).

---

## Option 1: Connect to the OM3GA Hosted Server (Fastest)

No local server, Tailscale, or API keys required.

1. Install **Om3ga Hub** via the Even Realities app (**Me -> Beta tester** during beta, or **Even Hub** once public). If **Update** remains visible after updating, force-close and reopen the Even app once.
2. Open **Om3ga Hub** -> **Settings** and enter:
   - **Backend URL:** `https://api.om3ga.ai`
   - **Bearer Token:** Your personal `om3ga_...` token
3. **Checkpoint (`200 OK`):** Verify hosted backend reachability from any terminal:
   ```bash
   curl -sS -w "\nHTTP %{http_code}\n" https://api.om3ga.ai/api/health
   # Expected: {"ok":true,"service":"cc-g2-backend","hostedMode":true} + HTTP 200
   ```
4. Confirm the top-left HUD indicator on your G2 glasses turns solid `●`.

---

## Option 2: Self-Host Your Own Backend (`*.ts.net`)

Run the Bun backend on your own Linux, macOS, or Windows/WSL host and connect securely from your phone via Tailscale HTTPS.

### 1. Prerequisites
- [Bun](https://bun.sh) (v1.1+ — not Node.js)
- [Tailscale](https://tailscale.com) signed into the same account on your host machine and phone
- Even Realities G2 glasses + Even app

### 2. Configure & Start Backend
```bash
git clone https://github.com/mind-of-om3ga/om3ga-hub-g2.git
cd om3ga-hub-g2/backend
cp .env.example .env
# Edit .env with ONLY the optional keys you use (OPENAI_API_KEY, GROK_API_KEY/XAI_API_KEY, GEMINI_API_KEY, SONIOX_API_KEY, etc.)
bun install
bun run src/index.ts
```
On first run, the backend creates `~/.cc-g2/config.json` with a generated bearer token and listens on `http://127.0.0.1:8787`.

**Local checkpoint (`200 OK`):**
```bash
curl -sS -w "\nHTTP %{http_code}\n" http://127.0.0.1:8787/api/health
# Expected: {"ok":true,...} + HTTP 200
```

### 3. Expose HTTPS via Tailscale Serve (`*.ts.net`)
```bash
tailscale serve --bg http://127.0.0.1:8787
tailscale serve status
```
*(Revoke anytime with `tailscale serve reset`. Run `bun run src/index.ts` under `systemd`, `launchd`, or `tmux` for persistent uptime—do not use `./dev.sh` for always-on hosting.)*

**Tailnet checkpoint (`200 OK`):**
```bash
curl -sS -w "\nHTTP %{http_code}\n" https://<your-host>.<your-tailnet>.ts.net/api/health
# Expected: {"ok":true,...} + HTTP 200
```
Open **Om3ga Hub -> Settings** in the Even app and enter `https://<your-host>.<your-tailnet>.ts.net` along with the `token` value from `~/.cc-g2/config.json`.

---

## Option 3: Build & Package a Private Frontend (`.ehpk`)

Only needed if you are modifying the UI or sideloading your own developer build:

```bash
cd frontend
bun install
bun run build
```
- Run in the local Even Hub simulator (`evenhub-simulator`):
  ```bash
  ./dev-sim.sh
  ```
- Package and verify a `.ehpk` bundle with `evenhub pack` / `evenhub-cli` for private developer uploads.

---

## Optional: Personal Mac Relay (`backend/mac_relay.py`)

For self-hosted iPhone users who want iMessage/SMS, Contacts sync, and Call Alerts forwarded from an always-on Mac they own and control (labeled **"iOS REQUIRES MAC RELAY"** in the app; toggleable off in the Hub tab).

1. **Prepare the Mac:**
   - Keep the Mac powered on and signed into iCloud (Messages + Continuity enabled).
   - Enable **Remote Login (SSH)** and configure passwordless SSH key authentication from your backend host (`mac_relay.py` runs SSH with `BatchMode=yes` and will fail if prompted for a password).
   - Grant **Full Disk Access** to `sshd` (`sshd-keygen-wrapper`) in macOS Privacy & Security settings so it can read `~/Library/Messages/chat.db`.
2. **Configure `backend/.env`:**
   ```bash
   MAC_SSH=youruser@your-mac-ip
   # Optional:
   # MAC_MEDIA_SSH=youruser@your-mac-ip
   # SELF_PHONE_NUMBERS=+15551234567
   # SELF_CONTACT_NAMES=Your Name
   # API_BASE=http://127.0.0.1:8787/api
   ```
3. **Pre-flight checkpoints:**
   ```bash
   # 1. Confirm passwordless SSH + Full Disk Access to chat.db
   ssh -o BatchMode=yes "$MAC_SSH" 'ls -l ~/Library/Messages/chat.db'

   # 2. Confirm local backend is healthy (200 OK)
   curl -sS -w "\nHTTP %{http_code}\n" http://127.0.0.1:8787/api/health
   ```
4. **Run the relay:**
   ```bash
   python3 backend/mac_relay.py
   ```
   The script reads your bearer token from `~/.cc-g2/config.json` automatically and stores its local sync state in `~/.cc-g2/contacts.json` and `~/.cc-g2/mac-relay-state.json`.

---

## Controls & UX Notes

- **1-Tap Shortcut (Off by default):** Intentionally disabled out of the box because the R1 Ring frequently misreads swipes and double-taps as single taps (and adjusting the frames can trigger temple taps). Enable it in Settings if desired, or use **Home Favorites**, the **phone app**, or optional **Voice Wake**.
- **Calls & Text Alerts Filter (Contacts Only by default):** Only saved contacts appear in Messages, Call Alerts, and Live Incoming Call pop-ups by default. Switch to **All Callers & Texts** in Settings if you want unknown numbers included.

---

## Contributing

Contributions, bug reports, and feature ideas are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) for local verification steps (`smoke-check.sh`, typecheck, and build checks).

---

## Credits & License

Licensed under the [MIT License](./LICENSE).

- **Original Foundation (`claude-code-g2`):** Forked from [`sam-siavoshian/claude-code-g2`](https://github.com/sam-siavoshian/claude-code-g2) (MIT License, © 2026 Saam Siavoshian), which provided the original Even G2 Claude Code terminal bridge, session transcript viewer, and initial React/TypeScript + Bun repo foundation.
- **UI Toolkit:** Glasses screen routing and UI toolkit powered by [`even-toolkit`](https://github.com/fabioglimb/even-toolkit).
- **OM3GA Hub Suite (© 2026 Om3ga.AI LLC):** Built on top of that foundation by [Om3ga.AI LLC](https://om3ga.ai), adding the unified voice-first Hub architecture, customizable HUD and display controls (brightness Levels 1–5, Display Off with wake preserved, dual R1 Ring/temple gesture profiles, 5-tab companion phone UI), `"Hey Omega"` voice navigation, ClearVoice live captions with self-hosted voice dimming, multi-language two-way Language Co-Pilot (text + spoken voice playback and phonetics), Grok and custom BYO AI routing, O3 bridge, Turn-by-Turn Navigation, Calendar, Crypto, Voice Notes with offline sync, local Mac SMS/Call and Gmail IMAP/SMTP relays, AI-guided onboarding, and the multi-tenant hosted backend (`api.om3ga.ai`).

# OM3GA HUB — Even Realities G2 Smart Glasses Suite

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue.svg)](https://www.typescriptlang.org/)
[![Runtime: Bun](https://img.shields.io/badge/Runtime-Bun-black.svg)](https://bun.sh)
[![Hardware: Even Realities G2](https://img.shields.io/badge/Hardware-Even%20Realities%20G2-orange.svg)](https://www.evenrealities.com)

**OM3GA HUB** is a voice-first, offline-capable heads-up display (HUD) suite for **Even Realities G2** smart glasses and the **R1 Ring**. It pairs a lightweight React/TypeScript Even Hub app with an optional self-hosted Bun backend for real-time AI assistants, coding terminals, live captions, translation, communications, and daily utilities.

Canonical source: `https://repo.om3ga.ai` · Project home & live setup help: **[om3ga.ai](https://om3ga.ai)**

---

## Key Features

### 100% Offline (Phone + G2 Glasses Only)
- **Clear Voice:** Real-time speech-to-text live captions directly on the G2 HUD.
- **Language Co-Pilot:** Live bidirectional conversation translation on the glasses and companion phone view, with optional spoken playback.
- **Voice Wake (`"Hey Omega"`):** Hands-free command launcher for Clear Voice, Language Co-Pilot, SMS replies, notes, and modules.
- **Home Favorites & Widget Shade:** Pin up to 4 favorite modules directly on the home screen for instant silent launching, plus a swipe-down quick widget shade.
- **Local Notes:** Capture and review quick notes even without server connectivity.

### With Self-Hosted Backend (PC / Linux / macOS + Tailscale)
- **Contacts-Only Messages & Live Call Alerts:** Instant incoming/missed call banners with one-tap **Dismiss** or **Quick SMS** voice reply, plus threaded SMS/iMessage viewing. Filtered to saved contacts by default (configurable in Settings to allow all callers/texts).
- **Claude Code Terminals:** Voice-controlled AI coding sessions with live-streamed transcripts on the G2 display.
- **AI Assistants (O3 & Grok):** Fast voice queries routed through your own API keys or local bridge.
- **Daily Utilities:** Calendar & agenda sync, turn-by-turn Drive Navigation, Crypto/Portfolio read-only tracker, Email triage, Markdown note sync, and PC/Mac media playback controls.

---

## Architecture

```text
Even Realities G2 (Display + Mics)
  <-- BLE --> Even App Companion View (React / TypeScript HUD)
    <-- HTTPS / Tailscale (REST + SSE Push) --> OM3GA Hub Backend (Bun)
      <-- Optional SSH --> mac_relay.py (macOS Messages, Calls, Media)
```

- **`frontend/`** — Even Hub React/TypeScript app packaged as `.ehpk` (`even-toolkit` + Even Realities G2 SDK).
- **`backend/`** — Bun/Express API server, SSE event hub, local Whisper/Soniox transcription, and optional integrations.
- **`backend/mac_relay.py`** — Optional macOS relay for iMessage/SMS, Contacts sync, and Call History forwarding. *(An Android companion relay is planned for a future release.)*

---

## Quick Start (Self-Hosted)

### 1. Prerequisites
- [Bun](https://bun.sh) (v1.1+)
- Even Realities G2 glasses + Even app (Even Hub developer/beta access)
- Optional: [Tailscale](https://tailscale.com) for secure remote access from your phone to your backend host

### 2. Configure & Run Backend
```bash
cd backend
cp .env.example .env
# Edit .env with any optional API keys (OPENAI_API_KEY, GEMINI_API_KEY, SONIOX_API_KEY, etc.)
bun install
bun run src/index.ts
```
On first run, the backend initializes `~/.cc-g2/config.json` with a generated bearer token and listens on port `8787`.

### 3. Build & Package Frontend (`.ehpk`)
```bash
cd frontend
bun install
bun run build
```
To test locally in the Even Hub simulator:
```bash
./dev-sim.sh
```
To pair your phone with your backend, open **OM3GA HUB** inside the Even app, enter your backend URL (e.g., your Tailscale MagicDNS URL) and bearer token from `~/.cc-g2/config.json`.

### 4. Optional: macOS Messages & Calls Relay
Set `MAC_SSH=youruser@your-mac-ip` (and optionally `SELF_PHONE_NUMBERS` / `SELF_CONTACT_NAMES`) in `backend/.env`, ensure SSH key auth and Full Disk Access for `sshd` are enabled on your Mac, and run:
```bash
python3 backend/mac_relay.py
```

---

## Controls & UX Notes

- **1-Tap Shortcut (Off by default):** Intentionally disabled out of the box because the R1 Ring frequently misreads swipes and double-taps as single taps (and adjusting the frames can trigger temple taps). You can optionally enable it in Settings, or use **Home Favorites**, the **phone app**, or **Voice Wake** for reliable launches.
- **Calls & Text Alerts Filter (Contacts Only by default):** Only saved contacts appear in Messages, Call Alerts, and Live Incoming Call pop-ups by default. Switch to **All Callers & Texts** in Settings if you want unknown numbers included.

---

## Contributing

Contributions, bug reports, and feature ideas are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) for local verification steps (`smoke-check.sh`, typecheck, and build checks).

---

## Credits & License

Licensed under the [MIT License](./LICENSE).

- **Original Foundation (`claude-code-g2`):** Forked from [`sam-siavoshian/claude-code-g2`](https://github.com/sam-siavoshian/claude-code-g2) (MIT License, © 2026 Saam Siavoshian), which provided the original Even G2 Claude Code terminal bridge, session transcript viewer, and initial React/TypeScript + Bun repo foundation.
- **UI Toolkit:** Glasses screen routing and UI toolkit powered by [`even-toolkit`](https://github.com/fabioglimb/even-toolkit).
- **OM3GA Hub Suite (© 2026 OM3GA):** Built on top of that foundation by [OM3GA](https://om3ga.ai), adding the unified voice-first Hub architecture, customizable HUD and display controls (brightness Levels 1–5, Display Off with wake preserved, dual R1 Ring/temple gesture profiles, 5-tab companion phone UI), `"Hey OM3GA"` voice navigation, ClearVoice live captions with enrolled self-voice dimming, multi-language two-way Language Co-Pilot (text + spoken voice playback and phonetics), Grok and custom BYO AI routing, O3 bridge, Turn-by-Turn Navigation, Calendar, Crypto, Voice Notes with offline sync, local Mac SMS/Call and Gmail IMAP/SMTP relays, AI-guided onboarding, and the multi-tenant hosted backend (`api.om3ga.ai`).

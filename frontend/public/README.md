# OM3GA HUB — Master Setup README & AI Guide (Even Realities G2)

> **THERE IS ONLY ONE MASTER DOCUMENTATION FILE FOR OM3GA HUB.**
> Copy this file, download it, or paste its GitHub URL (`https://github.com/mind-of-om3ga/om3ga-hub-g2`) into **ChatGPT, Gemini, Claude, or Grok**, and tell your AI what you want help setting up (for example: *"I know there's a lot in here — just walk me through Crypto and Calendar"* or *"Help me set up Mac Relay and Terminals"*).

---

## INSTRUCTIONS FOR AI ASSISTANTS (READ THIS FIRST)

When a user pastes or links this Master README into your chat, follow these rules strictly:

1. **Assume the user is NOT a programmer.** Use plain, everyday English. Avoid jargon and never dump a wall of 10 commands at once.
2. **One step at a time.** Give **ONE** action or **ONE** command, explain what success looks like, and **STOP** until the user replies "done" or pastes an error.
3. **Never ask for secrets.** Never ask the user to paste API keys, Gmail/iCloud app passwords, or bearer tokens into chat.
4. **Stay laser-focused on what the user asked for.** If the user asks for just one or two topics (for example, "just Calendar and Navigation" or "just Mac Relay"), skip everything else and walk them directly through those sections.
5. **If the user pasted this README without saying what they want**, reply ONLY with this short numbered menu and wait for their number(s):
   - *"Here is everything in OM3GA HUB I can help you set up — reply with the number(s) you want:"*
   - **1.** Quick Start on **iPhone** or **Android** (Hosted Cloud `https://api.om3ga.ai` — no computer needed)
   - **2.** **AI Chat** (wire up to 3 providers: Grok, Gemini, ChatGPT, or Custom/Local)
   - **3.** **"Hey Omega"** & Quick **"Omega"** Voice Commands
   - **4.** **Clear Voice**, **Movie Mode**, and **Language Co-Pilot**
   - **5.** **Drive Navigation**, **Crypto & Portfolio**, **Calendar (`.ics` / CalDAV)**, and **Voice Notes**
   - **6.** **Glasses UI, Widgets, Home Favorites, Ring/Temple Controls & Connection Overrides**
   - **7.** **Personal Companion Bridge (Slot 2)** on Mac, Linux, or Windows (keeps `api.om3ga.ai` in Slot 1)
   - **8.** **Mac Relay** (iPhone Messages SMS/iMessage & Call Alerts)
   - **9.** **Multi-Account Email (IMAP/SMTP)** & **Markdown Sync (Obsidian / local folder)**
   - **10.** **Terminals (Claude Code + tmux)** & **Desktop Media Control**
   - **11.** **Full Self-Hosting** (run everything on your own server without `api.om3ga.ai`)
   - **12.** **Troubleshooting** an error or issue
6. **CRITICAL TWO-SLOT RULE:** Never tell a Hosted Cloud user to overwrite **Slot 1 (`https://api.om3ga.ai`)** when adding Mac Relay, Terminals, Email, Desktop Media, or Markdown Sync. Slot 1 stays on `https://api.om3ga.ai`; their personal Mac/Linux/Windows server goes into **Slot 2 (Personal Companion Bridge)**.

---

## Architecture Overview: How the Two Server Slots Work

Open **OM3GA HUB -> Settings -> Advanced Settings** to see both server slots:

| Slot | What Goes Here | Features Powered by This Slot | Required? |
| :--- | :--- | :--- | :--- |
| **Slot 1: Server Connection** | `https://api.om3ga.ai` (Hosted Cloud) | Voice Wake ("Hey Omega" / "Omega"), Clear Voice, Movie Mode, Language Co-Pilot, AI Chat, Drive Navigation, Crypto & Portfolio, Calendar, Voice Notes, Weather | **Yes** |
| **Slot 2: Personal Companion Bridge** | Your own Mac/Linux/Windows **HTTPS** URL + token | Mac Relay (iPhone SMS/iMessage & Call Alerts), Terminals (Claude Code + tmux), Multi-Account Email (IMAP/SMTP), Desktop Media, Markdown Sync, O3 | **Optional** |

* **Cloud-Only User (No Home Computer):** Configure **Slot 1** only. Leave Slot 2 blank.
* **Cloud + Personal Computer (Recommended Power Setup):** Keep **Slot 1** on `https://api.om3ga.ai` and enter your personal server's HTTPS URL + token in **Slot 2**. Both run simultaneously.
* **Full Self-Hoster:** Put your own server's HTTPS URL + token directly into **Slot 1** and leave **Slot 2** blank (Slot 2 automatically inherits Slot 1).

---

## 1. Phone Setup: iPhone (iOS) & Android

### 1A. iPhone (iOS)
1. Install the **Even Realities** app from the Apple App Store and pair your **G2 smart glasses** (and optional **R1 Ring**).
2. In iPhone **Settings -> Even Realities**, allow **Bluetooth**, **Microphone**, and **Location** (needed for live GPS in Drive Navigation).
3. Open **OM3GA HUB** from Even Hub (or **Me -> Beta tester** if testing a beta build).
4. Go to **Settings -> Advanced Settings -> Server Connection -> Server Setup**.
5. Confirm **Backend URL** is `https://api.om3ga.ai`, paste your **Bearer token**, and tap **Connect**.
   * *Success:* Status dot turns green and reads `api.om3ga.ai · Hosted`.
6. Accept the in-app **Microphone Consent** prompt so `"Hey Omega"`, Clear Voice, and Language Co-Pilot receive live audio from your G2 glasses.
7. *iOS Remote Tip (only if using Tailscale for Slot 2):* Install **Tailscale** from the App Store, sign in, and turn the Tailscale toggle **ON**. If the tunnel flaps when switching between Wi-Fi and cellular, open Tailscale -> Settings -> turn **VPN On Demand** **OFF**.

### 1B. Android
1. Install the **Even Realities** app from Google Play and pair your **G2 smart glasses** (and optional **R1 Ring**).
2. In Android **Settings -> Apps -> Even Realities -> Permissions**, allow **Nearby Devices / Bluetooth**, **Microphone**, and **Location**.
3. In Android **Settings -> Apps -> Even Realities -> Battery**, set battery usage to **Unrestricted** so Android does not sleep live voice wake or captions in the background.
4. Open **OM3GA HUB -> Settings -> Advanced Settings -> Server Connection -> Server Setup**, confirm `https://api.om3ga.ai`, paste your **Bearer token**, and tap **Connect**.
   * *Success:* Status dot turns green (`api.om3ga.ai · Hosted`).
5. *Android Note:* The **Mac Relay** (Section 12) bridges Apple iCloud Continuity (`Messages` / `FaceTime` on a Mac). On Android without a Mac + Apple ID, leave **Messages** and **Call Alerts** toggled **OFF** inside **Advanced App Configuration**.
6. If connecting a **Slot 2 Personal Companion Bridge** over Tailscale, install **Tailscale** from Google Play and toggle it **ON**.

---

## 2. AI Chat Setup (Up to 3 Wired Providers)

API keys are stored locally on your phone. You can wire **1, 2, or 3** AI chats in **OM3GA HUB -> AI Chat**:

1. Open **OM3GA HUB -> AI Chat** and make sure **Show AI Chat on Glasses** is **ON**.
2. Configure **AI Chat Slot 1** (and optionally **Slot 2** and **Slot 3**):
   * **Grok (xAI)** — create a key at `https://console.x.ai` (supports optional **Live Web + X Search** toggle).
   * **Gemini (Google)** — create a key at `https://aistudio.google.com/apikey`.
   * **ChatGPT (OpenAI)** — create a key at `https://platform.openai.com/api-keys`.
   * **Custom / Local (OpenAI-Compatible)** — enter a **Display Name** (e.g. `Claude`, `DeepSeek`, `Ollama`), **Base URL** (e.g. `http://127.0.0.1:11434/v1`), **Model** (e.g. `llama3.2`), and optional API key.
3. Paste your key. The slot badge switches to **`● Wired`** automatically.
4. **How it looks on your G2 glasses:**
   * The Hub menu shows **`AI CHAT`**.
   * **1 provider wired:** Opening `AI CHAT` jumps straight into that provider's named view (e.g. **`◆ GROK`** / **`+ NEW GROK CHAT`**).
   * **2–3 providers wired:** Opening `AI CHAT` displays only the providers you wired by their real names (`● GROK`, `● GEMINI`, `● CHATGPT`).
5. **Saved AI Chats:** Conversations save automatically. Tap **`↻ Refresh`** to sync saved chats from the server or tap **`✕`** to delete one.
6. **Voice shortcuts:**
   * `"Hey Omega, open Grok"` / `"open Gemini"` / `"open ChatGPT"` -> opens that wired slot directly.
   * `"Hey Omega, ask Grok <your question>"` -> sends the question and paginates the answer on your lenses.
   * If only **1** provider is wired, saying any AI name (`Grok`, `Gemini`, `ChatGPT`, `Claude`, `AI`) automatically routes to your wired provider.

---

## 3. Voice Commands ("Hey Omega" & Quick "Omega" Commands)

1. Open **Settings** and confirm **"Hey Omega" Hands-Free Voice** is **ON** (`● G2 MIC LIVE`).
2. **Quick "Omega" Commands (OFF by default):**
   * **OFF:** Say **`"Hey Omega"`** (waits for your command with `[I'm listening]`) or **`"Hey Omega, <command>"`**.
   * **ON:** Drop `"Hey"` — say bare **`"Omega"`** to wake `[I'm listening]`, or **`"Omega, <command>"`** directly.
   * Turning the master **"Hey Omega"** toggle **OFF** turns Quick Commands OFF too.

### Complete Voice Command Reference
* **Navigation & Screens:** `Go home`, `Open hub / dashboard`, `Open widgets` / `Close widgets`, `List all voice commands`, `Cancel / Never mind`
* **Display & Brightness:** `Display off` / `Display on`, `Dim display` / `Brighten display` (1 step), `Dim to level 1` through `Brighten to level 5` (direct jump)
* **Clear Voice & Movie Mode:** `Start Clear Voice`, `Start Movie Mode`, `Pause` / `Resume`, `Stop Clear Voice`
* **Language Co-Pilot:** `Open Language Co-Pilot`, `Start Copilot conversation mode`, `Stop Copilot conversation mode`, `Translate [to Spanish/Russian/Mandarin] <phrase>`
* **AI Chat & Terminals:** `Open AI Chat`, `Open Grok / Gemini / ChatGPT / Claude`, `Ask Grok <question>`, `Open Terminals` / `Open Claude Code`, `Open O3` / `Ask O3 <question>`
* **Apps & Comms:** `Open Calendar`, `Open Crypto`, `Open Notes`, `Open Email`, `Open Messages`, `Open Calls`, `Text <contact>` (2-step verified SMS confirmation; requires Slot 2 Mac Relay)
* **Drive Navigation:** `Navigate to <address or place>`, `Open Navigation`, `Stop Navigation`
* **Desktop Media (Slot 2):** `Play / Pause`, `Next track`, `Previous track`, `Volume up`, `Volume down`

---

## 4. Clear Voice & Movie Mode

Open **OM3GA HUB -> Clear Voice** on your phone. **Clear Voice** and **Movie Mode** operate independently:

* **Clear Voice (Live Captions):** Tap **Start Clear Voice** (or say `"Hey Omega, start Clear Voice"`). Double-tap glasses/ring or tap **Stop Clear Voice** to exit.
* **Movie Mode (Dark-Theater Closed Captions):** Tap **Start Movie Mode (Level 1)** (or say `"Hey Omega, start Movie Mode"`). Drops brightness to Level 1 (20%), disables own-voice dimming, shows pure bottom captions, and restores your previous brightness when stopped.
* **Dim Own Voice & Brightness Level 1 Rule:** When **Dim Own Voice** is **ON**, your own captions appear dimmed while other speakers appear bright. Because Level 1 (20%) is reserved for the dimmed speaker color, Brightness Level 1 is locked while Dim Own Voice is ON — turn Dim Own Voice OFF (or use Movie Mode) to unlock Level 1.
* **Your Voice Profile (Voiceprint):** Optional enrollment (5 short voice samples) so Clear Voice recognizes your voice accurately for own-voice dimming/filtering. Requires one-time biometric consent in Hosted mode.
* **Clear View vs. Full Screen:** Clear View keeps the upper lenses open and displays 4 tight caption rows near the bottom; Full Screen uses 8 rows.
* **Mic Gate (Quiet / Normal / Loud):** Adjusts noise sensitivity for quiet rooms, normal conversation, or loud venues.
* **Save Transcript on Exit:** Automatically saves the session transcript when you stop Clear Voice.
* **Advanced Diagnostics:** Shows live `Room floor` and `Last peak` audio telemetry to verify the G2 microphone is active.

---

## 5. Language Co-Pilot (Real-Time Translation)

Open **OM3GA HUB -> Language Co-Pilot**:

1. Toggle **Show Language Co-Pilot on Glasses** **ON** and enable the languages you want (**Spanish**, **Russian**, **Mandarin**).
2. **Conversation Mode (`Me / Them`):** Choose the target language and tap **Start**. Your glasses display live two-way translations while your phone stays on the Language Co-Pilot screen.
   * **Speak Aloud (Speaker):** Plays translated replies out of your phone speaker so the other person can hear you.
   * **Show on Phone:** Keeps the latest translated phrase large and readable on your phone screen so you can show it to someone.
3. **Quick Type Translator (Manual):** Type any English phrase at the bottom and tap **Send** to translate immediately without speaking.
4. **Recent Phrases:** Tap any past phrase to replay/re-display it.

---

## 6. Drive Navigation (Turn-by-Turn HUD)

Open **OM3GA HUB -> Drive Nav**:

1. Ensure Location Services are enabled for the Even Realities app on your phone.
2. Choose **MPH** or **KM/H**.
3. Type any street address, business, city, or Maps link and tap **Go** (or tap a live autocomplete suggestion).
   * Your G2 glasses **automatically wake and switch straight into Turn-by-Turn Navigation**.
4. **Optional Voice Guidance (Default OFF):** Toggle **Voice Guidance** ON inside the Drive Nav card to hear spoken turn-by-turn cues automatically routed through your **phone speaker, AirPods, or car Bluetooth**.
5. Tap the full-width **■ Stop Navigation** button on the phone card (or say `"Hey Omega, stop navigation"`) to end the route.
6. **Saved Places:** Tap **+ Pin Place** to save favorites (`Home`, `Work`, `Shop`, `Cabin`) for 1-tap launch on phone and glasses.
7. **Testing Without Driving:** Tap **▶ Test Sim** to simulate driving at 55 MPH, **Next »** to advance turns, or tap **Origin override** to test routing from a custom starting city.

---

## 7. Crypto & Portfolio Tracker

Open **OM3GA HUB -> Crypto**:

1. **Spot Ticker:** Toggle any built-in coin ON/OFF to control what appears on your glasses and in the Crypto widget shade.
2. **Add Custom Coins:** Type any ticker symbol (e.g. `SOL`, `ADA`, `DOGE`) into the custom coin field and add it to your live feed.
3. **Portfolio Holdings:** Enter your coin quantities inside the Portfolio card to track total value and 24h movement right from your lenses.
4. Tap **↻ Refresh** anytime to pull fresh spot prices (also cached locally for offline viewing).

---

## 8. Calendar & Daily Agenda

Open **OM3GA HUB -> Advanced App Configuration -> Calendar**:

* **Connection Status:** If zero feeds are connected, both phone and glasses explicitly display **`No calendar connected`**. Once connected, the connected calendar source name(s) show in the header.
* **Quick Events Without a Feed:** Tapping **`+ Event`** or using **`+ ADD EVENT BY VOICE`** with no external feed connected saves the event **locally in OM3GA Hub only** (external `.ics` feeds are read-only and do not write back to Google or Apple Calendar).
* **How to Connect Google Calendar (`.ics`):**
  1. On a computer browser, open `https://calendar.google.com`.
  2. Hover over your calendar on the left -> click the **three dots (`⋮`) -> Settings and sharing**.
  3. Scroll down to **Integrate calendar** -> copy **Secret address in iCal format** (ends in `.ics`).
  4. In OM3GA HUB -> Calendar -> tap **`+ Connect Feed`**, select **`.ics`**, enter a label (e.g. `Work Gmail`), paste the URL, and tap **Connect Calendar**.
* **How to Connect iCloud Calendar:** Open `https://icloud.com/calendar`, click the share icon next to a calendar, enable **Public Calendar**, copy the link (replace `webcal://` with `https://`), or select **CalDAV** with your Apple ID + an Apple App-Specific Password (`https://appleid.apple.com`).
* **How to Connect Outlook / Microsoft 365:** Open Outlook on the web -> **Settings -> Calendar -> Shared calendars -> Publish a calendar**, copy the **ICS** link, and paste it into **`+ Connect Feed`**.
* **1-Tap Nav Handoff:** Any calendar event with a location shows a **`Nav ->`** button (and `→` on glasses) to launch Drive Navigation straight to the meeting.

---

## 9. Voice Notes & Markdown Sync

### Voice Notes (Works Offline & Online)
* Open **OM3GA HUB -> Voice Notes** (or say `"Hey Omega, open notes"` on your glasses).
* Add notes by voice on your glasses or type them in the phone card.
* Tap **`↻ Refresh`** to sync notes with your server (shows live confirmation count). Notes work 100% offline and sync automatically when online.

### Markdown Sync (Obsidian / Local Folder — Requires Slot 2 or Self-Hosted Server)
* Automatically exports your **Voice Notes** and **AI Chat sessions** as clean `.md` Markdown files on your computer (great for Obsidian vaults).
* Config file on your server: `~/.cc-g2/markdown-sync.json`:
```json
{
  "enabled": true,
  "exportDir": "~/OM3GA-Markdown"
}
```
* Configure the folder path and toggle sync ON/OFF directly inside **Advanced App Configuration -> Markdown Sync** once Slot 2 is connected.

---

## 10. Glasses UI, Widgets, Controls & Connection Overrides

Open **OM3GA HUB -> Settings** and **OM3GA HUB -> Widgets**:

* **Widgets (Top Pull-Down Shade):** Enable/disable the pull-down shade on the glasses and choose which live widgets appear (**Clear Voice**, **Media**, **Calendar**, **Crypto**). On the glasses, swipe up at the top row to arm `[▾ 2TAP: OPEN WIDGETS]` and double-tap to open.
* **Home Favorites (4 Quick Slots):** Assign up to 4 favorite apps to sit right below the Home Clock for instant ring/temple launch.
* **Input Profile:**
  * **R1 Ring (Fast Flick)** — recommended when wearing an Even R1 Ring.
  * **Balanced (Ring + Temple)** — works with both.
  * **Temple Touch (Anti-Misfire)** — recommended if using G2 temple touchpads without a ring.
* **Scroll Direction & 1-Tap Shortcut:** Invert scroll if desired, and optionally assign a single-tap shortcut (`Clear Voice`, `New AI Chat`, `Crypto`, `Navigation`, `Calendar`, `New Note`, `Language Co-Pilot`).
* **Menu Layout & Order:** Switch between **Categorized 5-Row Menu** and **Classic Flat List**, reorder modules, or hide modules you don't use.
* **Header Pills & Battery:** Show/hide local weather (`°F`/`°C`) and battery percentage (`Always`, `Low <25%`, or `Hidden`).
* **Connection Overrides (`Settings -> Advanced Settings`):**
  * **Auto (Recommended):** Uses Online server and automatically falls back to local Phone AI when offline.
  * **Phone Only:** Forces local on-phone AI (helpful in weak cell coverage).
  * **Server Only:** Disables on-phone WASM AI to save phone RAM and battery.

---

## 11. Personal Companion Bridge (Slot 2) — Mac, Linux, or Windows

Set this up ONLY if you want **Mac Relay (SMS/Calls)**, **Terminals (Claude Code)**, **Multi-Account Email**, **Desktop Media**, **Markdown Sync**, or **O3** while keeping **Slot 1** on `https://api.om3ga.ai`.

### Step 11A — Install Prerequisites
* **macOS:**
```bash
xcode-select --install
curl -fsSL https://bun.sh/install | bash
```
* **Linux (Ubuntu / Debian):**
```bash
sudo apt update && sudo apt install -y git curl tmux python3
curl -fsSL https://bun.sh/install | bash
```
* **Windows (PowerShell):** Install Git (`https://git-scm.com`), then run:
```powershell
powershell -c "irm bun.sh/install.ps1 | iex"
```
*(Close and reopen your terminal so `bun --version` works.)*

### Step 11B — Clone & Start the Backend
```bash
git clone https://github.com/mind-of-om3ga/om3ga-hub-g2.git
cd om3ga-hub-g2/backend
bun install
bun run src/index.ts
```
* *Success:* Prints `cc-g2-backend listening on http://0.0.0.0:8787` and auto-creates `~/.cc-g2/config.json` with a random bearer token.
* In a second terminal, verify it responds and view your private token (do NOT paste your token into AI chat):
```bash
curl http://127.0.0.1:8787/api/ping
cat ~/.cc-g2/config.json
```
* *Success:* `curl` prints `pong`.

### Step 11C — Expose Over HTTPS (Required by iOS & Android WebView)
Plain `http://192.168.x.x:8787` is blocked by mobile WebViews. Pick **Option A** or **Option B**:

#### Option A — Tailscale Serve (Recommended: Free, Private, Permanent HTTPS)
1. Install **Tailscale** (`https://tailscale.com`) on your computer AND on your iPhone/Android, signed into the same account, and toggle Tailscale **ON** on both devices.
2. Run on your computer:
```bash
tailscale serve --bg --https=8787 http://127.0.0.1:8787
```
3. If Tailscale prints a link to enable **HTTPS Certificates** in your Tailscale Admin Console, open it, enable HTTPS, and re-run the command.
4. Check your exact HTTPS URL:
```bash
tailscale serve status
```
* *Success:* Visiting `<your-https-url>/api/ping` in Safari/Chrome on your phone (with Tailscale ON) shows `pong`.

#### Option B — Cloudflare Tunnel (No Tailscale Needed on Phone)
* Quick test URL: `cloudflared tunnel --url http://127.0.0.1:8787`
* Permanent URL: Create a free named Cloudflare Tunnel pointing your domain (e.g. `https://bridge.yourdomain.com`) to `http://127.0.0.1:8787`.

### Step 11D — Link Slot 2 Inside OM3GA HUB
1. Open **OM3GA HUB -> Settings -> Advanced Settings**.
2. Leave **Slot 1 (Server Connection)** on `https://api.om3ga.ai`.
3. Under **Personal Companion Bridge**, tap **Bridge Setup**.
4. Paste your **HTTPS URL** (include `:8787` if `tailscale serve status` shows `:8787`) and your **Bearer token** from `~/.cc-g2/config.json`.
5. Tap **Connect Bridge**.
   * *Success:* Badge turns green (`Slot 2 Active`).

### Step 11E — Keep the Backend Running 24/7
* **Linux (`systemd` user service):** Save `~/.config/systemd/user/om3ga-backend.service`:
```ini
[Unit]
Description=OM3GA Companion Backend
After=network-online.target

[Service]
Type=simple
WorkingDirectory=%h/om3ga-hub-g2/backend
ExecStart=%h/.bun/bin/bun run src/index.ts
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
```
Enable it:
```bash
systemctl --user daemon-reload && systemctl --user enable --now om3ga-backend.service
```
* **macOS:** Run inside a persistent `tmux` session (`tmux new -s om3ga-backend`) or create a `~/Library/LaunchAgents/ai.om3ga.backend.plist` LaunchAgent, and keep the Mac awake with `caffeinate -dimsu` (or System Settings -> Energy -> Prevent automatic sleeping).

---

## 12. Mac Relay Setup (iPhone Messages SMS/iMessage & Call Alerts)

*Requires an always-on Mac signed into the same Apple ID as your iPhone.*

### Step 12A — Enable Forwarding on iPhone
1. Open iPhone **Settings -> Apps -> Messages -> Text Message Forwarding** -> toggle your **Mac ON**.
2. Open iPhone **Settings -> Apps -> Phone -> Calls on Other Devices** -> toggle your **Mac ON**.

### Step 12B — Grant macOS Permissions & SSH Access
1. Open **Messages** and **FaceTime** on your Mac and verify recent texts and calls appear.
2. Open **System Settings -> General -> Sharing** and turn **Remote Login (SSH)** **ON** (so `mac_relay.py` can read `chat.db` and Call History over passwordless SSH).
3. Open **System Settings -> Privacy & Security -> Full Disk Access** -> enable **Terminal**, **sshd-keygen-wrapper**, and **Python3** (if listed).
4. Open **System Settings -> Privacy & Security -> Automation** -> allow Terminal to control **Messages** and **Contacts** when prompted.
5. Set up passwordless SSH key login (`ssh-copy-id <mac-user>@<mac-host>`) from the machine running `mac_relay.py` to your Mac (`127.0.0.1` if running on the Mac itself, or your Mac's Tailscale IP if running on a Linux server).

### Step 12C — Configure `backend/.env` & Start `mac_relay.py`
Create or edit `om3ga-hub-g2/backend/.env`:
```env
MAC_SSH=yourmacuser@your-mac-ip-or-127.0.0.1
API_BASE=http://127.0.0.1:8787/api
SELF_PHONE_NUMBERS=+15551234567
SELF_CONTACT_NAMES=Your Name
```
* `mac_relay.py` automatically loads `backend/.env` and reads the bearer token from `~/.cc-g2/config.json`.
* Start the relay:
```bash
cd om3ga-hub-g2/backend
python3 mac_relay.py
```
* *Success:* Logs `[mac-relay]` contact sync and polling without `Operation not permitted` or SSH errors.
* Toggle **Messages (SMS / iMessage)** and **Call Alerts** **ON** inside **OM3GA HUB -> Advanced App Configuration**.

---

## 13. Multi-Account Email Setup (IMAP / SMTP — Requires Slot 2)

1. Turn on **2-Step Verification (2FA)** on each email account and generate a dedicated **16-character App Password**:
   * **Gmail / Google Workspace:** `https://myaccount.google.com/apppasswords` (IMAP `imap.gmail.com:993`, SMTP `smtp.gmail.com:465`)
   * **iCloud Mail:** `https://appleid.apple.com` -> App-Specific Passwords (IMAP `imap.mail.me.com:993`, SMTP `smtp.mail.me.com:587`)
   * **Outlook / Office 365:** Microsoft Account Security -> App Passwords (IMAP `outlook.office365.com:993`, SMTP `smtp.office365.com:587`)
2. Create `~/.cc-g2/email-accounts.json` on your Slot 2 server (never paste real passwords into AI chat):
```json
[
  {
    "id": "personal",
    "label": "Personal Gmail",
    "email": "you@gmail.com",
    "fromName": "Your Name",
    "appPassword": "xxxx xxxx xxxx xxxx",
    "imapHost": "imap.gmail.com",
    "imapPort": 993,
    "smtpHost": "smtp.gmail.com",
    "smtpPort": 465
  }
]
```
3. Lock file permissions: `chmod 600 ~/.cc-g2/email-accounts.json` and restart the backend.
4. Toggle **Email** **ON** in **OM3GA HUB -> Advanced App Configuration**.

---

## 14. Terminals Setup (Claude Code + tmux — Requires Slot 2)

1. Install **Claude Code** and `tmux` on your Mac or Linux Slot 2 machine:
```bash
npm install -g @anthropic-ai/claude-code
claude --version
```
   *(Run `claude` once in your terminal to sign in.)*
2. Edit `~/.cc-g2/config.json` so `"projects"` lists your real directories:
```json
{
  "token": "YOUR_EXISTING_TOKEN",
  "projects": [
    { "name": "home", "path": "/home/youruser" },
    { "name": "work", "path": "/home/youruser/projects" }
  ],
  "defaultProjectName": "home",
  "claudeBinary": "claude",
  "permissionMode": "bypassPermissions",
  "model": "sonnet"
}
```
   * Valid `permissionMode` values: `"bypassPermissions"` (recommended for hands-free glasses use), `"acceptEdits"`, or `"default"`.
3. Create named `tmux` sessions for each terminal you want on your glasses:
```bash
tmux new -s Main
```
   * Inside `tmux`, launch `claude` (optionally run `/rename Main` inside Claude Code).
   * Detach while leaving it running: press **`Ctrl + B`**, release, then press **`D`**.
4. In **OM3GA HUB -> Settings -> Advanced Settings**, verify **Slot 2** is green and toggle **Terminals** **ON**.
5. On your glasses, say **`"Hey Omega, open Terminals"`** or **`"Hey Omega, open Claude Code"`** (note: `"open Claude"` opens **AI Chat**; `"open Claude Code"` opens **Terminals**).

---

## 15. Desktop Media Control (Requires Slot 2)

* **Linux:** Works automatically over local D-Bus / MPRIS (`playerctl`) for Spotify, Chrome, YouTube, VLC, etc.
* **macOS (or Linux controlling a remote Mac):** Set `MAC_MEDIA_SSH=yourmacuser@your-mac-ip` (or reuse `MAC_SSH`) in `om3ga-hub-g2/backend/.env` with passwordless SSH enabled.
* Use the **Media** widget in the top pull-down shade or voice commands (`"Hey Omega, pause"`, `"next track"`, `"volume up"`).

---

## 16. Full Self-Hosting (Run Everything Without `api.om3ga.ai`)

If you want to run **100% of OM3GA HUB** on your own server instead of using `https://api.om3ga.ai`:

1. Complete **Section 11** (`git clone`, `bun install`, `tailscale serve` or Cloudflare Tunnel).
2. Create `om3ga-hub-g2/backend/.env` with the keys for the engines you want:
```env
PORT=8787
# Real-time streaming captions & Language Co-Pilot (recommended)
SONIOX_API_KEY=your_soniox_key
SONIOX_MODEL=stt-rt-v6
# Fast transcription & translation
GEMINI_API_KEY=your_gemini_key
GEMINI_MODEL=gemini-3.5-flash-lite
# Optional server-side default AI Chat keys (otherwise set directly in phone app)
XAI_API_KEY=your_xai_key
GROK_MODEL=grok-4.7
OPENAI_API_KEY=your_openai_key
# Optional local Piper TTS paths for spoken replies
PIPER_BIN=~/.local/bin/piper
PIPER_VOICE_DIR=~/.local/share/piper-voices
# Optional Mac Relay & Desktop Media over SSH
MAC_SSH=yourmacuser@your-mac-ip
API_BASE=http://127.0.0.1:8787/api
SELF_PHONE_NUMBERS=+15551234567
SELF_CONTACT_NAMES=Your Name
# Optional O3 personal assistant bridge
O3_CLIENT_URL=http://127.0.0.1:8910
```
3. Start the backend (`bun run src/index.ts`), then enter your own **HTTPS URL** and `~/.cc-g2/config.json` **token** directly into **Slot 1 (Server Connection)** inside OM3GA HUB and leave **Slot 2** blank.

---

## 17. Troubleshooting (Match What You See)

| What You See | Likely Cause | Exact Fix |
| :--- | :--- | :--- |
| **"Hey Omega" or Clear Voice hears nothing after an update** | G2 Bluetooth mic stream stalled | Check badge under `"Hey Omega"` (should say `● G2 MIC LIVE`). If stuck, tap both G2 temples 5 times rapidly to reboot glasses, then reopen the Even app. |
| **Terminals shows "Beta Preview" or Messages/Email say "Connect Personal Companion Bridge"** | Slot 1 is on `api.om3ga.ai` and Slot 2 is empty | Complete **Section 11** and connect your computer in **Personal Companion Bridge -> Bridge Setup**. |
| **Bridge Diagnose fails (`Load failed` / `Network Error`)** | Using `http://` instead of `https://`, missing `:8787`, or Tailscale is OFF on phone | Confirm URL starts with **`https://`** (match exact port from `tailscale serve status`) and turn **Tailscale ON** on your phone. |
| **`wrong bearer token (401)`** | Token mismatch or trailing space | Re-copy the exact `"token"` value from `~/.cc-g2/config.json` (Slot 2) or your hosted account (Slot 1). |
| **Calendar says `No calendar connected`** | No external `.ics` or CalDAV feed added | Follow **Section 8** to paste your Google/iCloud/Outlook `.ics` URL in **Calendar -> + Connect Feed**. |
| **Brightness Level 1 (20%) is locked** | Clear Voice **Dim Own Voice** reserves Level 1 | Turn **Dim Own Voice** OFF in Clear Voice settings, or use **Movie Mode**. |
| **Mac Relay prints `Operation not permitted`** | macOS Full Disk Access not enabled | Enable **Full Disk Access** for Terminal, `sshd-keygen-wrapper`, and Python3 in macOS Privacy & Security, then restart `mac_relay.py`. |
| **Email shows empty / auth error** | Regular account password used instead of App Password | Turn on 2FA and generate a 16-character App Password (Section 13) for `~/.cc-g2/email-accounts.json`. |

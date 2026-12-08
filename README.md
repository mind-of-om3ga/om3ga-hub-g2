# OM3GA HUB — Complete Setup & User Guide (Even Realities G2)

> **THERE IS ONLY ONE SETUP README FOR OM3GA HUB.**
> Paste this single file (or its GitHub URL: `https://github.com/mind-of-om3ga/om3ga-hub-g2`) into **ChatGPT, Gemini, or Claude**, and the AI will walk you through **iPhone, Android, AI Chat, Voice Commands, Mac Relay, Server Setup, and Terminals** one plain-English step at a time.

---

## INSTRUCTIONS FOR AI ASSISTANTS (READ THIS FIRST)

If a user pastes this README into your chat, follow these rules strictly:

1. **Assume the user is NOT technical.** Use plain, everyday English. Avoid developer jargon and never dump a wall of 10 commands at once.
2. **One step at a time.** Give **ONE** action or **ONE** command, explain what success looks like, and **STOP** until the user replies "done" or pastes an error.
3. **Never ask for secrets.** Never ask the user to paste API keys, passwords, app passwords, or bearer tokens into chat.
4. **Menu first if they did not state a goal:** If the user pasted this README without saying what they want, reply ONLY with this short numbered menu and wait for their number:
   - *"Here is what I can help you set up for OM3GA HUB — reply with a number:"*
   - **1.** Quick Start on **iPhone** or **Android** with the Hosted Cloud Server (`https://api.om3ga.ai`) — no computer needed
   - **2.** Wire up **AI Chat** (up to 3 providers: Grok, Gemini, ChatGPT, or Custom/Local)
   - **3.** Set up **"Hey Omega"** / Quick **"Omega"** Voice Commands, Clear Voice, Movie Mode, Navigation & Calendar
   - **4.** Connect your own **Server / Personal Companion Bridge (Slot 2)** on Mac, Linux, or Windows (keeps `api.om3ga.ai` in Slot 1)
   - **5.** Set up **Mac Relay** for iPhone Messages (SMS/iMessage) & Call Alerts
   - **6.** Set up **Terminals (Claude Code + tmux)** on your computer
   - **7.** Full Self-Hosting (run everything on your own server instead of `api.om3ga.ai`)
   - **8.** Fix an error or troubleshoot a problem
5. **If the user already told you what they want**, skip the menu and jump straight to that section.
6. **Two-Slot Rule (CRITICAL):** Never tell a Hosted Cloud user to overwrite **Slot 1 (`https://api.om3ga.ai`)** when adding a Mac Relay, Terminals, or Email server. Slot 1 stays on `https://api.om3ga.ai`; their personal Mac/PC goes in **Slot 2 (Personal Companion Bridge)**.

---

## Architecture Overview: How the Two Server Slots Work

Inside **OM3GA HUB -> Settings -> Advanced Settings**, there are **two independent server slots**:

| Slot | What You Put Here | What Runs Through It | Required? |
| :--- | :--- | :--- | :--- |
| **Slot 1: Server Connection** | `https://api.om3ga.ai` (Hosted Cloud) | Voice Wake ("Hey Omega" / "Omega"), Clear Voice, Language Co-Pilot, AI Chat, Calendar, Crypto, Navigation, Voice Notes, Weather | **Yes** |
| **Slot 2: Personal Companion Bridge** | Your own Mac/PC **HTTPS** URL + token | Mac Relay (iPhone SMS/iMessage & Call Alerts), Terminals (Claude Code), Multi-Account Email (IMAP), Desktop Media, O3, Markdown Sync | **Optional** |

* **Cloud-Only User (No Home Computer):** Fill in **Slot 1** only. Leave Slot 2 blank.
* **Cloud + Personal Mac/PC (Recommended Power Setup):** Keep **Slot 1** on `https://api.om3ga.ai` and add your Mac/PC HTTPS URL in **Slot 2**. Both run side by side.
* **Full Self-Hoster:** Put your own server HTTPS URL + token directly in **Slot 1** and leave **Slot 2** blank (Slot 2 automatically uses Slot 1).

---

## 1. Phone Setup: iPhone vs. Android (Hosted Cloud Quick Start)

### Step 1A — iPhone (iOS)
1. Install the **Even Realities** app from the Apple App Store and pair your **G2 smart glasses** (and optional **R1 Ring**).
2. In iPhone **Settings -> Even Realities**, make sure **Bluetooth**, **Microphone**, and **Location** (for Drive Navigation GPS) are allowed.
3. Open **OM3GA HUB** from Even Hub (or **Me -> Beta tester** if testing a beta build).
4. Go to **Settings -> Advanced Settings -> Server Connection -> Server Setup**.
5. Confirm **Backend URL** is `https://api.om3ga.ai`, paste your **Bearer token**, and tap **Connect**.
   * *Success:* Status dot turns green and says `api.om3ga.ai · Hosted`.
6. When prompted inside OM3GA HUB, allow **Microphone** access so `"Hey Omega"`, Clear Voice, and Language Co-Pilot receive live audio from your G2 glasses.
7. *iOS Tip:* Keep your iPhone nearby with Bluetooth ON. If you use **Slot 2 over Tailscale**, install the **Tailscale iOS app**, sign in, and turn the Tailscale VPN toggle **ON**. (If Tailscale flaps between Wi-Fi and cellular, open Tailscale -> Settings -> turn **VPN On Demand** OFF.)

### Step 1B — Android
1. Install the **Even Realities** app from Google Play and pair your **G2 smart glasses** (and optional **R1 Ring**).
2. In Android **Settings -> Apps -> Even Realities -> Permissions**, allow **Nearby Devices / Bluetooth**, **Microphone**, and **Location** (for Drive Navigation).
3. In Android **Settings -> Apps -> Even Realities -> Battery**, set battery usage to **Unrestricted** so Android does not kill live voice wake or captions in the background.
4. Open **OM3GA HUB**, go to **Settings -> Advanced Settings -> Server Connection -> Server Setup**, confirm `https://api.om3ga.ai`, paste your **Bearer token**, and tap **Connect**.
   * *Success:* Status dot turns green (`api.om3ga.ai · Hosted`).
5. *Android Note on Messages/Calls:* The Mac Relay in Section 5 is specifically for **iPhone + Mac iCloud Continuity** (`chat.db`). On Android, leave **Messages** and **Call Alerts** toggled OFF in **Advanced App Configuration** unless you also use an Apple ID on a Mac.
6. If you connect a **Slot 2 Personal Companion Bridge** (for Terminals, Email, or Desktop Media) over Tailscale, install the **Tailscale Android app** and toggle it **ON**.

---

## 2. AI Chat Setup (Wire Up to 3 Providers)

Your API keys stay saved on your phone. You can wire **1, 2, or 3** AI providers inside **OM3GA HUB -> AI Chat**:

1. Open **OM3GA HUB -> AI Chat** on your phone.
2. In **AI Chat Slot 1** (and optionally **Slot 2** and **Slot 3**), pick a provider:
   * **Grok (xAI)** — get a key at `https://console.x.ai` (supports Live Web + X Search)
   * **Gemini (Google)** — get a key at `https://aistudio.google.com/apikey`
   * **ChatGPT (OpenAI)** — get a key at `https://platform.openai.com/api-keys`
   * **Custom / Local (OpenAI-Compatible)** — enter a custom display name (for example `Claude`, `DeepSeek`, or `Ollama`), Base URL, Model, and optional API key.
3. Paste your API key. The badge turns **`● Wired`** automatically.
4. **How it works on your G2 glasses:**
   * Only the slots you wired show up inside **AI Chat**, by their real name (**Grok**, **Gemini**, **ChatGPT**, or your custom name).
   * If you wired **only 1** provider (e.g. Grok), opening **AI Chat** jumps straight into **`◆ GROK`**.
   * If you wired **2 or 3** providers, opening **AI Chat** shows your wired list so you can pick **`GROK`**, **`GEMINI`**, or **`CHATGPT`**.
5. **Voice commands:**
   * `"Hey Omega, open Grok"` / `"Hey Omega, open Gemini"` / `"Hey Omega, open ChatGPT"` -> jumps straight to that wired provider.
   * `"Hey Omega, ask Grok what the weather is in Phoenix"` -> asks directly and displays the answer on your lenses.
   * If only 1 provider is wired, saying any AI name routes straight to the one you wired.

---

## 3. Voice Commands, Clear Voice, Navigation & Calendar

### "Hey Omega" & Quick "Omega" Commands
* Open **OM3GA HUB -> Settings** (or the Home controls) and verify **"Hey Omega" Hands-Free Voice** is **ON** (`● G2 MIC LIVE`).
* **Quick "Omega" Commands (OFF by default):**
  * When **OFF**: always say **`"Hey Omega"`** or **`"Hey Omega, <command>"`**.
  * When **ON**: you can drop `"Hey"` and just say **`"Omega"`** by itself (to wake `[I'm listening]`) or **`"Omega, <command>"`** directly.
  * Turning the master **"Hey Omega"** toggle **OFF** automatically turns Quick Commands OFF too.
* **Everyday voice commands:**
  * `"Hey Omega, open [AI Chat / Grok / Gemini / ChatGPT / Calendar / Crypto / Navigation / Notes / Language Co-Pilot / Messages / Terminals]"`
  * `"Hey Omega, start Clear Voice"` / `"start Movie Mode"` / `"stop Clear Voice"`
  * `"Hey Omega, dim to level 1"` through `"brighten to level 5"`
  * `"Hey Omega, display off"` / `"display on"`
  * `"Hey Omega, navigate to [address or place]"` / `"stop navigation"`
  * `"Hey Omega, text [contact name]"` (requires Slot 2 Mac Relay)

### Drive Navigation
* Enter any address or business in **OM3GA HUB -> Drive Nav** and tap **Go**.
* Your G2 glasses automatically switch straight into live Turn-by-Turn Navigation (waking the display if off).
* Tap **■ Stop Navigation** in the phone app (or say `"Hey Omega, stop navigation"`) to end the route.

### Calendar & Daily Agenda
* **External Calendars (Read-Only Sync):** Open **Advanced App Configuration -> Calendar -> + Connect Feed** and paste a Google, iCloud, or Outlook secret **`.ics`** URL (or CalDAV credentials). Connected calendar names display in the header on both phone and glasses.
* **No Calendar Connected:** If no feed is linked, both phone and glasses clearly display **`No calendar connected`**. Events created via **`+ Event`** or voice without a connected feed are saved **locally in OM3GA Hub only** (they are not written back to Google or Apple Calendar).

### Input Controls (R1 Ring vs. G2 Temple Touchpads)
* **With an R1 Ring (recommended):** Keep **Input Profile** on **R1 Ring (Fast Flick)**.
* **Temple Touchpads only:** Switch **Input Profile** to **Temple Touch (Anti-Misfire)** inside Settings.

---

## 4. Server Setup: Personal Companion Bridge (Slot 2) on Mac, Linux, or Windows

Set this up ONLY if you want **Terminals (Claude Code)**, **Mac Relay (iPhone SMS & Call Alerts)**, **Multi-Account Email**, **Desktop Media**, **O3**, or **Markdown Sync** while keeping **Slot 1** on `https://api.om3ga.ai`.

### Step 4A — Install Prerequisites
* **macOS:** Install Xcode Command Line Tools (`xcode-select --install`), then install Bun:
```bash
curl -fsSL https://bun.sh/install | bash
```
* **Linux (Ubuntu/Debian):**
```bash
sudo apt update && sudo apt install -y git curl tmux
curl -fsSL https://bun.sh/install | bash
```
* **Windows:** Install **Git for Windows** (`https://git-scm.com`) and **Bun** in PowerShell:
```powershell
powershell -c "irm bun.sh/install.ps1 | iex"
```
*(Close and reopen your terminal after installing Bun so `bun --version` works.)*

### Step 4B — Download & Start the OM3GA Backend
```bash
git clone https://github.com/mind-of-om3ga/om3ga-hub-g2.git
cd om3ga-hub-g2/backend
bun install
bun run src/index.ts
```
* *Success:* Terminal prints `cc-g2-backend listening on http://0.0.0.0:8787`.
* Open a second terminal and verify it responds + read your private bearer token (do NOT paste your token into AI chat):
```bash
curl http://127.0.0.1:8787/api/ping
cat ~/.cc-g2/config.json
```
* *Success:* `curl` prints `pong`, and `config.json` prints your `"token"` value.

### Step 4C — Create a Required HTTPS URL (iOS & Android Require `https://`)
Plain `http://192.168.x.x:8787` is blocked inside the Even Realities mobile WebView. Pick **Option A** (easiest) or **Option B**:

#### Option A — Tailscale Serve (Recommended: Free, Private, Permanent URL)
1. Install **Tailscale** (`https://tailscale.com`) on your computer AND on your iPhone/Android, and sign into both with the same account.
2. Turn Tailscale **ON** on both devices.
3. On your computer, expose port `8787` over HTTPS:
```bash
tailscale serve --bg --https=8787 http://127.0.0.1:8787
```
*(Or simply `tailscale serve --bg 8787` if nothing else uses port 443 on that machine.)*
4. If Tailscale prints a link asking you to enable **HTTPS Certificates** in your Tailscale admin console, click it, turn HTTPS ON, and re-run the command.
5. Run `tailscale serve status` to see your exact HTTPS address (for example `https://my-computer.tail1234.ts.net:8787` or `https://my-computer.tail1234.ts.net`).
   * *Success:* Opening `<your-https-url>/api/ping` in your phone's browser (with Tailscale ON) prints `pong`.

#### Option B — Cloudflare Tunnel (No Tailscale Needed on Phone)
* Quick test URL (changes on restart):
```bash
cloudflared tunnel --url http://127.0.0.1:8787
```
* Permanent URL: Create a free named Cloudflare Tunnel pointing your domain (e.g. `https://bridge.yourdomain.com`) to `http://127.0.0.1:8787`.

### Step 4D — Connect Slot 2 in OM3GA HUB
1. On your phone, open **OM3GA HUB -> Settings -> Advanced Settings**.
2. Leave **Server Connection (Slot 1)** on `https://api.om3ga.ai`.
3. Tap **Bridge Setup** inside **Personal Companion Bridge**.
4. Paste your **HTTPS URL** from Step 4C and your **Bearer token** from `~/.cc-g2/config.json`.
5. Tap **Connect Bridge**.
   * *Success:* Status turns green (`Slot 2 Active`). Terminals, Messages, Call Alerts, Email, and Desktop Media unlock immediately.

### Step 4E — Keep the Backend Running 24/7 (Optional)
* **Linux (`systemd`):** Create a user/system service running `bun run src/index.ts` in `om3ga-hub-g2/backend` with `Restart=always`.
* **macOS:** Run inside a persistent `tmux` session or `launchd` LaunchAgent, and set **System Settings -> Energy** so the Mac does not sleep when plugged in (or run `caffeinate -dimsu` in a tmux pane).

---

## 5. Mac Relay Setup (iPhone Messages SMS/iMessage & Call Alerts)

*Requires an always-on Mac signed into the same Apple ID as your iPhone.*

1. **On your iPhone:**
   * Open **Settings -> Apps -> Messages -> Text Message Forwarding** and toggle your **Mac ON**.
   * Open **Settings -> Apps -> Phone -> Calls on Other Devices** and toggle your **Mac ON**.
2. **On your Mac:**
   * Open the **Messages** app and **FaceTime** app and confirm recent texts and calls appear there.
   * Open **System Settings -> Privacy & Security -> Full Disk Access** and turn **ON** for **Terminal** (and **Python3** if listed) so the relay can read `~/Library/Messages/chat.db` and Call History.
   * Open **System Settings -> Privacy & Security -> Automation** and allow **Terminal** to control **Messages** and **Contacts** when macOS prompts you.
3. **Configure & Start `mac_relay.py` on your Mac:**
   * If your backend runs on the **same Mac**, it connects to `http://127.0.0.1:8787`.
   * If your backend runs on a **separate Linux/PC server**, point `mac_relay.py` at that server's Tailscale URL + bearer token (via environment variables `OM3GA_BACKEND_URL` and `OM3GA_TOKEN` or `~/.cc-g2/config.json`).
   * Start the relay:
```bash
cd om3ga-hub-g2/backend
python3 mac_relay.py
```
   * *Success:* Output shows verified contacts synced and polling active without `Operation not permitted` errors.
4. **Enable on Glasses:** In **OM3GA HUB -> Advanced App Configuration**, toggle **Messages (SMS / iMessage)** and **Call Alerts** **ON**.

---

## 6. Terminals Setup (Claude Code + tmux on Your Glasses)

Control and voice-command live **Claude Code** sessions right from your G2 lenses.

1. **Install `tmux` and Claude Code** on the Mac or Linux machine running your Slot 2 companion backend:
```bash
npm install -g @anthropic-ai/claude-code
claude --version
```
   *(Sign in to Claude Code once by running `claude` in your terminal.)*
2. **Configure your project folder(s) in `~/.cc-g2/config.json`:**
   * Make sure `"projects"` lists at least one real directory on your computer (for example `{"name": "home", "path": "/home/you"}`) and `"defaultProjectName"` matches it.
3. **Start named `tmux` sessions for your terminals:**
```bash
tmux new -s Main
```
   * Inside the `tmux` session, launch `claude` (and optionally run `/rename Main` inside Claude Code so the title matches cleanly).
   * Detach without closing by pressing **`Ctrl + B`** then **`D`**.
   * Create as many named sessions as you like (`FBO`, `CC2`, `CC3`, etc.).
4. **Enable Terminals in OM3GA HUB:**
   * Confirm **Slot 2 (Personal Companion Bridge)** is green (`Slot 2 Active`).
   * Open **OM3GA HUB -> Settings -> Advanced Settings** and toggle **Terminals** **ON**.
5. **Use on Glasses:**
   * Say **`"Hey Omega, open Terminals"`** or **`"Hey Omega, open Claude Code"`** (note: `"open Claude"` opens **AI Chat**; `"open Claude Code"` opens **Terminals**).
   * Swipe to pick a session, tap to open it, tap again to dictate a follow-up prompt, or select **`[+]`** to start a new voice session.

---

## 7. Full Self-Hosting (Run Everything Without `api.om3ga.ai`)

1. Complete **Steps 4A, 4B, and 4C** on your Mac, Linux, or Windows computer.
2. Put your own **HTTPS URL** and **Bearer token** directly into **Slot 1 (Server Connection)**.
3. Leave **Slot 2 (Personal Companion Bridge)** blank — it automatically inherits Slot 1 for Terminals, Mac Relay, Email, and Desktop Media.

---

## 8. Troubleshooting (Match What You See)

| What You See | Cause | Exact Fix |
| :--- | :--- | :--- |
| **Terminals shows "Beta Preview"** or **Messages/Email say "Connect Personal Companion Bridge"** | Slot 1 is on `api.om3ga.ai` and Slot 2 is not connected | Complete **Section 4** and connect your computer in **Personal Companion Bridge -> Bridge Setup** |
| **Bridge Diagnose fails with Load Failed / Network Error** | Using `http://` instead of `https://`, wrong port, or Tailscale is OFF on phone | Verify URL starts with **`https://`** (include `:8787` if `tailscale serve status` shows `:8787`) and toggle **Tailscale ON** on your phone |
| **`wrong bearer token (401)`** | Token mismatch or extra space | Re-copy the exact token from `~/.cc-g2/config.json` (Slot 2) or your hosted account (Slot 1) |
| **Calendar says `No calendar connected`** | No external `.ics` or CalDAV feed added yet | Open **Advanced App Configuration -> Calendar -> + Connect Feed** to link Google/iCloud/Outlook |
| **"Hey Omega" or "Omega" stops responding** | G2 Bluetooth mic stream stalled | Check the badge under **"Hey Omega" Hands-Free Voice** — if not `● G2 MIC LIVE`, tap both G2 temples 5 times rapidly to reboot glasses, then reopen the Even app |
| **Mac Relay shows `Operation not permitted`** | Missing macOS Full Disk Access | Enable **Full Disk Access** for Terminal/Python in macOS **Privacy & Security** and restart `mac_relay.py` |

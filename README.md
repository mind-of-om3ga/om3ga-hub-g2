# OM3GA HUB — Complete Setup & User Guide (Even Realities G2)

> **HAND THIS ONE FILE TO ANY AI (ChatGPT, Gemini, or Claude) TO WALK YOU THROUGH SETUP.**
> There is only **one** guide for OM3GA HUB. Everything — from the 2-minute Cloud setup to linking your own Mac for texting and Terminals — is inside this file.

---

## INSTRUCTIONS FOR AI ASSISTANTS (READ THIS FIRST)

If a user pastes this README into your chat, follow these rules strictly:

1. **Assume the user is NOT technical.** Use plain, everyday English. No developer jargon or walls of text.
2. **One step at a time.** Give **one** action or **one** command, tell the user what success looks like, and STOP until they say "done" or paste an error.
3. **Never ask for secrets.** Never ask the user to paste API keys, passwords, or bearer tokens into chat.
4. **Menu first if they did not specify a goal:** If the user pasted this file without saying what they want, reply ONLY with this short menu and wait for a number:
   - *"Here is what I can help you with for OM3GA HUB — reply with a number:"*
   - **1.** Quick Start with the Hosted Cloud Server (`api.om3ga.ai`) — no computer needed
   - **2.** Add your AI Assistant key (Grok, Claude, Gemini, ChatGPT, or Custom)
   - **3.** Set up "Hey Omega" Voice Commands, Clear Voice & Glasses Controls
   - **4.** Connect your own Mac or PC (Slot 2 Companion Bridge) for iPhone Texting, Call Alerts, Terminals, Email, or Desktop Media
   - **5.** Full Self-Hosting (run everything on your own computer instead of `api.om3ga.ai`)
   - **6.** Fix an error or troubleshoot a problem
5. **If the user already told you what they want**, skip the menu and go straight to that section.
6. **Never tell a Hosted Cloud user to overwrite Slot 1 (`https://api.om3ga.ai`)** when setting up Mac texting or Terminals. Slot 1 stays on `https://api.om3ga.ai`; their personal computer goes in **Slot 2 (Personal Companion Bridge)**.

---

## How the Two Server Slots Work (Plain English)

OM3GA HUB has **two independent server slots** inside **Settings -> Advanced Settings**:

| Slot | What You Put Here | What Runs Through It | Required? |
| :--- | :--- | :--- | :--- |
| **Slot 1: Server Connection** | `https://api.om3ga.ai` (Hosted Cloud) | Voice Wake ("Hey Omega"), Clear Voice, Language Co-Pilot, AI Assistant, Calendar, Crypto, Navigation, Notes, Weather | **Yes** |
| **Slot 2: Personal Companion Bridge** | Your own Mac/PC HTTPS URL + token | Mac Relay (iPhone SMS/iMessage & Call Alerts), Terminals (Claude Code), Multi-Account Email, Desktop Media, O3, Markdown Sync | **Optional** |

* **Standard Cloud user:** Only fill in **Slot 1**. Leave Slot 2 blank. You do not need a computer running at home.
* **Cloud user + own Mac/PC:** Keep **Slot 1** on `https://api.om3ga.ai` and put your home computer in **Slot 2**. Both work at the same time.
* **Full self-hoster:** Put your own server in **Slot 1** and leave **Slot 2** blank (Slot 2 automatically uses Slot 1).

---

## 1. Quick Start — Hosted Cloud Server (No Computer Needed)

1. Open the **Even Realities** app on your phone and pair your G2 glasses (and optional R1 Ring).
2. Open **OM3GA HUB** from Even Hub (or **Me -> Beta tester** if testing a beta build).
3. Go to **Settings -> Advanced Settings -> Server Connection -> Server Setup**.
4. Confirm **Backend URL** is `https://api.om3ga.ai`, paste your **Bearer token**, and tap **Connect**.
   * *Success:* The status dot turns green and says `api.om3ga.ai · Hosted`.
5. Grant **Microphone** permission when prompted so `"Hey Omega"`, Clear Voice, and Language Co-Pilot can hear audio from your G2 glasses.
6. Done — Voice Wake, Clear Voice, Language Co-Pilot, Calendar, Crypto Price Tracker, Navigation, Notes, and Weather all work right away.

---

## 2. Set Up Your AI Assistant (Bring Your Own Key)

You choose which AI powers **AI Assistant** on your glasses. Your API key stays saved on your phone.

1. Open **OM3GA HUB -> AI Assistant** card.
2. Pick your provider:
   * **Grok (xAI)** — get a key at `https://console.x.ai` (supports live Web + X Search)
   * **Gemini (Google)** — get a key at `https://aistudio.google.com/apikey`
   * **OpenAI (ChatGPT)** — get a key at `https://platform.openai.com/api-keys`
   * **Claude / Custom OpenAI-compatible** — select **Custom / Local** and enter your endpoint, model, and key.
3. Paste your API key and tap **Save**.
4. Test by saying **"Hey Omega, open AI Assistant"** (or say **"open Grok"**, **"open Claude"**, **"open Gemini"**, **"open ChatGPT"**, or **"open AI Agent"** — all of them open your configured AI Assistant).
5. You can also ask directly in one breath: **"Hey Omega, ask Grok what the weather is in Chicago."**

---

## 3. Voice Commands, Clear Voice & Glasses Controls

### "Hey Omega" Hands-Free Voice
* Open **OM3GA HUB -> "Hey Omega" Hands-Free Voice** and make sure it is **ON** (`● G2 MIC LIVE`).
* **Quick "Omega" Commands (OFF by default):** When OFF, always say `"Hey Omega, ..."`. When ON, say `"Hey Omega"` once to wake, then say `"Omega, ..."` while active. Turning the master **"Hey Omega"** switch OFF automatically turns Quick Commands OFF too.
* **Useful commands:**
  * `"Hey Omega, open [AI Assistant / Grok / Claude / Gemini / ChatGPT / Calendar / Crypto / Navigation / Notes / Language Co-Pilot / Messages / Terminals]"`
  * `"Hey Omega, start Clear Voice"` / `"stop Clear Voice"`
  * `"Hey Omega, dim to level 1"` through `"brighten to level 5"`
  * `"Hey Omega, display off"` / `"display on"`
  * `"Hey Omega, navigate to [place]"` / `"stop navigation"`
  * `"Hey Omega, text [contact name]"` (requires Slot 2 Mac Relay)

### Clear Voice Live Captions
* Turns speech around you into live captions on your G2 lenses.
* **Your Voice Profile (optional):** Enroll voice samples so Clear Voice can tell your own voice apart from the person talking to you.
* **Movie Mode:** Lowers display brightness (Level 1) for dark rooms and theaters.

### Input Controls (R1 Ring vs. Temple Touchpads)
* **Using an R1 Ring (recommended):** Leave Input Profile on standard mode for fast scrolling and 1-tap shortcuts.
* **Using G2 Temple Touchpads only:** Set **Input Profile** to **Temple Touch (Anti-Misfire)** inside OM3GA HUB to prevent accidental taps when adjusting your glasses.
* **Double-tap** goes back; double-tapping from the Home Hub opens the exit prompt.

---

## 4. Optional Personal Companion Bridge (Slot 2 — Mac Relay, Terminals, Email & Media)

Use this section ONLY if you want your glasses to connect to **your own Mac, Linux, or Windows computer** while keeping Slot 1 on `https://api.om3ga.ai`.

* **Terminals (Claude Code), Multi-Account Email, Desktop Media, Markdown Sync:** Works on Mac, Linux, or Windows.
* **iPhone Messages (SMS/iMessage) & Call Alerts:** Strictly requires an **always-on Mac** signed into the same Apple ID / iCloud account as your iPhone (macOS Messages + FaceTime Continuity). If you do not have a Mac, leave Messages and Call Alerts toggled OFF in **Glasses Menu Order**.

### Step 4A — Start the Companion Backend on Your Computer
1. Install **Git** and **Bun** (`https://bun.sh`) on your computer.
2. Clone the repo and start the backend:
```bash
git clone https://github.com/mind-of-om3ga/om3ga-hub-g2.git
cd om3ga-hub-g2/backend
bun install
bun run src/index.ts
```
   * *Success:* The terminal prints that the backend is listening on port `8787`.
3. Confirm it responds locally and view your private bearer token (do NOT paste your token into AI chat):
```bash
curl http://127.0.0.1:8787/api/ping
cat ~/.cc-g2/config.json
```
   * *Success:* `curl` prints `pong`, and `config.json` shows your bearer token.

### Step 4B — Create an HTTPS URL for Your iPhone (Required by iOS)
iPhones block plain `http://192.168.x.x:8787` connections from inside the Even Realities app. Your Slot 2 URL **must start with `https://`**. Pick **Option A** (easiest) or **Option B**:

#### Option A — Tailscale Serve (Recommended: Free, Private, No Domain Needed)
1. Install **Tailscale** on your computer AND on your iPhone, and sign into both with the same account.
2. Turn Tailscale **ON** on both devices.
3. On your computer, run:
```bash
tailscale serve --bg 8787
```
4. If Tailscale prompts you to enable HTTPS Certificates in your Tailscale admin console, click the link it prints, toggle HTTPS ON, and re-run `tailscale serve --bg 8787`.
   * *Success:* Tailscale prints a permanent private HTTPS address like `https://my-mac.tail1234.ts.net`. Only your own devices on Tailscale can reach it.

#### Option B — Cloudflare Tunnel (Works Without Tailscale on Phone)
* **Quick test URL** (URL changes when restarted):
```bash
cloudflared tunnel --url http://127.0.0.1:8787
```
* **Permanent URL:** Create a free named Cloudflare Tunnel pointing your own domain (for example `https://bridge.yourdomain.com`) to `http://127.0.0.1:8787`.

### Step 4C — Optional Mac Relay (For iPhone Texts & Call Alerts)
Skip this step if you only want Terminals or Email.

1. On your Mac, open **Messages** and **FaceTime** and confirm you are signed into the same Apple ID as your iPhone, with **Text Message Forwarding** turned ON on your iPhone (**Settings -> Apps -> Messages -> Text Message Forwarding**).
2. Grant macOS permissions (**System Settings -> Privacy & Security**):
   * **Full Disk Access:** Add **Terminal** (and/or Python) so the relay can read incoming texts from `~/Library/Messages/chat.db`.
   * **Automation:** Allow **Terminal** to control **Messages** and **Contacts** when prompted.
3. Start the Mac relay on your Mac:
```bash
cd om3ga-hub-g2/backend
python3 mac_relay.py
```
   * *Success:* Your backend terminal logs `[contacts] synced ... verified contact phone numbers` and `/api/sms/pending` checks.

### Step 4D — Connect Slot 2 in the OM3GA HUB Phone App
1. On your phone, open **OM3GA HUB -> Settings -> Advanced Settings**.
2. Leave **Server Connection (Slot 1)** on `https://api.om3ga.ai`.
3. Tap **Bridge Setup** inside the **Personal Companion Bridge** card.
4. Paste your **HTTPS URL** from Step 4B (e.g. `https://my-mac.tail1234.ts.net`).
5. Paste the **Bearer token** from your computer's `~/.cc-g2/config.json`.
6. Tap **Connect Bridge**.
   * *Success:* Status turns green (`Slot 2 Active`). Under **Settings -> Advanced App Configuration**, toggle **ON** to show **Terminals** in your glasses menu.

---

## 5. Full Self-Hosting (Run Everything on Your Own Server)

If you do not use `https://api.om3ga.ai` and want your own computer to handle **everything** (transcription, voice wake, Clear Voice, AI proxy, plus Terminals/Mac Relay):

1. Complete **Step 4A** (backend) and **Step 4B** (HTTPS URL via Tailscale Serve or Cloudflare Tunnel).
2. Paste your own HTTPS URL and bearer token directly into **Slot 1 (Server Connection)**.
3. Leave **Slot 2 (Personal Companion Bridge)** blank — it automatically uses Slot 1.

---

## 6. Troubleshooting (Match What You See on Screen)

| What You See | Cause | Exact Fix |
| :--- | :--- | :--- |
| **Terminals shows "Beta Preview"** or **Email / Messages say "Connect Personal Companion Bridge"** | Slot 1 is on Hosted Cloud (`api.om3ga.ai`) and Slot 2 is not connected yet | Complete **Section 4** and connect your computer in **Personal Companion Bridge -> Bridge Setup** |
| **Bridge Diagnose fails with Network / Load Failed** | Using `http://192.168...` instead of `https://`, or Tailscale is turned OFF on iPhone | Make sure your Slot 2 URL starts with **`https://`** (Step 4B) and Tailscale is toggled **ON** on your iPhone |
| **`wrong bearer token (401)`** | Token in the phone app does not match the server | Re-copy the exact token from `~/.cc-g2/config.json` (for Slot 2) or your hosted account (for Slot 1) with no extra spaces |
| **"Hey Omega" stopped responding** | G2 Bluetooth mic stream stalled | Check the badge under **"Hey Omega" Hands-Free Voice** — if not `● G2 MIC LIVE`, tap both G2 temples 5 times rapidly to reboot the glasses, then reopen the Even app |
| **Mac Texts don't send or sync** | Missing macOS permissions or Mac went to sleep | Confirm **Full Disk Access** and **Automation -> Messages** are granted on the Mac, `mac_relay.py` is running, and **Text Message Forwarding** is ON on your iPhone |
| **Voice command says "Open Claude" vs "Open Claude Code"** | Different targets by design | `"Hey Omega, open Claude"` opens **AI Assistant**; `"Hey Omega, open Claude Code"` opens **Terminals** |

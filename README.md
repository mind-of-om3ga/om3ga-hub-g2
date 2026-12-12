# OM3GA HUB — Master Setup README & AI Guide (Even Realities G2)

> **THERE IS ONLY ONE MASTER DOCUMENTATION FILE FOR OM3GA HUB.**
> Copy this file, download it, or paste its GitHub URL (`https://github.com/mind-of-om3ga/om3ga-hub-g2`) into **ChatGPT, Gemini, Claude, or Grok**, and tell your AI what you want help setting up (for example: *"I know there's a lot in here — just walk me through Calendar and Navigation"* or *"Help me set up Mac Relay and Terminals"*).

---

## INSTRUCTIONS FOR AI ASSISTANTS (READ THIS FIRST)

When a user pastes or links this Master README into your chat, follow these rules strictly:

1. **Assume the user is NOT a programmer.** Use plain, everyday English. Avoid jargon and never dump a wall of 10 commands at once.
2. **One step at a time.** Give **ONE** action or **ONE** command, explain what success looks like, and **STOP** until the user replies "done" or pastes an error.
3. **Never ask for secrets.** Never ask the user to paste API keys, Gmail/iCloud app passwords, or bearer tokens into chat. When a config file needs a secret, give a command or template with a placeholder so the user inserts their own secret locally.
4. **Stay laser-focused on what the user asked for.** If the user asks for just one or two topics, skip everything else and walk them directly through those sections.
5. **Enforce Slot 1 before Slot 2.** For **ANY** Slot 2 feature (**Mac Relay, Terminals, Multi-Account Email, Markdown Sync, or Desktop Media**), FIRST verify that **Slot 1** is connected and green (Section 1), THEN complete **Section 11 (Personal Companion Bridge)** before starting the feature-specific section. Never jump straight into SSH or Mac Relay commands before the bridge is running.
6. **CRITICAL TWO-SLOT RULE:** Never tell a Hosted Cloud user to overwrite **Slot 1 (`https://api.om3ga.ai`)** when adding Mac Relay, Terminals, Email, Desktop Media, or Markdown Sync. Slot 1 stays on `https://api.om3ga.ai`; their personal Mac/Linux/Windows server goes into **Slot 2 (Personal Companion Bridge)**.
7. **If the user pasted this README without saying what they want**, reply ONLY with this short numbered menu and wait for their number(s):
   - *"Here is everything in OM3GA HUB I can help you set up — reply with the number(s) you want:"*
   - **1.** Quick Start on **iPhone** or **Android** (Invite Code, Hosted Cloud, Self-Hosted, or Phone-Only)
   - **2.** **AI Chat** (wire up to 3 providers: Grok, Gemini, ChatGPT, or Custom/Local)
   - **3.** **"Hey Omega"** & Quick **"Omega"** Voice Commands
   - **4.** **Clear Voice**, **Movie Mode**, and **Language Co-Pilot**
   - **5.** **Drive Navigation** (with optional Voice Guidance), **Crypto & Portfolio**, **Calendar (`.ics` / CalDAV)**, and **Voice Notes**
   - **6.** **Glasses UI, Weather Header, Widgets, Home Favorites, Ring/Temple Controls & Connection Overrides**
   - **7.** **Personal Companion Bridge (Slot 2)** on Mac, Linux, or Windows (keeps `api.om3ga.ai` in Slot 1)
   - **8.** **SMS & Call Alerts Relay** (iPhone Mac Relay & Android PC/Linux Bridge)
   - **9.** **Multi-Account Email (IMAP/SMTP)** & **Markdown Sync (Obsidian / local folder)**
   - **10.** **Terminals (Claude Code + tmux)** & **Desktop Media Control**
   - **11.** **Full Self-Hosting** (run everything on your own computer without `api.om3ga.ai`)
   - **12.** **Troubleshooting** an error or issue

---

## Architecture Overview: How the Two Server Slots Work

Open **OM3GA HUB -> Settings -> Advanced Settings** to see both server slots:

| Slot | What Goes Here | Features Powered by This Slot | Required? |
| :--- | :--- | :--- | :--- |
| **Slot 1: Server Connection** | `https://api.om3ga.ai` (Hosted Cloud) OR your own self-hosted HTTPS server | Voice Wake ("Hey Omega" / "Omega"), Clear Voice, Movie Mode, Language Co-Pilot, AI Chat, Drive Navigation, Crypto & Portfolio, Calendar, Voice Notes, Weather | **Yes** *(for cloud features)* |
| **Slot 2: Personal Companion Bridge** | Your own Mac/Linux/Windows **HTTPS** URL + token | SMS & Call Alerts (iPhone via Mac Relay; Android via PC/Linux Bridge), Terminals (Claude Code + tmux), Multi-Account Email (IMAP/SMTP), Desktop Media, Markdown Sync | **Optional** |

* **Cloud-Only User (No Home Computer):** Configure **Slot 1** only (via Invite Code or Hosted token). Leave Slot 2 blank.
* **Cloud + Personal Computer (Recommended Power Setup):** Keep **Slot 1** on `https://api.om3ga.ai` and enter your personal computer's HTTPS URL + token in **Slot 2**. Both run simultaneously.
* **Full Self-Hoster:** Put your own computer's HTTPS URL + token directly into **Slot 1** and leave **Slot 2** blank (Slot 2 automatically inherits Slot 1).

---

## 1. Getting Started: Choose Your Connection Path & Phone Setup

### Step 1A — Choose How You Will Connect (Pick One)

1. **Beta Testers (1-Tap Invite Code — Easiest):** If you were texted a short invite code (like `OM3GA-K7M4P9`), open **OM3GA HUB**, type it into the **Have a Beta Invite Code?** box right at the top of the Home screen, and tap **Activate**. It automatically connects `https://api.om3ga.ai`, configures your private token, enables `"Hey Omega"`, and wires bundled beta AI Chat. *(If you ever reinstall on the same Even account, typing the same code restores your setup automatically.)*
2. **Hosted Cloud (`https://api.om3ga.ai` — Paid Plan):** Obtain your personal `om3ga_...` bearer token through your OM3GA Hosted plan at **`https://om3ga.ai`** (or email **`support@om3ga.ai`** / reach out via GitHub during launch).
3. **Self-Hosted (Free — Runs on Your Own Computer):** No Hosted Cloud token? Jump to **Section 16** — running the backend on your own Mac, Linux, or Windows computer automatically generates your own private bearer token in `~/.cc-g2/config.json` at zero server fee.
4. **Phone-Only / Offline Mode (No Server Needed):** Even without a server token, **Crypto spot prices**, **Drive Navigation**, **local Calendar**, **Voice Notes**, and offline on-phone AI work right away.

---

### Step 1B — iPhone (iOS) Setup
1. Install the **Even Realities** app from the Apple App Store and pair your **G2 smart glasses** (and optional **R1 Ring**).
   * *Success:* Your G2 glasses appear as **Connected** with a live battery percentage at the top of the Even Realities app.
2. In iPhone **Settings -> Even Realities**, allow **Bluetooth**, **Microphone**, and **Location** (required for live GPS in Drive Navigation and local Weather).
3. Open **OM3GA HUB**:
   * **Public Store:** In the Even Realities app, tap the **Even Hub** tab on the bottom navigation bar, install **OM3GA HUB**, then open it from your Even Home screen.
   * **Beta Testers:** Tap **Me -> Beta tester** inside the Even Realities app and tap **OM3GA HUB**.
4. Connect **Slot 1**:
   * **Invite Code:** Enter your `OM3GA-XXXXXX` code in the **Have a Beta Invite Code?** card on the Home screen and tap **Activate**.
   * **Manual Token:** Go to **Settings -> Advanced Settings -> Server Connection -> Server Setup**, confirm **Backend URL** is `https://api.om3ga.ai`, paste your `om3ga_...` **Bearer token**, and tap **Connect**.
   * *Success:* Top status bar turns green and displays `api.om3ga.ai · Hosted` (or `Hosted Beta`).
5. Tap **Allow** on the in-app **Microphone Consent** prompt so `"Hey Omega"`, Clear Voice, and Language Co-Pilot receive live audio from your G2 glasses.

### Step 1C — Android Setup
1. Install the **Even Realities** app from Google Play and pair your **G2 smart glasses** (and optional **R1 Ring**).
   * *Success:* Your G2 glasses show **Connected** with a live battery icon in the Even Realities app.
2. In Android **Settings -> Apps -> Even Realities -> Permissions**, allow **Nearby Devices / Bluetooth**, **Microphone**, and **Location**.
3. In Android **Settings -> Apps -> Even Realities -> Battery**, choose **Unrestricted** so Android does not sleep live voice wake or captions in the background.
4. Open **OM3GA HUB** from the **Even Hub** tab (or **Me -> Beta tester** for beta builds) and connect Slot 1 via **Invite Code** or **Server Setup** (`https://api.om3ga.ai` + your bearer token).
   * *Success:* Top status bar turns green (`api.om3ga.ai · Hosted`).
5. *Android Note:* Like iOS, Android does not expose native SMS or call logs directly to an Even Hub WebView. **Multi-Account Email** works on Android via Slot 2 (Section 13). For **SMS & Call Alerts** on Android, no Mac is required—use a PC/Linux bridge paired to your Android phone via Slot 2 (see Section 12), or leave Messages and Call Alerts toggled **OFF** in **Glasses Menu Order** until configured.

---

## 2. AI Chat Setup (Up to 3 Wired Providers)

*Note for Beta Invite Users:* Redeeming a beta invite code automatically wires **Slot 1 (Grok)** via the hosted beta server so you can use AI Chat immediately without creating your own API key. Everyone else can plug in up to **3** personal provider keys (stored locally on your phone):

1. Open **OM3GA HUB -> AI Chat** and make sure **Show AI Chat on Glasses** is **ON**.
2. Create an account and API key with whichever provider(s) you want, then paste the key into **Slot 1** (and optionally **Slot 2** and **Slot 3**):
   * **Grok (xAI):** Create an account at `https://console.x.ai` -> API Keys -> create key (supports optional **Live Web + X Search** toggle).
   * **Gemini (Google):** Sign in at `https://aistudio.google.com/apikey` -> **Create API key**.
   * **ChatGPT (OpenAI):** Sign in at `https://platform.openai.com/api-keys` -> **Create new secret key**.
   * **Custom / Local (OpenAI-Compatible):** Enter a **Display Name** (e.g. `Claude`, `DeepSeek`, `Ollama`), an **HTTPS Base URL** reachable from your phone (e.g. `https://openrouter.ai/api/v1` or a Tailscale/Cloudflare HTTPS tunnel to your home Ollama), **Model**, and optional API key.
     * *Important:* `http://127.0.0.1:11434/v1` will **NOT** work from your phone because `127.0.0.1` means the phone itself — use an HTTPS endpoint reachable over the internet or your Tailscale tunnel.
3. Paste your key.
   * *Success:* The slot badge switches to **`● Wired`** automatically.
4. **How it looks on your G2 glasses:**
   * **1 provider wired:** Opening `AI CHAT` jumps straight into that provider's named view (e.g. **`◆ GROK`** / **`+ NEW GROK CHAT`**).
   * **2–3 providers wired:** Opening `AI CHAT` lists only the providers you wired (`● GROK`, `● GEMINI`, `● CHATGPT`).
5. **Voice shortcuts:** Say `"Hey Omega, open Grok"` / `"open Gemini"` / `"open ChatGPT"`, or `"Hey Omega, ask Grok <your question>"`. If only 1 provider is wired, any AI name (`Grok`, `Gemini`, `ChatGPT`, `Claude`, `AI`) routes straight to your wired slot.

---

## 3. Voice Commands ("Hey Omega" & Quick "Omega" Commands)

1. Check the **`Verbal Commands: On / Off`** pill in the top status strip (green = **On**, red = **Off**) — tap it anytime to jump straight to **"Hey Omega" Hands-Free Voice** in **Settings**.
   * *Success:* Status badge shows **`● G2 MIC LIVE`** and **`Last heard:`** updates when you speak.
2. **Quick "Omega" Commands (OFF by default):**
   * **OFF:** Always say **`"Hey Omega"`** (waits with `[I'm listening]`) or **`"Hey Omega, <command>"`**.
   * **ON:** Drop `"Hey"` — say bare **`"Omega"`** to wake `[I'm listening]`, or **`"Omega, <command>"`** directly.
   * Turning the master **"Hey Omega"** toggle **OFF** turns Quick Commands OFF too.

### Complete Voice Command Reference
* **Navigation & Screens:** `Go home`, `Open hub / dashboard`, `Exit / Exit Omega Hub` (return to Even Realities), `Open widgets` / `Close widgets`, `List all voice commands`, `Cancel / Never mind`
* **Display & Brightness:** `Display off` / `Display on`, `Dim display` / `Brighten display` (1 step), `Dim to level 1` through `Brighten to level 5` (direct jump)
* **Clear Voice & Movie Mode:** `Start Clear Voice`, `Start Movie Mode`, `Pause` / `Resume`, `Stop Clear Voice`
* **Language Co-Pilot:** `Open Language Co-Pilot`, `Start Copilot conversation mode`, `Stop Copilot conversation mode`, `Translate [to Spanish/Russian/Mandarin] <phrase>`
* **AI Chat & Terminals:** `Open AI Chat`, `Open Grok / Gemini / ChatGPT / Claude` (AI Chat), `Ask Grok <question>`, `Open Terminals` / `Open Claude Code` (Terminals)
* **Apps & Comms:** `Open Calendar`, `Open Crypto`, `Open Notes`, `Open Email`, `Open Messages`, `Open Calls`, `Text <contact>` (2-step verified SMS confirmation; requires Slot 2 Mac Relay)
* **Drive Navigation:** `Navigate to <address or place>`, `Open Navigation`, `Stop Navigation`
* **Desktop Media (Slot 2):** `Play / Pause`, `Next track`, `Previous track`, `Volume up`, `Volume down`

---

## 4. Clear Voice & Movie Mode

Open **OM3GA HUB -> Clear Voice** on your phone. **Clear Voice** and **Movie Mode** operate completely independently:

* **Clear Voice (Live Captions):** Tap **Start Clear Voice** (or say `"Hey Omega, start Clear Voice"`). Double-tap glasses/ring or tap **Stop Clear Voice** to exit.
  * *Success:* Clear Voice card displays **`● Clear Voice Live`** and spoken words appear live on your G2 lenses.
* **Movie Mode (Dark-Theater Closed Captions):** Tap **Start Movie Mode (Level 1)** (or say `"Hey Omega, start Movie Mode"`). Drops brightness to Level 1 (20%), disables own-voice dimming, shows pure bottom captions, and restores your previous brightness when stopped.
  * *Success:* Movie Mode card displays **`● Movie Mode Live (CC)`** while the Clear Voice card remains **`Clear Voice Stopped`**.
* **Dim Own Voice & Brightness Level 1 Rule:** If brightness will not drop to Level 1 (20%), turn **Dim Own Voice** **OFF** (or use **Movie Mode**) — Level 1 is reserved as the dimmed own-voice color while Dim Own Voice is active.
* **Your Voice Profile (Voiceprint):** Optional enrollment (5 short voice samples) so Clear Voice recognizes your voice accurately for own-voice dimming/filtering. Requires one-time biometric consent in Hosted mode.
* **ClearView Toggle:** Located directly on the main **Clear Voice** card below **Start Clear Voice**. Keeps live captions on the lower half of your lenses so you can see the speaker's eyes clearly.
* **Mic Gate & Auto-Save `.md`:** Adjust **Mic Gate** (`Quiet` / `Normal` / `Loud`) to match room noise, and turn on **Auto-Save `.md` Files** (or tap **Save Latest (`.md`)**) under **Transcript Options** to save transcripts directly to **Saved Files (`.md`)**.

---

## 5. Language Co-Pilot (Real-Time Translation)

Open **OM3GA HUB -> Language Co-Pilot**:

1. Toggle **Show Language Co-Pilot on Glasses** **ON** and enable the languages you want (**Spanish**, **Russian**, **Mandarin**).
2. **Conversation Mode (`Me / Them`):** Pick the target language and tap **▶ Start Conversation**. Your phone automatically opens a **full-screen multi-sentence translation view** so the other person can read flowing sentences at their own pace without lines disappearing, while your glasses show live two-way translations.
   * **Controls in Full-Screen View:** **Flip 180°** (hand-off across a table), **Speaker ON/OFF** (plays audio through phone speaker or AirPods/Bluetooth), smart auto-scroll with **`↓ Latest`**, and top-right **`✕`** to stop and return to the app.
   * **Auto-Save `.md`:** Turn on **Auto-Save `.md` Files** on the Language Co-Pilot screen to automatically save the full bilingual transcript to **Saved Files (`.md`)** whenever you tap **`✕`**.
3. **Quick Type Translator (Manual):** Type any English phrase at the bottom and tap **Send** to translate immediately without speaking.

---

## 6. Drive Navigation (Turn-by-Turn HUD + Optional Voice Guidance)

Open **OM3GA HUB -> Drive Nav**:

1. Confirm Location Services are enabled for the Even Realities app on your phone.
2. Choose **MPH** or **KM/H**.
3. Type any street address, business, city, or Maps link and tap **Go** (or tap an autocomplete suggestion).
   * *Success:* Your G2 glasses **immediately wake and switch off the Home Clock straight into Turn-by-Turn Navigation**.
4. **Optional Voice Guidance (Default OFF):** Toggle **Voice Guidance (Optional)** **ON** inside the Drive Nav card to hear spoken turn cues automatically routed through your **phone speaker, AirPods, or car Bluetooth** (echo-gated so spoken directions never trigger `"Hey Omega"`).
   * *Success:* Toggling it ON immediately plays *"Navigation voice on"* through your active audio output.
5. Tap the full-width **■ Stop Navigation** button on the phone card (or say `"Hey Omega, stop navigation"`) to end the route.
6. **Saved Places:** Tap **+ Pin Place** to save favorites (`Home`, `Work`, `Shop`, `Cabin`) for 1-tap launch.
7. **Testing Without Driving:** Tap **▶ Test Sim** to simulate driving at 55 MPH, **Next »** to advance turns, or **Origin override** to test routing from another starting city.

---

## 7. Crypto & Portfolio Tracker

Open **OM3GA HUB -> Crypto**:

1. **Spot Ticker:** Toggle any built-in coin ON/OFF to control what appears on your glasses and in the Crypto widget shade.
2. **Add Custom Coins:** Type any ticker symbol (e.g. `SOL`, `ADA`, `DOGE`) into the custom coin field and add it.
3. **Portfolio Holdings:** Enter coin quantities inside the Portfolio card to track total value and 24h change on your lenses.
4. Tap **↻ Refresh** anytime for fresh spot prices (cached locally for offline viewing).

---

## 8. Calendar & Daily Agenda

Open **OM3GA HUB -> Advanced App Configuration -> Calendar**:

* **Connection Status:** With zero feeds connected, both phone and glasses explicitly show **`No calendar connected`**. Tapping **`+ Event`** without an external feed saves the reminder **locally in OM3GA Hub only** (`.ics` feeds are read-only).
* **Connect Google Calendar (`.ics` — Easiest):**
  1. On a computer browser, open `https://calendar.google.com`.
  2. Hover over your calendar on the left -> click the **three dots (`⋮`) -> Settings and sharing**.
  3. Scroll to **Integrate calendar** -> copy **Secret address in iCal format** (ends in `.ics`).
  4. In OM3GA HUB -> Calendar -> tap **`+ Connect Feed`**, pick **`.ics`**, enter a label (e.g. `Personal`), paste the URL, and tap **Connect Calendar**.
  * *Success:* Status badge switches to **`● Connected`** and your upcoming events appear below.
* **Connect Apple iCloud Calendar (Two Options):**
  * **Option A — Public `.ics` Link (Recommended / Simplest):** Open `https://icloud.com/calendar` on a computer browser -> click the share icon next to your calendar -> turn on **Public Calendar** -> copy the link, replace `webcal://` at the start with `https://`, and paste it into **`+ Connect Feed` -> `.ics`**.
  * **Option B — Private CalDAV (Two-Way / Private):** Go to `https://appleid.apple.com` -> **Sign-In and Security** -> **App-Specific Passwords** -> click **`+`** to generate a password -> in OM3GA HUB select **`CalDAV`** and enter your Apple ID email + that App-Specific Password.
* **Connect Outlook / Microsoft 365:** Open Outlook on the web -> **Settings -> Calendar -> Shared calendars -> Publish a calendar** -> copy the **ICS** link -> paste into **`+ Connect Feed`**.
* **1-Tap Nav Handoff:** Any event with a location shows **`Nav ->`** (and `→` on glasses) to launch Drive Navigation straight to the meeting.

---

## 9. Voice Notes, Saved Files (.md) & Markdown Sync

### Voice Notes (Works Offline & Online)
* Open **OM3GA HUB -> Voice Notes** (or say `"Hey Omega, open notes"`). Add notes by voice on your glasses or type them in the phone card. Tap **`↻ Refresh`** to sync, or tap **Share / Save** / **Copy** on any note directly.

### Saved Files (.md) on Your Phone (Works Standalone — No PC Required)
* **Where Files Live & Privacy:** Saved `.md` files are stored **100% locally on your phone inside OM3GA HUB** (browser + Even Hub local device storage) and are **never uploaded to hosted servers (`api.om3ga.ai`)**. Because mobile WebViews inside the Even Realities app do not allow silent background writes to Apple Files or Android Downloads, files are saved inside OM3GA HUB first and exported to your phone's Files app or other apps whenever you tap **Share / Save**.
* **Storage Limit & File Naming:** Holds up to **120 `.md` files** (or ~1.4 MB of text total); when the limit is reached, the oldest file rolls off automatically. Files are named `YYYY-MM-DD_HHMM_<app>_<title>.md`.
* **Where to Find Them:** Open **OM3GA HUB -> Saved Files (`.md`)** from the main Home grid (the badge shows your live file count), or tap **`View Saved .md (X) ›`** inside any of the 4 supported apps to jump straight to that app's filtered files.
* **Per-App Auto-Save vs. Manual Save (4 Supported Apps):** Turn **Auto-Save `.md` Files** ON/OFF inside each app or all 4 together under **`Auto-Save .md by App`** at the top of **Saved Files (`.md`)**:
  * **Clear Voice:** When Auto-Save is ON, automatically saves a timestamped `.md` transcript when you **stop Clear Voice** (Movie Mode captions are skipped). *Manual anytime:* Tap **`Save Latest (.md)`** under **Transcript Options**.
  * **Voice Notes:** When Auto-Save is ON, automatically saves a `.md` file whenever a note is created (by voice on glasses or typed on phone). *Manual anytime:* Tap **`Share / Save`** or **`Copy`** directly on any saved note.
  * **AI Chat (Grok, Gemini, ChatGPT, Custom):** When Auto-Save is ON, creates one `.md` file per chat thread and appends each new Q&A turn into that same file. *Manual anytime:* Tap **`Open`** or **`Share / Save`** on any entry under **Saved AI Chats**.
  * **Language Co-Pilot:** When Auto-Save is ON, saves the full bilingual (`Me` / `Them`) conversation log when you tap **`✕`** to stop Conversation Mode. *Manual anytime:* Tap **`Save Log (.md)`** on the Language Co-Pilot screen.
* **Open, Filter, Share, AirDrop, Save to Files, Copy & Delete:** Filter files by **All**, **Clear Voice**, **Notes**, **AI Chat**, or **Co-Pilot**. Use the quick actions on each card (`Open`, `Share / Save`, `Copy`, `Delete`, plus **`Clear All`** with confirmation), or tap any file to open the full Markdown reader:
  * **Share / Save (Primary Export):** Opens your phone's native OS Share Sheet so you can **Save to Files**, **AirDrop**, **Text (Messages)**, **Email (Mail)**, or send to **Apple Notes / Obsidian** in one tap. Automatically runs a 3-step fallback: (1) attaches the actual `.md` file, (2) if the host WebView blocks file attachments, shares the full Markdown text via the native Share Sheet, or (3) falls back to a direct `.md` download.
  * **Copy Text:** Copies the entire Markdown text to your clipboard in one tap (works on every iOS and Android WebView).
  * **Download `.md`:** Triggers a direct browser `.md` download where supported.
  * **Delete File:** Permanently deletes the file from your phone.
* **Standalone vs. PC Folder Sync:** **Saved Files (`.md`)** works completely standalone on your phone with no computer required. **Markdown Folder Sync** below is a separate optional feature for users running a Mac/Linux Companion Bridge (Slot 2) who want Notes and AI Chats mirrored directly into a desktop or Obsidian folder.

### Markdown Folder Sync (Obsidian / PC Folder — Requires Slot 2 or Self-Hosted Server)
* Automatically exports Voice Notes and AI Chat sessions as clean `.md` Markdown files on your computer.
* **Recommended Setup (No File Editing Required):** Once **Slot 2** (Section 11) is connected, open **OM3GA HUB -> Advanced App Configuration -> Markdown Sync**, enter your folder path (default `~/OM3GA-Markdown`, or your Obsidian vault folder), and toggle sync **ON**.
* *(Under the hood, the server saves this to `~/.cc-g2/markdown-sync.json` with `{"enabled": true, "exportDir": "~/OM3GA-Markdown"}`.)*

---

## 10. Glasses UI, Weather, Widgets, Controls & Connection Overrides

Open **OM3GA HUB -> Settings** and **OM3GA HUB -> Widgets**:

* **Local Weather & Header Display:** Under **Settings -> Header Display**, set **Top Header Style** to **Local Weather + Battery + Time** and choose **°F** or **°C** (uses phone Location permission to display live temperature on your G2 header). Choose Battery display (`Always`, `Low <25%`, or `Hidden`).
* **Input Profile (Recommended Starting Point):**
  * Wearing an **Even R1 Ring**? Start with **R1 Ring (Fast Flick)**.
  * Using **G2 temple touchpads only**? Start with **Temple Touch (Anti-Misfire)**.
  * Using both? Pick **Balanced (Ring + Temple)**.
* **Widgets (Top Pull-Down Shade):** Choose which live widgets appear (**Clear Voice**, **Media**, **Calendar**, **Crypto**). On the glasses, swipe up at the top row to arm `[▾ 2TAP: OPEN WIDGETS]` and double-tap to open.
* **Home Favorites (4 Quick Slots):** Assign up to 4 favorite apps right below the Home Clock for instant launch.
* **Scroll Direction, 1-Tap Shortcut & Menu Order:** Invert scroll if desired, keep 1-Tap Shortcut **OFF** at first to avoid accidental ring/temple triggers, and switch between **Categorized 5-Row Menu** or **Classic Flat List**.
* **Connection Overrides (`Settings -> Advanced Settings`):** **Auto** (online with automatic offline phone fallback), **Phone Only** (forces local Phone AI), or **Server Only** (saves phone RAM/battery).

---

## 11. Personal Companion Bridge (Slot 2) — Mac, Linux, or Windows

*Complete **Section 1** first so **Slot 1** is green (`api.om3ga.ai`). Set up Slot 2 ONLY if you want **Mac Relay (SMS/Calls)**, **Terminals (Claude Code)**, **Multi-Account Email**, **Desktop Media**, or **Markdown Sync**.*

### Step 11A — Install Prerequisites on Your Computer
* **macOS (open the Terminal app):**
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
*Close and reopen your terminal so `bun --version` prints a version number.*

### Step 11B — Clone & Start the Backend
```bash
git clone https://github.com/mind-of-om3ga/om3ga-hub-g2.git
cd om3ga-hub-g2/backend
bun install
bun run src/index.ts
```
* *Success:* Prints `cc-g2-backend listening on http://127.0.0.1:8787` and auto-creates `~/.cc-g2/config.json` with your private bearer token.
* Open a **second** terminal window to verify it is alive and view your token (never paste your token into AI chat):
```bash
curl http://127.0.0.1:8787/api/ping
cat ~/.cc-g2/config.json
```
* *Success:* `curl` prints `pong`, and `config.json` shows your `"token"` value.

### Step 11C — Expose Over HTTPS & Verify Phone ↔ Computer Tunnel
Mobile WebViews block plain `http://192.168.x.x:8787`. **Tailscale Serve** is the easiest permanent free HTTPS tunnel:

1. Install **Tailscale** (`https://tailscale.com`) on **BOTH** your computer AND your iPhone/Android, sign into the **same account** on both, and toggle Tailscale **ON** on your phone.
   * *Success:* Open the Tailscale app on your phone and confirm your computer appears in the device list with a green dot. *(iPhone tip: if the tunnel drops when switching Wi-Fi/cellular, open Tailscale -> Settings -> turn **VPN On Demand** OFF.)*
2. On your computer terminal, start the private HTTPS bridge:
```bash
tailscale serve --bg --https=8787 http://127.0.0.1:8787
```
   *(If Tailscale prints a link to enable **HTTPS Certificates** in your Tailscale Admin Console, open it, enable HTTPS, and re-run that command.)*
3. Print your exact HTTPS URL:
```bash
tailscale serve status
```
4. **Verify from your phone BEFORE opening OM3GA HUB:** Open Safari (iPhone) or Chrome (Android) on your phone and visit `<your-https-url>/api/ping` (include `:8787` if `tailscale serve status` shows `:8787`).
   * *Success:* Your phone browser displays the word **`pong`**. *(Alternative without Tailscale: create a free named Cloudflare Tunnel pointing your HTTPS hostname to `http://127.0.0.1:8787` and confirm `/api/ping` returns `pong`.)*

### Step 11D — Link Slot 2 Inside OM3GA HUB
1. Open **OM3GA HUB -> Settings -> Advanced Settings**.
2. Leave **Slot 1 (Server Connection)** on `https://api.om3ga.ai`.
3. Under **Personal Companion Bridge**, tap **Bridge Setup**.
4. Paste your **HTTPS URL** (exact URL that returned `pong`) and your **Bearer token** from `~/.cc-g2/config.json`.
5. Tap **Connect Bridge**.
   * *Success:* Status dot turns green and reads **`Slot 2 Active`**.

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
Enable it: `systemctl --user daemon-reload && systemctl --user enable --now om3ga-backend.service`
* **macOS:** Keep the Mac awake (`System Settings -> Energy -> Prevent automatic sleeping` or run `caffeinate -dimsu`) and run the backend inside a persistent `tmux` session (`tmux new -s om3ga-backend`) or LaunchAgent.

---

## 12. SMS & Call Alerts Relay (iPhone & Android)

*Neither iOS nor Android exposes native SMS or call logs directly to Even Hub WebView apps, so both platforms use the optional **Personal Companion Bridge (Slot 2)** from Section 11:*

* **Android (No Mac Needed):** Connect your Android phone to a PC or Linux machine running your Slot 2 Companion Bridge (for example, bridging SMS/call notifications via KDE Connect or an Android relay tool into the companion backend). You do **not** need a Mac or Apple ID.
* **iPhone (iOS):** Apple restricts SMS/iMessage and call history to Apple devices, so iPhone requires an always-on Mac signed into the same Apple ID running the relay below.

### Step 12A — Enable Forwarding on iPhone & Check Mac Messages
1. On iPhone: **Settings -> Apps -> Messages -> Text Message Forwarding** -> toggle your **Mac ON**.
2. On iPhone: **Settings -> Apps -> Phone -> Calls on Other Devices** -> toggle your **Mac ON**.
3. Open **Messages** and **FaceTime** on your Mac.
   * *Success:* Recent texts and calls from your iPhone appear inside the Mac apps.

### Step 12B — Enable Remote Login (SSH) & Permissions on Your Mac
1. On your Mac, open **System Settings -> General -> Sharing** -> turn **Remote Login** **ON**.
2. Open **System Settings -> Privacy & Security -> Full Disk Access** -> click **`+`** if needed and enable **Terminal**, **`sshd-keygen-wrapper`**, and **Python3** (if listed).
3. Verify your Mac can read the Messages database in Terminal:
```bash
ls -l ~/Library/Messages/chat.db
```
   * *Success:* Prints the file size and date (NOT `Operation not permitted`).

### Step 12C — Set Up Passwordless SSH (One Time)
* **Running `mac_relay.py` directly on the Mac itself?** Your SSH target is `yourmacuser@127.0.0.1` (run `whoami` on the Mac to see `yourmacuser`).
* **Running `mac_relay.py` on a separate Linux server?** Your SSH target is `yourmacuser@<your-mac-tailscale-ip>`.

On the machine that will run `mac_relay.py`, generate an SSH key if you don't already have one, copy it to the Mac, and test passwordless login:
```bash
[ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519
ssh-copy-id yourmacuser@127.0.0.1
ssh -o BatchMode=yes yourmacuser@127.0.0.1 echo "SSH_OK"
```
*(Replace `yourmacuser@127.0.0.1` with `yourmacuser@<mac-tailscale-ip>` if running on a Linux computer.)*
* *Success:* The last command prints **`SSH_OK`** without asking for a password.

### Step 12D — Create `backend/.env`, Start `mac_relay.py` & Enable in App
1. Create `om3ga-hub-g2/backend/.env` with your values:
```env
MAC_SSH=yourmacuser@127.0.0.1
API_BASE=http://127.0.0.1:8787/api
SELF_PHONE_NUMBERS=+15551234567
SELF_CONTACT_NAMES=Your Name
```
   * `mac_relay.py` automatically loads `backend/.env` and reads the bearer token from `~/.cc-g2/config.json`.
2. Start the relay:
```bash
cd ~/om3ga-hub-g2/backend
python3 mac_relay.py
```
   * If macOS pops up an **Automation** prompt asking to control **Messages** or **Contacts**, click **Allow**.
   * *Important:* If you just added Full Disk Access or Automation permissions, press **`Ctrl + C`** to stop `mac_relay.py` and start it again so the new permissions take effect.
   * *Success:* Terminal logs `[mac-relay]` contact sync and polling with zero `Operation not permitted` or SSH errors.
3. **Final Step in Phone App:** Open **OM3GA HUB -> Advanced App Configuration** and toggle **Messages (SMS / iMessage)** and **Call Alerts** **ON**.

---

## 13. Multi-Account Email Setup (IMAP / SMTP — Requires Slot 2)

*Requires **Section 11 (Slot 2 Active)**.*

1. Enable **2-Step Verification (2FA)** on your email account and generate a dedicated **16-character App Password** (never use your normal login password):
   * **Gmail / Google Workspace:** `https://myaccount.google.com/apppasswords` (IMAP `imap.gmail.com:993`, SMTP `smtp.gmail.com:465`)
   * **iCloud Mail:** `https://appleid.apple.com` -> Sign-In and Security -> App-Specific Passwords (IMAP `imap.mail.me.com:993`, SMTP `smtp.mail.me.com:587`)
   * **Outlook / Office 365:** Microsoft Account Security -> App Passwords (IMAP `outlook.office365.com:993`, SMTP `smtp.office365.com:587`)
2. On your Slot 2 computer, create `~/.cc-g2/email-accounts.json` (using TextEdit/Nano or ask your AI for a single terminal command with a placeholder so you never paste your password into chat):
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
3. Lock permissions and restart your Slot 2 backend:
```bash
chmod 600 ~/.cc-g2/email-accounts.json
```
4. Open **OM3GA HUB -> Advanced App Configuration** and toggle **Email** **ON**.
   * *Success:* Your configured account name and recent inbox messages appear inside Email.

---

## 14. Terminals Setup (Claude Code + tmux — Requires Slot 2)

*Requires **Section 11 (Slot 2 Active)** on macOS or Linux.*

1. Install **Claude Code** and `tmux`:
```bash
npm install -g @anthropic-ai/claude-code
claude --version
```
   *(Run `claude` once in your terminal to complete sign-in.)*
2. Edit `~/.cc-g2/config.json` so `"projects"` points to your real folders (keep your existing `"token"` unchanged):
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
3. Start a persistent `tmux` session and launch `claude` inside it:
```bash
tmux new -s Main
```
   * Inside `tmux`, run `claude`.
   * Detach while leaving it running: press **`Ctrl + B`**, release, then press **`D`**.
   * **Keep it alive:** If your computer goes to sleep or the `tmux` session exits, your glasses will show no active terminal. To jump back into that session anytime on your computer, run `tmux attach -t Main`.
4. Open **OM3GA HUB -> Settings -> Advanced Settings**, confirm **Slot 2** is green, and toggle **Terminals** **ON**.
5. **Voice Tip:** Say **`"Hey Omega, open Terminals"`** or **`"Hey Omega, open Claude Code"`** to open Terminals. *(Saying `"Hey Omega, open Claude"` opens **AI Chat**, not Terminals.)*

---

## 15. Desktop Media Control (Requires Slot 2)

* **Linux:** Works automatically over local D-Bus / MPRIS (`playerctl`) for Spotify, Chrome, YouTube, VLC, etc.
* **macOS (or Linux controlling a remote Mac):** Once passwordless SSH is working (Section 12C), add `MAC_MEDIA_SSH=yourmacuser@your-mac-ip` (or reuse `MAC_SSH`) in `om3ga-hub-g2/backend/.env` and restart the backend.
* Control playback via the **Media** pull-down widget or voice (`"Hey Omega, pause"`, `"next track"`, `"volume up"`).

---

## 16. Full Self-Hosting (Run Everything Without `api.om3ga.ai`)

To run **100% of OM3GA HUB** on your own computer instead of using `https://api.om3ga.ai`:

1. Complete **Section 11A–11C** (`git clone`, `bun install`, and Tailscale Serve / Cloudflare HTTPS verified with `pong`).
2. Create `om3ga-hub-g2/backend/.env` with keys for the engines you want:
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
# Optional custom assistant bridge
O3_CLIENT_URL=http://127.0.0.1:8910
```
3. Start the backend (`bun run src/index.ts`), then paste your own **HTTPS URL** and `~/.cc-g2/config.json` **token** directly into **Slot 1 (Server Connection)** inside OM3GA HUB and leave **Slot 2** blank.

---

## 17. Troubleshooting (Match What You See)

| What You See | Likely Cause | Exact Fix |
| :--- | :--- | :--- |
| **Invite code says "already used on another device"** | Code was already activated on a different Even account | Ask for a fresh invite code. *(Same Even account can reuse its own code after a reinstall.)* |
| **"Hey Omega" or Clear Voice hears nothing after an update** | G2 Bluetooth mic stream stalled | Check `"Hey Omega"` badge (should say `● G2 MIC LIVE`). If stuck, tap both G2 temples 5 times rapidly to reboot glasses, then reopen the Even app. |
| **Terminals shows "Beta Preview" or Messages/Email say "Connect Personal Companion Bridge"** | Slot 1 is on `api.om3ga.ai` and Slot 2 is empty | Complete **Section 11** and connect your computer in **Personal Companion Bridge -> Bridge Setup**. |
| **Bridge Diagnose fails (`Load failed` / `Network Error`)** | Using `http://` instead of `https://`, missing `:8787`, or Tailscale is OFF on phone | Confirm URL starts with **`https://`**, matches `tailscale serve status`, returns `pong` in phone Safari/Chrome, and Tailscale is **ON**. |
| **`wrong bearer token (401)`** | Token mismatch or trailing space | Re-copy the exact `"token"` value from `~/.cc-g2/config.json` (Slot 2) or your Hosted account (Slot 1). |
| **Calendar says `No calendar connected`** | No external `.ics` or CalDAV feed added | Follow **Section 8** to paste your Google/iCloud/Outlook `.ics` URL in **Calendar -> + Connect Feed**. |
| **Brightness Level 1 (20%) is locked** | Clear Voice **Dim Own Voice** reserves Level 1 | Turn **Dim Own Voice** OFF in Clear Voice settings, or use **Movie Mode**. |
| **Mac Relay prints `Operation not permitted`** | macOS Full Disk Access not enabled (or script not restarted after enabling) | Enable **Full Disk Access** for Terminal, `sshd-keygen-wrapper`, and Python3 in macOS Privacy & Security, then stop (`Ctrl + C`) and restart `mac_relay.py`. |
| **Email shows empty / auth error** | Regular password used instead of 16-char App Password | Turn on 2FA and generate an App Password (Section 13) for `~/.cc-g2/email-accounts.json`, then restart backend. |

### Exiting OM3GA HUB Back to Even Realities

- **Display (Home) double-tap:** Double-tap your temple or R1 ring on the Home Display to trigger Even OS's native exit confirmation and return to Even Realities.
- **Home Display Controls:** Single-tap to open the Dashboard or a highlighted Favorite; double-tap anywhere on the Home Display to open the native Exit confirmation dialog.
- **Dashboard Exit:** Scroll to **`● EXIT`** at the bottom of the OM3GA HUB Dashboard.
- **Voice Exit (anywhere):** Say **`"Hey Omega, exit"`** or **`"Hey Omega, exit Omega Hub"`** (or **`"Omega, exit"`** when Quick "Omega" Commands is enabled).

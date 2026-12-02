# OM3GA HUB — User Notes & Quick Reference

## 1. Status Circle vs. Phone Signal Bars
The circle in the top-left of your glasses HUD tracks the **host PC backend tunnel**, not your phone's cellular bars:
- **● (Solid):** Connected to host PC / actively listening.
- **◐ (Half):** Actively transcribing or syncing with host PC.
- **○ (Hollow):** Host PC unreachable — offline-capable tools automatically fall back to on-device phone processing.

## 2. Offline vs. Online App Breakdown
| Tier | Apps / Features | Behavior Without Cell or PC Tunnel |
| :--- | :--- | :--- |
| **100% Real-Time Offline** | Clear Voice, Language Co-Pilot, "Hey OM3GA" Voice Wake, Local Notes | Runs locally on your iPhone using on-device Whisper/storage. Clear Voice displays `LOCAL` vs `PC` in the status bar. |
| **Offline Cached Read** | Calendar, Messages, Call Alerts, Email, Crypto / Portfolio | Displays last synced data from on-device cache instead of failing blank. |
| **Needs Cell or Host PC** | O3, Grok, Terminals, PC Media, Live SMS/Email Send, New Nav Routes | Requires Tailscale/host PC or active cell/Wi-Fi. Active Drive Nav routes continue tracking via phone GPS after start. |

## 3. Remote Connectivity & Tailscale Setup
- Your **iPhone** must hold its own active Tailscale tunnel to your host PC (using the PC's Tailscale IP or MagicDNS, not a home `192.168.x.x` LAN address). A laptop's Tailscale connection does not bridge your phone.
- **Flapping tunnel tip (iOS):** During Wi-Fi-to-cellular handoffs, iOS Tailscale can stall. Open the Tailscale iOS app, turn **VPN On Demand OFF**, and toggle the tunnel off/on manually.

## 4. Glasses Brightness (Levels 1–5) & Display Off
- **5 Discrete Brightness Levels:** `Level 1` (20%) through `Level 5` (100%), controlled in the phone app or by voice:
  - `"Hey OM3GA, set brightness to level 3"` / `"Hey OM3GA, turn display to level 2"`
  - `"Hey OM3GA, dim the glasses"` / `"Hey OM3GA, brighten the glasses"`
- **Display Off Mode:** Say `"Hey OM3GA, turn display off"` (or tap **Display Off** in the phone app) to blank all pixels while keeping `"Hey OM3GA"` voice wake listening.
  - **Wake Display:** Double-tap the R1 ring, tap the glasses temple, or say `"Hey OM3GA"` (wakes directly into `[I'm listening]`).
- **Native OS Controls:** `Tap then long-press` on the R1 ring or temple still opens Even G2's system brightness / Display Off menu.

## 5. Clear Voice, Clear View & Dim Own Voice
- **Voice Commands:** `"Hey OM3GA, run Clear Voice"`, `"OM3GA pause"`, `"OM3GA resume"`, `"OM3GA stop"`. Double-tap the R1 ring (`2tap`) anytime to exit.
- **Dim Own Voice (Default ON):** Uses directional speaker detection to dim your own spoken lines instead of deleting them, in both **Full Screen** and **Clear View** modes.
  - Because **Level 1 (20%)** is reserved for dimming your own captions, attempting to dim to Level 1 while **Dim Own Voice** is ON displays: *"You cannot dim any lower with current Clear Voice settings."*
  - Toggle **Dim Own Voice OFF** in the phone app to unlock Level 1.
- **Clear View Mode:** Places 4 live caption lines in the lower half of the lenses so captions sit just below the speaker's eyes without looking away.
- **Room Gate Presets:** `Wide` (quiet room), `Table` (default conversation), `Tight` (noisy environment). `Ignore Own Voice` defaults to OFF; `Save on Exit` optionally exports your transcript to Notes.

## 6. iOS & Microphone Diagnostics
- On long Clear Voice sessions, keep the phone screen unlocked if iOS throttles background WebView audio.
- Check the `Room floor / Last peak` readout in the phone app's Clear Voice card to confirm live mic signal levels.

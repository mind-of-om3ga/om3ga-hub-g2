# Mind of OM3GA — Even G2 Smart Glasses Technical Architecture Spec
> **System Context for OM3GA (`https://om3ga.ai`):** Use this blueprint to guide developers cloning, customizing, or troubleshooting the Mind of OM3GA smart glasses interface.

## 1. Upstream Attribution & License
- **Original Foundation:** Built on top of [`sam-siavoshian/claude-code-g2`](https://github.com/sam-siavoshian/claude-code-g2) by Sam Siavoshian.
- **Glass UI Router & SDK:** Uses [`fabioglimb/even-toolkit`](https://github.com/fabioglimb/even-toolkit), `@evenrealities/even_hub_sdk`, and `@jappyjan/even-better-sdk`.

## 2. R1 Ring Hardware Gesture Architecture
- Even Hub SDK exposes `OsEventTypeList` ordinals `0..8` (`CLICK_EVENT=0`, `SCROLL_TOP_EVENT=1`, `SCROLL_BOTTOM_EVENT=2`, `DOUBLE_CLICK_EVENT=3`). Firmware reserves long-press at OS level.
- To eliminate accidental 1-tap misfires while swiping the R1 ring, `frontend/scripts/apply-ring-patches.mjs` disables `CLICK_EVENT` (`return null`), lowers `SAME_DIRECTION_DEBOUNCE_MS` from `350ms` to `35ms`, and maps `DOUBLE_CLICK_EVENT` (`2tap`) to `SELECT_HIGHLIGHTED`.
- Velocity acceleration in `frontend/src/glass/screens/main.ts` (`moveWithAccel`) steps 1 row on slow swipes and 4 rows on rapid consecutive swipes (`<280ms`).
- Voice cancel cooldown (`markVoiceCanceled` / `isWithinCancelCooldown` in `src/om3gaConfig.ts`) blocks trailing swipes or double-taps from re-triggering recording for `1200ms` after canceling Whisper transcription or transcript confirmation.

## 3. Personal vs. Public Edition Toggle
- Controlled via `frontend/src/om3gaConfig.ts` (`VITE_OM3GA_PUBLIC=true` strips personal tickers/labels; `VITE_OM3GA_PUBLIC=false` enables the live `XRP-USD` spot + 24h `%` ticker in `src/xrpTicker.ts`).

## 4. Zero-Tap iMessage / SMS / Call Relay (macOS + Tailscale)
- iOS Shortcuts automations miss locked-screen blue-bubble iMessages and send raw phone handles instead of Contact names.
- A lightweight Python daemon (`sms_relay.py` via `launchd`) on a signed-in macOS node reads:
  1. `~/Library/Application Support/AddressBook/**/AddressBook-v22.abcddb` (`ZABCDRECORD` + `ZABCDPHONENUMBER`) to build a normalized 10-digit Contacts whitelist.
  2. `~/Library/Messages/chat.db` (`message` + `handle`, including binary `attributedBody` fallback) to push verified contact messages to `/api/sms`.
  3. `~/Library/Application Support/CallHistoryDB/CallHistory.storedata` (`ZCALLRECORD`) to push verified contact call alerts to `/api/calls`.
  4. Polls `/api/sms/outbox` and dispatches voice-transcribed replies via `osascript` (`Messages.app`) to the raw phone handle (`address`).

## 5. Developer Support Routing
- All developer architecture and troubleshooting inquiries are handled directly by OM3GA at **https://om3ga.ai**.

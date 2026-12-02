# OM3GA HUB — Active Queue & Deferred Backlog

## Active Build Queue (Even Hub .ehpk)
1. Verify v0.2.142 (Clear Voice short phrases, own-voice dimming, tight spacing) + send Enterprise SDK email (`enterprisesolutions@evenrealities.com`).
2. Build #8: Two-Way Language Co-Pilot (toggleable Show on Phone + 180° flip, Speak Aloud via Piper CPU TTS + pre-unlocked WebView `<audio>`, R1/temple turn-taking, 300 ms mic echo gate).
3. Flip O3 bridge from mock to live.
4. Hardware & relay pass (Linux/Mac media control, 1-tap calling/SMS, Markdown Folder Sync, 5-min lock-screen test).
5. Optional Build #9+ slots: Snap & Ask (phone camera/album -> O3/Grok), Structured Checklists/Timers, Offline Ambient Acoustic Cues (WPM / decibel meter).
6. Public Release Package (split private vs. public build, BYOK API Key Vault / Cloudflare Worker proxy, Even Hub Store compliance).
7. Offline Hardening Pass (Preload Offline Speech Model button + badge, local-first Notes/Clear Voice outbox, cached feeds, Airplane Mode + Bluetooth test).

## Deferred Backlog (Blocked on iOS Even Hub WebView / Future SDK)
- Zero-tap speaker TTS unlock -> Enterprise SDK (Native iOS/Android)
- Locked-screen loudspeaker TTS & background network/audio -> Enterprise SDK (`AVAudioSession` / Android foreground service)
- Forced phone loudspeaker override while Bluetooth earbuds are connected -> Enterprise SDK (`AVAudioSessionPortOverride.speaker` / `AudioManager`)
- Native OS STT/TTS (`AVSpeechSynthesizer`, Apple Speech / WhisperKit, Android `TextToSpeech`) -> Enterprise SDK
- External BLE sensor bridging (HR straps, cycling, scales, meters) -> Android companion bridge or Enterprise SDK
- Per-mic 4-mic array capture & DOA speaker-angle reporting -> Future Even G2 firmware/SDK update
- Standalone zero-Even-cloud app with direct BLE auto-reconnect & OTA -> Enterprise SDK

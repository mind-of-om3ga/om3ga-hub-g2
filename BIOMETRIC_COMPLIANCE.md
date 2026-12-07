# OM3GA HUB — Hosted Voice Profile Biometric Compliance Summary

**Operator:** Om3ga.AI LLC  
**Service Endpoint:** `https://api.om3ga.ai`  
**Public Biometric Policy:** `https://om3ga.ai/hub/privacy#biometrics`  
**Feature Scope:** Optional Hosted Voice Profile for ClearVoice own-voice dimming (`HOSTED_VP_ENABLED`)

---

## 1. Purpose & Optionality
Voice Profile is an opt-in enhancement that allows ClearVoice to distinguish the wearer's voice from nearby speakers and visually dim self-spoken captions on Even Realities G2 glasses. Core ClearVoice live captioning, Movie Mode, and all other OM3GA HUB features operate fully without enrolling a Voice Profile. Movie Mode (bottom-4-row theater closed captioning) automatically bypasses voiceprint comparison and own-voice dimming.

## 2. Regional Exclusion (Fail-Closed Geo-Gating)
Hosted Voice Profile enrollment is blocked in U.S. jurisdictions with strict biometric statutes: **Illinois (IL), Texas (TX), Colorado (CO), Washington (WA), Connecticut (CT), and California (CA)**, as well as outside the United States.

Geo-gating is enforced server-side in `backend/src/voiceGeo.ts` using two independent checks:
1. **Network Geolocation (Anti-Spoofing Enforced):** A Cloudflare Request Header Transform Rule scoped exclusively to `api.om3ga.ai` injects `x-om3ga-country` and `x-om3ga-region-code` from Cloudflare's edge IP intelligence. Caddy on the origin server maps those headers to `cf-ipcountry` and `cf-region-code` and rejects all direct, non-Cloudflare requests to `api.om3ga.ai` with HTTP `403`, preventing client-side header spoofing.
2. **Billing Jurisdiction Check:** Subscription billing country and state metadata are verified alongside network geolocation. Missing, unrecognized, or restricted jurisdictions fail closed.

## 3. Proactive Statutory Consent ("Belt-and-Suspenders" Standard)
Even though residents of IL, TX, CO, WA, CT, and CA are excluded from Hosted Voice Profile enrollment, **every eligible user** must complete the full statutory consent workflow (`BiometricConsentModal`) before enrollment unlocks. This protects against VPN/travel edge cases and future-proofs OM3GA HUB as additional states enact biometric legislation.

Prior to recording any audio sample, the user must:
* Review the written biometric collection, purpose, retention, and destruction notice linking to `https://om3ga.ai/hub/privacy#biometrics`.
* Explicitly attest that they are **18 or older**, a **U.S. resident**, and **not located in IL, TX, CO, WA, CT, or CA**.
* Check the consent acknowledgment box (which unlocks the submit control) and execute an electronic signature.
* Consent status and timestamp are recorded with the tenant's Voice Profile metadata and displayed in **Clear Voice -> Your Voice Profile**.

## 4. Processing, Encryption & Zero Raw Audio Retention
* **On-Host Inference:** Speaker embeddings are computed directly on Om3ga.AI LLC's hosted backend using `TitaNet-Small` (`nemo_en_titanet_small.onnx` via `sherpa-onnx`). Voice samples are never sent to external third-party biometric vendors.
* **No Raw Audio Storage:** Enrollment audio is processed in memory solely to derive a numerical speaker embedding vector and is discarded immediately afterward.
* **Encryption at Rest:** Stored embeddings are encrypted at rest by `backend/src/voiceprintStore.ts` using a dedicated server-side encryption key (`OM3GA_VP_KEY`) stored in `/etc/om3ga-hub/env`, with strict per-tenant storage isolation under `/var/lib/om3ga-hub`.
* **No Sale or Commercial Sharing:** Voice embeddings are used strictly to deliver ClearVoice own-voice dimming for the enrolled user and are never sold, leased, traded, or shared for advertising or third-party profiling.

## 5. User Control & Destruction
* **One-Tap Self-Service Deletion:** Users can permanently delete their encrypted Voice Profile at any time via **Clear Voice -> Your Voice Profile -> Delete Voice Profile**.
* **Feature Disablement:** Toggling Voice Profile off or deleting the profile immediately stops speaker comparison while leaving ClearVoice captions intact.
* **Self-Hosted Alternative:** Users running a self-hosted backend retain all voiceprint processing and storage locally on their own hardware.

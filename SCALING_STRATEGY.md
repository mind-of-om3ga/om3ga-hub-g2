# OM3GA HUB — Hosted Backend Scaling Strategy (`api.om3ga.ai`)

## Current Architecture
- **Host:** `Repo-Om3ga` (Hetzner VPS, co-hosted with Forgejo `repo.om3ga.ai`)
- **Service:** `om3ga-hub.service` (Bun multi-tenant backend + warm CPU `whisper-daemon` running `small.en` and `TitaNet-Small`)
- **Bottleneck:** CPU Whisper transcription takes ~0.72–0.76s per chunk (~75–80 chunks/min max on a single serialized worker). One active ClearVoice / Movie Mode stream sends ~20–30 chunks/min.
- **Current Rate Limits (`/etc/om3ga-hub/env`):**
  - `RATE_LIMIT_BURST_PER_MIN=90`
  - `RATE_LIMIT_BETA_STT_DAILY=4000`
  - `RATE_LIMIT_PAID_STT_DAILY=8000`

## Growth Tiers & Triggers

| Stage | Total Users | Peak Simultaneous Captions | Expected Behavior on `Repo-Om3ga` | Action |
| :--- | :--- | :--- | :--- | :--- |
| **Beta & Launch** | 1–20 | 1–2 streams | ~0.7–1.0s STT latency; Forgejo unaffected. Protected by `billing.ts` `maxPaidTenants` waitlist cap. | Stay on `Repo-Om3ga`. |
| **Early Growth** | ~25–50 | 3–5 streams | Single CPU Whisper worker saturates; caption lag exceeds 2s and CPU spikes slow `repo.om3ga.ai`. | Provision a dedicated Hetzner server for `api.om3ga.ai` (~20–30 subscribers at $5/mo covers dedicated compute and isolates private Git repos). |
| **Scale** | 50–100+ | 10+ streams | Single CPU node cannot keep up with real-time queueing. | Add a multi-worker CPU/GPU STT pool, or route hosted `/api/transcribe` to a low-latency cloud STT API (e.g., Groq Whisper or Deepgram) for sub-300ms latency. |

# O3 Bridge Wire Specification (v1.1)

Single device-agnostic HTTP/JSON contract over Tailscale for talking to
O3/Om3ga from Even G2 smart glasses, iPhone, Mac, and the Pixel 9
Om3ga phone (Android migration early 2027).

## Design Rules
1. Single Adapter Boundary: Only backend/src/o3Bridge.ts talks to
   o3_client_server.py (http://<tailscale-host>:8910). When wrapper
   authentication changes post-bake, only o3Bridge.ts updates.
2. Pre-Test Safety (mock vs live): Defaults to mock. In mock mode,
   /auth and /send are hard-blocked so test prompts never enter O3
   memory or conversation logs. Only GET /health is probed.
3. Tailscale-Only Transport: All clients authenticate to :8787 with
   Authorization: Bearer <token> over the tailnet.
4. Pixel 9 / Android Portability & Post-Bake Slot: The source field
   ("glasses" | "iphone" | "om3ga-phone") lets G2 glasses today and
   the Pixel 9 Om3ga phone app next year share the exact same endpoints,
   while holding voice-hint metadata out of 8910/send until post-bake.

## Endpoints (Base: http://<tailscale-host>:8787/api/o3)

### GET /api/o3/status
    {
      "specVersion": "1.1",
      "mode": "mock",
      "targetUrl": "http://<tailscale-host>:8910",
      "clientReachable": true,
      "wrapperReachable": true,
      "authenticated": false,
      "tier": null,
      "threadId": "ui-xxxxxxxxxxxx"
    }

### POST /api/o3/ask
Request:
    {
      "text": "What is on deck today?",
      "pageCols": 44,
      "pageLines": 8,
      "source": "glasses"
    }

Response:
    {
      "ok": true,
      "specVersion": "1.1",
      "mode": "mock",
      "prompt": "What is on deck today?",
      "reply": "Full reply text...",
      "pages": [["line 1", "line 2"]],
      "pageCount": 1,
      "threadId": "mock-standin",
      "model": "stand-in",
      "ts": 1763660000000
    }

### GET /api/o3/latest
Returns { "specVersion": "1.1", "mode": "mock", "latest": <turn|null> }
so reconnecting devices (glasses or Pixel 9) resume the active answer.

### POST /api/o3/target
Body: { "mode": "mock" | "live" }. Persists in ~/.cc-g2/o3-bridge.json.

### POST /api/o3/connect
Sent when a client opens the O3 view (e.g. { "source": "glasses", "device": "even-g2" }).
- Pre-bake: no-op on :8910; returns { "ok": true, "greeted": false, "greetingTurn": null }.
- Post-bake: notifies wrapper that user connected on G2 glasses (or Pixel 9) and
  optionally returns greetingTurn to render immediately on Line 1.

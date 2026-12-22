import type { Request, Response } from 'express'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const O3_SPEC_VERSION = '1.1'
export type O3BridgeMode = 'mock' | 'live'

const STATE_DIR = join(homedir(), '.cc-g2')
const STATE_FILE = join(STATE_DIR, 'o3-bridge.json')
const O3_CLIENT_URL = (
  process.env.O3_CLIENT_URL ?? 'http://127.0.0.1:8910'
).replace(/\/+$/, '')

// =====================================================================
// ISOLATED O3 CLIENT ADAPTER (ONLY CODE THAT TALKS TO PORT 8910)
// When O3 wrapper auth/protocol changes later, ONLY update these 3 fns.
// =====================================================================

interface O3HealthRaw {
  ok?: boolean
  thread_id?: string
  authenticated?: boolean
  tier?: string | null
  wrapper_reachable?: boolean
}

async function o3ClientHealth(): Promise<O3HealthRaw | null> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 2500)
  try {
    const res = await fetch(O3_CLIENT_URL + '/health', {
      method: 'GET',
      signal: ctl.signal,
    })
    if (!res.ok) return null
    return (await res.json()) as O3HealthRaw
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

async function o3ClientAuth(force = false): Promise<void> {
  if (getO3Mode() !== 'live') {
    throw new Error('O3 /auth hard-blocked in mock mode')
  }
  const qs = force ? '?force=true' : ''
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 30_000)
  try {
    const res = await fetch(O3_CLIENT_URL + '/auth' + qs, {
      method: 'POST',
      signal: ctl.signal,
    })
    if (!res.ok) {
      const txt = await res.text().catch(() => '')
      throw new Error(
        'O3 /auth HTTP ' + res.status + ': ' + txt.slice(0, 140)
      )
    }
  } finally {
    clearTimeout(t)
  }
}

async function o3ClientSend(message: string): Promise<Record<string, any>> {
  if (getO3Mode() !== 'live') {
    throw new Error('O3 /send hard-blocked in mock mode')
  }
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 180_000)
  try {
    const res = await fetch(O3_CLIENT_URL + '/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
      signal: ctl.signal,
    })
    if (!res.ok) {
      const txt = await res.text().catch(() => '')
      throw new Error(
        'O3 /send HTTP ' + res.status + ': ' + txt.slice(0, 140)
      )
    }
    return (await res.json()) as Record<string, any>
  } finally {
    clearTimeout(t)
  }
}

// =====================================================================
// BRIDGE STATE, PAGING & STAND-IN RESPONDER
// =====================================================================

export interface O3TurnPayload {
  ok: boolean
  specVersion: string
  mode: O3BridgeMode
  source?: string
  prompt: string
  reply: string
  pages: string[][]
  pageCount: number
  threadId: string | null
  model: string | null
  ts: number
  error?: string
}

let currentMode: O3BridgeMode = loadSavedMode()
let latestTurn: O3TurnPayload | null = null

function loadSavedMode(): O3BridgeMode {
  const envMode = (process.env.O3_BRIDGE_MODE ?? '').trim().toLowerCase()
  if (envMode === 'live' || envMode === 'mock') return envMode
  try {
    if (existsSync(STATE_FILE)) {
      const raw = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
      if (raw?.mode === 'live' || raw?.mode === 'mock') return raw.mode
    }
  } catch {}
  saveMode('mock')
  return 'mock'
}

function saveMode(mode: O3BridgeMode): void {
  try {
    mkdirSync(STATE_DIR, { recursive: true })
    writeFileSync(STATE_FILE, JSON.stringify({ mode }, null, 2))
  } catch {}
}

export function getO3Mode(): O3BridgeMode {
  return currentMode
}

export function setO3Mode(mode: O3BridgeMode): O3BridgeMode {
  currentMode = mode
  saveMode(mode)
  console.log('[o3-bridge] target mode -> ' + mode.toUpperCase())
  return currentMode
}

export function paginateText(
  text: string,
  cols = 44,
  linesPerPage = 8
): string[][] {
  const clean = text.replace(/\r\n/g, '\n').trim()
  if (!clean) return [['(empty reply)']]

  const wrapped: string[] = []
  for (const para of clean.split('\n')) {
    const trimmed = para.trim()
    if (!trimmed) {
      if (wrapped.length > 0 && wrapped[wrapped.length - 1] !== '') {
        wrapped.push('')
      }
      continue
    }
    let cur = ''
    for (const word of trimmed.split(/\s+/)) {
      if (!word) continue
      if (!cur) {
        cur = word.length > cols ? word.slice(0, cols) : word
      } else if (cur.length + 1 + word.length <= cols) {
        cur += ' ' + word
      } else {
        wrapped.push(cur)
        cur = word.length > cols ? word.slice(0, cols) : word
      }
    }
    if (cur) wrapped.push(cur)
  }

  const pages: string[][] = []
  for (let i = 0; i < wrapped.length; i += linesPerPage) {
    pages.push(wrapped.slice(i, i + linesPerPage))
  }
  return pages.length > 0 ? pages : [['(empty reply)']]
}

async function buildStandInReply(prompt: string): Promise<string> {
  const h = await o3ClientHealth()
  const tid = h?.thread_id ?? 'ready'
  const reach = h?.ok
    ? 'o3-client on :8910 is REACHABLE (thread ' + tid + ').'
    : 'o3-client on :8910 is currently offline or unreachable.'
  return (
    '[STAND-IN MODE] Heard clearly: "' + prompt + '". ' +
    'Nothing was sent to O3, so wrapper state and memory stay 100% clean ' +
    'for your bake and adapter test. Health check: ' + reach + ' ' +
    'Swipe down on your ring to verify Page 2 paging on the G2 display, ' +
    'and run ./set-o3-mode.sh live after the adapter test to go live.'
  )
}

export async function o3StatusHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const h = await o3ClientHealth()
  res.json({
    specVersion: O3_SPEC_VERSION,
    mode: currentMode,
    targetUrl: O3_CLIENT_URL,
    clientReachable: Boolean(h?.ok),
    wrapperReachable: h ? Boolean(h.wrapper_reachable ?? h.ok) : null,
    authenticated: h ? Boolean(h.authenticated) : null,
    tier: h?.tier ?? null,
    threadId: h?.thread_id ?? null,
  })
}

export function o3LatestHandler(_req: Request, res: Response): void {
  res.json({
    specVersion: O3_SPEC_VERSION,
    mode: currentMode,
    latest: latestTurn,
  })
}

export function o3TargetHandler(req: Request, res: Response): void {
  const m = String(req.body?.mode ?? '').trim().toLowerCase()
  if (m !== 'mock' && m !== 'live') {
    res.status(400).json({ error: 'mode must be "mock" or "live"' })
    return
  }
  const updated = setO3Mode(m)
  res.json({ ok: true, specVersion: O3_SPEC_VERSION, mode: updated })
}

export async function o3AskHandler(
  req: Request,
  res: Response
): Promise<void> {
  const text = String(req.body?.text ?? '').trim()
  const cols = Math.max(24, Math.min(60, Number(req.body?.pageCols) || 44))
  const rows = Math.max(3, Math.min(10, Number(req.body?.pageLines) || 8))

  if (!text) {
    res.status(400).json({ error: 'text required' })
    return
  }

  if (currentMode === 'mock') {
    const reply = await buildStandInReply(text)
    const pages = paginateText(reply, cols, rows)
    const payload: O3TurnPayload = {
      ok: true,
      specVersion: O3_SPEC_VERSION,
      mode: 'mock',
      prompt: text,
      reply,
      pages,
      pageCount: pages.length,
      threadId: 'mock-standin',
      model: 'stand-in',
      ts: Date.now(),
    }
    latestTurn = payload
    console.log('[o3:mock]', text)
    res.json(payload)
    return
  }

  // LIVE MODE (only active after user switches mode to 'live')
  try {
    const health = await o3ClientHealth()
    if (!health?.ok) {
      throw new Error('Cannot reach O3 client at ' + O3_CLIENT_URL)
    }
    if (!health.authenticated) {
      await o3ClientAuth(false)
    }

    let data = await o3ClientSend(text)
    if (data?.needs_reauth || data?.wrapper_deauthed) {
      await o3ClientAuth(true)
      data = await o3ClientSend(text)
    }
    if (data?.error && !data?.response) {
      throw new Error(String(data.error))
    }

    const reply = String(data?.response ?? '').trim() || '(no response)'
    const pages = paginateText(reply, cols, rows)
    const payload: O3TurnPayload = {
      ok: true,
      specVersion: O3_SPEC_VERSION,
      mode: 'live',
      prompt: text,
      reply,
      pages,
      pageCount: pages.length,
      threadId: typeof data?.thread_id === 'string' ? data.thread_id : null,
      model: typeof data?.model === 'string' ? data.model : 'o3',
      ts: Date.now(),
    }
    latestTurn = payload
    console.log('[o3:live] ok, pages:', pages.length)
    res.json(payload)
  } catch (err) {
    const msg = (err as Error).message || 'O3 request failed'
    console.error('[o3:live] error:', msg)
    const errText = 'Error: ' + msg
    const pages = paginateText(errText, cols, rows)
    res.status(502).json({
      ok: false,
      specVersion: O3_SPEC_VERSION,
      mode: 'live',
      prompt: text,
      reply: errText,
      pages,
      pageCount: pages.length,
      threadId: null,
      model: null,
      ts: Date.now(),
      error: msg,
    })
  }
}

// Post-bake hook: when wrapper supports G2 glasses presence, forward
// { source, device } here so O3 greets the user on Line 1 upon connect.
export async function o3ConnectHandler(
  req: Request,
  res: Response
): Promise<void> {
  const source = String(req.body?.source ?? 'glasses')
  const device = String(req.body?.device ?? 'even-g2')
  const h = await o3ClientHealth()
  res.json({
    ok: true,
    specVersion: O3_SPEC_VERSION,
    mode: currentMode,
    source,
    device,
    clientReachable: Boolean(h?.ok),
    greeted: false,
    greetingTurn: null,
  })
}

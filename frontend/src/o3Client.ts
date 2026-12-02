import { store } from './store'
import { getConnMode } from './offlineEngine'

export type O3BridgeMode = 'mock' | 'live'
export type O3DeviceSource = 'glasses' | 'iphone' | 'om3ga-phone'

export interface O3Status {
  specVersion: string
  mode: O3BridgeMode
  targetUrl: string
  clientReachable: boolean
  wrapperReachable: boolean | null
  authenticated: boolean | null
  tier: string | null
  threadId: string | null
}

export interface O3Turn {
  ok: boolean
  specVersion: string
  mode: O3BridgeMode
  prompt: string
  reply: string
  pages: string[][]
  pageCount: number
  threadId: string | null
  model: string | null
  ts: number
  error?: string
}

let o3Status: O3Status | null = null
let latestTurn: O3Turn | null = null
let o3Busy = false
let busyStartedAt = 0
let busyTimer: ReturnType<typeof setInterval> | null = null
let o3Cursor = 0
let hasAnnouncedConnect = false
const subs = new Set<() => void>()

function emit(): void {
  subs.forEach((fn) => fn())
}

export function subscribeO3(fn: () => void): () => void {
  subs.add(fn)
  return () => { subs.delete(fn) }
}

export function getO3Status(): O3Status | null {
  return o3Status
}

export function getLatestO3Turn(): O3Turn | null {
  return latestTurn
}

export function isO3Busy(): boolean {
  return o3Busy
}

export function getO3BusySec(): number {
  if (!o3Busy || !busyStartedAt) return 0
  return Math.max(0, Math.round((Date.now() - busyStartedAt) / 1000))
}

export function getO3Cursor(): number {
  return o3Cursor
}

export function setO3Cursor(idx: number): void {
  o3Cursor = Math.max(0, idx)
}

function creds(): { baseUrl: string; token: string } {
  const { backendUrl, token } = store.getState()
  return {
    baseUrl: (backendUrl || '').replace(/\/+$/, ''),
    token: token || '',
  }
}

export async function refreshO3Status(): Promise<void> {
  if (getConnMode() === 'phone') return
  const { baseUrl, token } = creds()
  if (!baseUrl) return
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 3500)
  try {
    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = 'Bearer ' + token
    const stRes = await fetch(baseUrl + '/api/o3/status', {
      headers,
      signal: ctl.signal,
    })
    if (stRes.ok) {
      o3Status = (await stRes.json()) as O3Status
      emit()
    }
  } catch {
  } finally {
    clearTimeout(t)
  }
}

export async function notifyO3GlassesConnected(): Promise<void> {
  void refreshO3Status()
  if (hasAnnouncedConnect || getConnMode() === 'phone') return
  const { baseUrl, token } = creds()
  if (!baseUrl) return
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 4000)
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (token) headers['Authorization'] = 'Bearer ' + token
    const res = await fetch(baseUrl + '/api/o3/connect', {
      method: 'POST',
      headers,
      body: JSON.stringify({ source: 'glasses', device: 'even-g2' }),
      signal: ctl.signal,
    })
    if (res.ok) {
      hasAnnouncedConnect = true
      const data = (await res.json()) as {
        greeted?: boolean
        greetingTurn?: O3Turn | null
      }
      if (data?.greeted && data?.greetingTurn && !latestTurn) {
        latestTurn = data.greetingTurn
        o3Cursor = 0
        emit()
      }
    }
  } catch {
  } finally {
    clearTimeout(t)
  }
}

export async function askO3(
  text: string,
  source: O3DeviceSource = 'glasses'
): Promise<O3Turn | null> {
  const clean = text.trim()
  if (!clean) return null

  const { baseUrl, token } = creds()
  if (getConnMode() === 'phone' || !baseUrl) {
    const msg =
      'O3 runs on your Bizon over Tailscale. Switch MODE from ' +
      'OFFLINE PHONE to AUTO and verify Tailscale is connected.'
    const offlineTurn: O3Turn = {
      ok: false,
      specVersion: '1.1',
      mode: o3Status?.mode ?? 'mock',
      prompt: clean,
      reply: msg,
      pages: [[
        'O3 runs on your Bizon over Tailscale.',
        'Switch MODE to AUTO and check Tailscale.',
      ]],
      pageCount: 1,
      threadId: null,
      model: null,
      ts: Date.now(),
    }
    latestTurn = offlineTurn
    o3Cursor = 0
    emit()
    return offlineTurn
  }

  o3Busy = true
  busyStartedAt = Date.now()
  o3Cursor = 0
  if (busyTimer) clearInterval(busyTimer)
  busyTimer = setInterval(() => emit(), 1000)
  emit()

  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 185_000)
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (token) headers['Authorization'] = 'Bearer ' + token
    const res = await fetch(baseUrl + '/api/o3/ask', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text: clean,
        pageCols: 44,
        pageLines: 8,
        source,
      }),
      signal: ctl.signal,
    })
    const data = (await res.json()) as O3Turn
    latestTurn = data
    o3Cursor = 0
    return data
  } catch (err) {
    const msg = (err as Error).message || 'Could not reach O3 bridge'
    const errLine = 'Connection error: ' + msg.slice(0, 26)
    const failTurn: O3Turn = {
      ok: false,
      specVersion: '1.1',
      mode: o3Status?.mode ?? 'mock',
      prompt: clean,
      reply: 'Connection error: ' + msg,
      pages: [[errLine]],
      pageCount: 1,
      threadId: null,
      model: null,
      ts: Date.now(),
      error: msg,
    }
    latestTurn = failTurn
    o3Cursor = 0
    return failTurn
  } finally {
    clearTimeout(timer)
    if (busyTimer) {
      clearInterval(busyTimer)
      busyTimer = null
    }
    o3Busy = false
    emit()
  }
}

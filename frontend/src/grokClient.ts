import { readPersistedSync, writePersisted, registerPersistedKey } from './persistStorage'
import { store } from './store'
import { shouldUsePhoneAi, markPcReachable } from './offlineEngine'

export interface GrokSessionSummary {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  model: string
  turnCount: number
  lastPrompt: string
  lastReply: string
  pages: string[][]
}

const LS_KEY = 'om3ga_grok_sessions_v1'

function loadCached(): GrokSessionSummary[] {
  try {
    const raw = readPersistedSync(LS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as GrokSessionSummary[]
    }
  } catch {}
  return []
}

function saveCached(list: GrokSessionSummary[]): void {
  try {
    writePersisted(LS_KEY, JSON.stringify(list.slice(0, 40)))
  } catch {}
}

let cachedSessions: GrokSessionSummary[] = loadCached()
let activeSessionId: string | null = null
let transientErrorPages: string[][] | null = null
let grokModel = 'grok-4.7'
let grokBusy = false
let busyStartedAt = 0
let busyTimer: ReturnType<typeof setInterval> | null = null
let grokCursor = 0
const subs = new Set<() => void>()

function emit(): void {
  subs.forEach((fn) => fn())
}

export function subscribeGrok(fn: () => void): () => void {
  subs.add(fn)
  return () => { subs.delete(fn) }
}

export function getGrokSessions(): GrokSessionSummary[] {
  return cachedSessions
}

export function getActiveGrokSessionId(): string | null {
  return activeSessionId
}

export function setActiveGrokSessionId(id: string | null): void {
  activeSessionId = id
  transientErrorPages = null
  grokCursor = 0
  emit()
}

export function getActiveGrokSession(): GrokSessionSummary | null {
  if (!activeSessionId) return null
  return cachedSessions.find((s) => s.id === activeSessionId) ?? null
}

export function getGrokDisplayPages(): string[][] | null {
  if (transientErrorPages) return transientErrorPages
  const s = getActiveGrokSession()
  return s?.pages ?? null
}

export function getGrokModel(): string {
  return grokModel
}

export function isGrokBusy(): boolean {
  return grokBusy
}

export function getGrokBusySec(): number {
  if (!grokBusy || !busyStartedAt) return 0
  return Math.max(0, Math.round((Date.now() - busyStartedAt) / 1000))
}

export function getGrokCursor(): number {
  return grokCursor
}

export function setGrokCursor(idx: number): void {
  grokCursor = Math.max(0, idx)
}

function creds(): { baseUrl: string; token: string } {
  const { backendUrl, token } = store.getState()
  return {
    baseUrl: (backendUrl || '').replace(/\/+$/, ''),
    token: token || '',
  }
}

export async function refreshGrokSessions(): Promise<void> {
  if (shouldUsePhoneAi()) return
  const { baseUrl, token } = creds()
  if (!baseUrl) return
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 3500)
  try {
    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = 'Bearer ' + token
    const res = await fetch(baseUrl + '/api/grok/status', {
      headers,
      signal: ctl.signal,
    })
    if (res.ok) {
      markPcReachable(true)
      const data = (await res.json()) as {
        model?: string
        sessions?: GrokSessionSummary[]
      }
      if (data.model) grokModel = data.model
      if (Array.isArray(data.sessions)) {
        cachedSessions = data.sessions
        saveCached(cachedSessions)
      }
      emit()
    }
  } catch {
  } finally {
    clearTimeout(t)
  }
}

export async function deleteGrokSession(id: string): Promise<void> {
  cachedSessions = cachedSessions.filter((s) => s.id !== id)
  saveCached(cachedSessions)
  if (activeSessionId === id) {
    activeSessionId = null
    grokCursor = 0
  }
  emit()
  if (shouldUsePhoneAi()) return
  const { baseUrl, token } = creds()
  if (!baseUrl) return
  try {
    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = 'Bearer ' + token
    await fetch(baseUrl + '/api/grok/sessions/' + encodeURIComponent(id), {
      method: 'DELETE',
      headers,
    })
  } catch {}
}

export async function askGrok(
  text: string,
  sessionId: string | null
): Promise<void> {
  const clean = text.trim()
  if (!clean) return

  activeSessionId = sessionId ?? '__pending_new__'
  transientErrorPages = null

  const { baseUrl, token } = creds()
  if (shouldUsePhoneAi() || !baseUrl) {
    transientErrorPages = [[
      'Grok routes through your Bizon (:8787).',
      'Check Tailscale or switch MODE to AUTO.',
    ]]
    grokCursor = 0
    emit()
    return
  }

  grokBusy = true
  busyStartedAt = Date.now()
  grokCursor = 0
  if (busyTimer) clearInterval(busyTimer)
  busyTimer = setInterval(() => emit(), 1000)
  emit()

  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 125_000)
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (token) headers['Authorization'] = 'Bearer ' + token
    const res = await fetch(baseUrl + '/api/grok/ask', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text: clean,
        sessionId: sessionId || undefined,
        pageCols: 44,
        pageLines: 8,
      }),
      signal: ctl.signal,
    })
    markPcReachable(true)
    const data = (await res.json()) as {
      ok?: boolean
      session?: GrokSessionSummary
      pages?: string[][]
      error?: string
    }
    if (data.ok && data.session) {
      const updated = data.session
      cachedSessions = [
        updated,
        ...cachedSessions.filter((s) => s.id !== updated.id),
      ]
      saveCached(cachedSessions)
      activeSessionId = updated.id
      transientErrorPages = null
      grokCursor = 0
    } else {
      transientErrorPages = data.pages ?? [[
        'Grok error: ' + String(data.error ?? 'request failed').slice(0, 28),
      ]]
      grokCursor = 0
    }
  } catch (err) {
    const msg = (err as Error).message || 'Connection failed'
    transientErrorPages = [['Connection error: ' + msg.slice(0, 26)]]
    grokCursor = 0
  } finally {
    clearTimeout(timer)
    if (busyTimer) {
      clearInterval(busyTimer)
      busyTimer = null
    }
    grokBusy = false
    emit()
  }
}

import type {
  BackendConfig,
  Session,
  SessionSummary,
  SseEvent,
} from './types'
import { store } from './store'
import {
  getConnMode,
  shouldUsePhoneAi,
  markPcReachable,
  transcribeOffline,
} from './offlineEngine'

export class NotConfiguredError extends Error {
  constructor() {
    super('Backend URL and token are not configured yet')
    this.name = 'NotConfiguredError'
  }
}

function getCreds(): { url: string; token: string } {
  const { backendUrl, token } = store.getState()
  if (!backendUrl || !token) throw new NotConfiguredError()
  return { url: backendUrl, token }
}

async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { url, token } = getCreds()
  const headers = new Headers(init.headers ?? {})
  headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !headers.has('Content-Type') && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json')
  }
  return fetch(url + path, { ...init, headers })
}

async function companionFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const creds = store.getCompanionCreds()
  if (!creds) throw new NotConfiguredError()
  const headers = new Headers(init.headers ?? {})
  headers.set('Authorization', `Bearer ${creds.token}`)
  if (init.body && !headers.has('Content-Type') && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json')
  }
  return fetch(creds.url + path, { ...init, headers })
}

export interface HealthResult {
  ok: boolean
  reason?: string
  failedUrl?: string
  hostedMode?: boolean
}

function describeError(err: unknown): string {
  if (err instanceof Error) {
    const name = err.name && err.name !== 'Error' ? `${err.name}: ` : ''
    return `${name}${err.message || String(err)}`
  }
  return String(err)
}

export async function checkHealth(backendUrl: string, token: string): Promise<HealthResult> {
  const base = backendUrl.replace(/\/$/, '')
  // 1) Reachability check: /api/health is unauthed, so no CORS preflight.
  const healthUrl = base + '/api/health'
  let hostedMode = false
  try {
    const res = await fetch(healthUrl, { method: 'GET' })
    if (!res.ok) return { ok: false, reason: `health HTTP ${res.status}`, failedUrl: healthUrl }
    const data = (await res.json().catch(() => null)) as { hostedMode?: boolean } | null
    hostedMode = Boolean(data?.hostedMode)
  } catch (err) {
    return { ok: false, reason: `can't reach backend: ${describeError(err)}`, failedUrl: healthUrl }
  }
  // 2) Auth check: /api/config needs the bearer token. This triggers a CORS
  //    preflight; if the token is wrong we'll see 401, if CORS is broken
  //    we'll see a network error.
  const cfgUrl = base + '/api/config'
  try {
    const res = await fetch(cfgUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (res.status === 401) return { ok: false, reason: 'wrong bearer token (401)', failedUrl: cfgUrl }
    if (!res.ok) return { ok: false, reason: `config HTTP ${res.status}`, failedUrl: cfgUrl }
    return { ok: true, hostedMode }
  } catch (err) {
    return { ok: false, reason: `auth request blocked: ${describeError(err)}`, failedUrl: cfgUrl }
  }
}

export async function getConfig(): Promise<BackendConfig> {
  const res = await authFetch('/api/config')
  if (!res.ok) throw new Error(`getConfig: ${res.status}`)
  return res.json()
}

export type PermissionMode = 'bypassPermissions' | 'acceptEdits' | 'default'

export interface Settings {
  permissionMode: PermissionMode
  model: string
  defaultProjectName: string
  projects: { name: string }[]
}

export async function getSettings(): Promise<Settings> {
  const res = await companionFetch('/api/settings')
  if (!res.ok) throw new Error(`getSettings: ${res.status}`)
  return res.json()
}

export async function saveSettings(update: Partial<Settings>): Promise<Settings> {
  const res = await companionFetch('/api/settings', {
    method: 'POST',
    body: JSON.stringify(update),
  })
  if (!res.ok) throw new Error(`saveSettings: ${res.status}`)
  return res.json()
}

export async function listSessions(): Promise<SessionSummary[]> {
  const res = await companionFetch('/api/sessions')
  if (!res.ok) throw new Error(`listSessions: ${res.status}`)
  const body = await res.json() as { sessions: SessionSummary[] }
  return body.sessions
}

export async function getSession(id: string): Promise<Session> {
  const res = await companionFetch(`/api/sessions/${encodeURIComponent(id)}`)
  if (!res.ok) throw new Error(`getSession: ${res.status}`)
  const body = await res.json() as { session: Session }
  return body.session
}

export async function createSession(
  projectName: string,
  firstPrompt: string,
): Promise<SessionSummary> {
  const res = await companionFetch('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ projectName, firstPrompt }),
  })
  if (!res.ok) {
    const err = await res.text().catch(() => '')
    throw new Error(`createSession: ${res.status} ${err}`)
  }
  const body = await res.json() as { session: SessionSummary }
  return body.session
}

export async function sendTurn(sessionId: string, text: string): Promise<void> {
  const res = await companionFetch(`/api/sessions/${encodeURIComponent(sessionId)}/turn`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
  if (!res.ok) throw new Error(`sendTurn: ${res.status}`)
}

export async function deleteSession(id: string): Promise<void> {
  const res = await companionFetch(`/api/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
  if (!res.ok) throw new Error(`deleteSession: ${res.status}`)
}

export async function transcribeAudio(
  pcm: Uint8Array,
  lang: 'en' | 'es' | 'ru' | 'zh' = 'en'
): Promise<string> {
  const mode = getConnMode()
  if (shouldUsePhoneAi()) {
    return transcribeOffline(pcm, lang)
  }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 12000)
  try {
    const buf = pcm.buffer.slice(
      pcm.byteOffset,
      pcm.byteOffset + pcm.byteLength
    ) as ArrayBuffer
    const res = await authFetch(
      `/api/transcribe?lang=${encodeURIComponent(lang)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'audio/pcm' },
        body: buf,
        signal: ctl.signal,
      }
    )
    if (!res.ok) throw new Error(`transcribe: ${res.status}`)
    const body = (await res.json()) as { text: string }
    markPcReachable(true)
    return body.text
  } catch (err) {
    markPcReachable(false)
    if (mode === 'pc') throw err
    console.warn('[transcribe] PC unreachable, using Phone Whisper:', err)
    return transcribeOffline(pcm, lang)
  } finally {
    clearTimeout(timer)
  }
}

let lastClearVoiceEngine: 'pc' | 'local' = 'pc'

export function getLastClearVoiceEngine(): 'pc' | 'local' {
  return lastClearVoiceEngine
}

async function transcribeOfflineBounded(pcm: Uint8Array, timeoutMs = 6000): Promise<string> {
  try {
    const res = await Promise.race([
      transcribeOffline(pcm, 'en'),
      new Promise<string>((r) => setTimeout(() => r(''), timeoutMs)),
    ])
    return (res ?? '').trim()
  } catch {
    return ''
  }
}

export async function transcribeWakeAudio(pcm: Uint8Array): Promise<string> {
  if (shouldUsePhoneAi()) {
    try {
      return await transcribeOfflineBounded(pcm, 6000)
    } catch {
      return ''
    }
  }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 4500)
  try {
    const buf = pcm.buffer.slice(
      pcm.byteOffset,
      pcm.byteOffset + pcm.byteLength
    ) as ArrayBuffer
    const res = await authFetch('/api/transcribe?lang=en&fast=1', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/pcm' },
      body: buf,
      signal: ctl.signal,
    })
    if (!res.ok) throw new Error(`wake transcribe: ${res.status}`)
    const body = (await res.json()) as { text?: string }
    markPcReachable(true)
    return (body.text ?? '').trim()
  } catch {
    // Let offlineEngine's 3-miss health probe decide offline state instead of
    // stalling the UI thread on single-threaded WASM after one transient error.
    if (shouldUsePhoneAi()) {
      try {
        return await transcribeOfflineBounded(pcm, 6000)
      } catch {
        return ''
      }
    }
    return ''
  } finally {
    clearTimeout(timer)
  }
}

export interface ClearVoiceTranscribeResult {
  text: string
  speakerSim: number | null
  voiceprintSamples: number
}

export async function transcribeClearVoiceAudio(
  pcm: Uint8Array
): Promise<ClearVoiceTranscribeResult> {
  if (shouldUsePhoneAi()) {
    lastClearVoiceEngine = 'local'
    try {
      const text = await transcribeOfflineBounded(pcm, 6000)
      return { text, speakerSim: null, voiceprintSamples: 0 }
    } catch {
      return { text: '', speakerSim: null, voiceprintSamples: 0 }
    }
  }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 6500)
  try {
    const buf = pcm.buffer.slice(
      pcm.byteOffset,
      pcm.byteOffset + pcm.byteLength
    ) as ArrayBuffer
    const res = await authFetch('/api/transcribe?lang=en&fast=1&mode=captions', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/pcm' },
      body: buf,
      signal: ctl.signal,
    })
    if (!res.ok) throw new Error(`cv transcribe: ${res.status}`)
    const body = (await res.json()) as {
      text?: string
      speakerSim?: number | null
      voiceprintSamples?: number
    }
    markPcReachable(true)
    lastClearVoiceEngine = 'pc'
    return {
      text: (body.text ?? '').trim(),
      speakerSim: typeof body.speakerSim === 'number' ? body.speakerSim : null,
      voiceprintSamples: typeof body.voiceprintSamples === 'number' ? body.voiceprintSamples : 0,
    }
  } catch {
    if (!shouldUsePhoneAi()) {
      return { text: '', speakerSim: null, voiceprintSamples: 0 }
    }
    lastClearVoiceEngine = 'local'
    try {
      const text = await transcribeOfflineBounded(pcm, 6000)
      return { text, speakerSim: null, voiceprintSamples: 0 }
    } catch {
      return { text: '', speakerSim: null, voiceprintSamples: 0 }
    }
  } finally {
    clearTimeout(timer)
  }
}

export interface VoiceprintStatusInfo {
  ok: boolean
  modelLoaded: boolean
  samples: number
  hostedEnabled: boolean
  policyVersion: string | null
  consent: { agreedAt: number; policyVersion: string } | null
  enrolledAt: number | null
  voiceEnrollmentAllowed: boolean
  voiceEnrollmentReason: string | null
}

export async function fetchVoiceprintStatus(): Promise<VoiceprintStatusInfo> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 4500)
  try {
    const res = await authFetch('/api/voiceprint/status', { signal: ctl.signal })
    if (!res.ok) throw new Error(`voiceprint status: ${res.status}`)
    const body = (await res.json()) as {
      ok?: boolean
      modelLoaded?: boolean
      samples?: number
      hostedEnabled?: boolean
      policyVersion?: string
      consent?: { agreedAt?: number; policyVersion?: string } | null
      enrolledAt?: number | null
      voiceEnrollmentAllowed?: boolean
      voiceEnrollmentReason?: string
    }
    const consent =
      body.consent && typeof body.consent.agreedAt === 'number' && typeof body.consent.policyVersion === 'string'
        ? { agreedAt: body.consent.agreedAt, policyVersion: body.consent.policyVersion }
        : null
    return {
      ok: Boolean(body.ok),
      modelLoaded: Boolean(body.modelLoaded),
      samples: typeof body.samples === 'number' ? body.samples : 0,
      hostedEnabled: body.hostedEnabled !== false,
      policyVersion: typeof body.policyVersion === 'string' ? body.policyVersion : null,
      consent,
      enrolledAt: typeof body.enrolledAt === 'number' ? body.enrolledAt : null,
      voiceEnrollmentAllowed: body.voiceEnrollmentAllowed !== false,
      voiceEnrollmentReason: typeof body.voiceEnrollmentReason === 'string' ? body.voiceEnrollmentReason : null,
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function signBiometricConsent(policyVersion: string): Promise<{ ok: boolean; agreedAt: number }> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 6000)
  try {
    const res = await authFetch('/api/voiceprint/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agree: true, policyVersion }),
      signal: ctl.signal,
    })
    if (!res.ok) throw new Error(`consent: ${res.status}`)
    const body = (await res.json()) as { ok?: boolean; agreedAt?: number }
    return { ok: Boolean(body.ok), agreedAt: typeof body.agreedAt === 'number' ? body.agreedAt : Date.now() }
  } finally {
    clearTimeout(timer)
  }
}

export async function enrollVoiceprintAudio(
  pcm: Uint8Array,
  reset = false
): Promise<{ ok: boolean; samples: number; durationSec: number; transcript: string }> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 18000)
  try {
    const buf = pcm.buffer.slice(
      pcm.byteOffset,
      pcm.byteOffset + pcm.byteLength
    ) as ArrayBuffer
    const res = await authFetch(`/api/voiceprint/enroll?reset=${reset ? '1' : '0'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/pcm' },
      body: buf,
      signal: ctl.signal,
    })
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      samples?: number
      durationSec?: number
      transcript?: string
      error?: string
    }
    if (!res.ok) {
      throw new Error(body.error || `enroll failed (${res.status})`)
    }
    return {
      ok: Boolean(body.ok),
      samples: typeof body.samples === 'number' ? body.samples : 0,
      durationSec: typeof body.durationSec === 'number' ? body.durationSec : 0,
      transcript: String(body.transcript ?? '').trim(),
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function clearVoiceprintProfile(): Promise<{ ok: boolean; samples: number }> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 4500)
  try {
    const res = await authFetch('/api/voiceprint', { method: 'DELETE', signal: ctl.signal })
    if (!res.ok) throw new Error(`voiceprint clear: ${res.status}`)
    const body = (await res.json()) as { ok?: boolean; samples?: number }
    return { ok: Boolean(body.ok), samples: typeof body.samples === 'number' ? body.samples : 0 }
  } finally {
    clearTimeout(timer)
  }
}

// Server-Sent Events — single reconnecting connection per channel.

export type SseHandler = (ev: SseEvent) => void

export class SseClient {
  private es: EventSource | null = null
  private closed = false
  private openedKey = ''
  private unsubStore: (() => void) | null = null
  constructor(
    private channelSessionId: string, // '*' for global or a real session id
    private onEvent: SseHandler,
  ) {
    this.open()
    this.unsubStore = store.subscribe(() => {
      if (this.closed) return
      const c = store.getCompanionCreds()
      const nextKey = c ? `${c.url}|${c.token}` : ''
      if (nextKey !== this.openedKey) {
        this.es?.close()
        this.es = null
        this.open()
      }
    })
  }

  private open(): void {
    if (this.closed) return
    const creds = store.getCompanionCreds()
    if (!creds) {
      this.openedKey = ''
      return
    }
    this.openedKey = `${creds.url}|${creds.token}`
    try {
      const qs = new URLSearchParams({
        sessionId: this.channelSessionId,
        token: creds.token,
      })
      const es = new EventSource(`${creds.url}/api/events?${qs.toString()}`)
      this.es = es
      es.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data) as SseEvent
          this.onEvent(parsed)
        } catch (err) {
          console.warn('[sse] parse error', err)
        }
      }
      es.onerror = () => {
        if (this.closed) return
        console.warn('[sse] connection lost, will retry')
      }
    } catch (err) {
      console.warn('[sse] cannot open:', err)
    }
  }

  close(): void {
    this.closed = true
    this.unsubStore?.()
    this.unsubStore = null
    this.es?.close()
    this.es = null
  }
}

export async function bootstrapCompanion(): Promise<void> {
  const creds = store.getCompanionCreds()
  if (!creds) {
    store.setSessions([])
    return
  }
  try {
    const cfgRes = await companionFetch('/api/config')
    if (cfgRes.ok) {
      const cfg = (await cfgRes.json()) as BackendConfig
      store.setBackendConfig(cfg)
    }
    const sessions = await listSessions()
    store.setSessions(sessions)
  } catch (err) {
    console.warn('[bootstrapCompanion] failed:', err)
  }
}

export async function bootstrap(): Promise<void> {
  const { backendUrl, token, hostedMode, companionUrl, companionToken } = store.getState()
  if (!backendUrl || !token) return
  try {
    const cfg = await getConfig()
    if (!(companionUrl && companionToken)) {
      store.setBackendConfig(cfg)
    }
    if (companionUrl && companionToken) {
      await bootstrapCompanion()
    } else if (hostedMode) {
      store.setSessions([])
    } else {
      try {
        const sessions = await listSessions()
        store.setSessions(sessions)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (msg.includes('403')) {
          store.setHostedMode(true)
          store.setSessions([])
        } else {
          throw err
        }
      }
    }
    markPcReachable(true)
    store.setConnection('ok')
  } catch (err) {
    console.error('[bootstrap] failed:', err)
    markPcReachable(false)
    store.setConnection('error', (err as Error).message)
  }
}

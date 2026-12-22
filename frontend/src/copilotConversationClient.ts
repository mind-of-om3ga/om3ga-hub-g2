import { isMdAutoSaveEnabled, saveCopilotLogAsMd, type SavedMdFile } from './mdFilesClient'
import { setClearVoiceAudioTap } from './audio'
import { isClearVoiceActive, stopClearVoice } from './clearVoiceClient'
import { getHubPrefs } from './hubConfig'
import {
  getCopilotLang,
  setCopilotLang,
  type CopilotLang,
} from './hubExtrasClient'
import {
  isTtsEchoGateActive,
  getVoiceWakeOverlayState,
  tryInterceptForegroundOmegaCommand,
} from './voiceWakeClient'
import { speakCopilotText, stopCopilotSpeech } from './copilotTts'
import {
  shouldUsePhoneAi,
  getConnMode,
  markPcReachable,
  transcribeOffline,
  translateSpanishOffline,
} from './offlineEngine'
import { store } from './store'

export interface ConversationEntry {
  id: number
  speaker: 'me' | 'them'
  english: string
  target: string
  pronunciation: string
  lang: CopilotLang
  ts: number
}

export interface CopilotConversationState {
  active: boolean
  lang: CopilotLang
  busy: boolean
  listening: boolean
  lastError: string
  entries: ConversationEntry[]
  latestOutgoing: ConversationEntry | null
}

// Fallback chunked-mode constants (used only if Soniox WS is unavailable or phone-only mode is active)
const SAMPLE_RATE = 16000
const RING_SECONDS = 18
const RING_LEN = SAMPLE_RATE * RING_SECONDS
const PRE_ROLL_SAMPLES = Math.round(SAMPLE_RATE * 0.25)
const OVERLAP_SAMPLES = Math.round(SAMPLE_RATE * 0.20)
const MIN_UTTERANCE_SAMPLES = Math.round(SAMPLE_RATE * 0.35)
const SOFT_SPLIT_SAMPLES = Math.round(SAMPLE_RATE * 5.5)
const MAX_UTTERANCE_SAMPLES = Math.round(SAMPLE_RATE * 8.5)
const SILENCE_HOLD_MS = 900
const SOFT_SILENCE_HOLD_MS = 450

const STOP_CONV_RE =
  /^(?:hey\s+)?(?:om3ga|omega)[,\s]+(?:stop|exit|end|quit|close)(?:\s+(?:the\s+)?(?:language\s+)?(?:co-?\s*pilot(?:\s+conversation(?:\s+mode)?)?|conversation(?:\s+mode)?|translator))?$|^stop\s+(?:the\s+)?(?:language\s+)?(?:co-?\s*pilot(?:\s+conversation(?:\s+mode)?)?|conversation(?:\s+mode)?)$/i
const BARE_WAKE_RE = /^(?:hey|hi|hello|ok|okay|yo|ay)?\s*(?:om3ga|omega|o['’]?\s*mega|oh?\s*mega|a\s*mega|amiga|mega)[.!?,\s]*$/i

// Live Soniox WebSocket state
let sonioxWs: WebSocket | null = null
let sonioxReady = false
let sonioxFailedForSession = false
let sessionEpoch = 0
let nextEntryId = 1
const streamEntryIds = new Map<number, number>()
let emitThrottleTimer: ReturnType<typeof setTimeout> | null = null
let lastEmitAt = 0

// Fallback chunked state
const ringBuf = new Int16Array(RING_LEN)
let totalWritten = 0
let inSpeech = false
let speechStartSample = 0
let lastVoiceMs = 0
let noiseFloor = 0.02
let fallbackInFlight = false
const fallbackQueue: Uint8Array[] = []

let state: CopilotConversationState = {
  active: false,
  lang: getCopilotLang(),
  busy: false,
  listening: false,
  lastError: '',
  entries: [],
  latestOutgoing: null,
}

const subs = new Set<() => void>()

function emitNow(): void {
  if (emitThrottleTimer) {
    clearTimeout(emitThrottleTimer)
    emitThrottleTimer = null
  }
  lastEmitAt = Date.now()
  subs.forEach((fn) => fn())
}

function emitThrottled(): void {
  const elapsed = Date.now() - lastEmitAt
  if (elapsed >= 280) {
    emitNow()
    return
  }
  if (!emitThrottleTimer) {
    emitThrottleTimer = setTimeout(() => {
      emitThrottleTimer = null
      emitNow()
    }, 280 - elapsed)
  }
}

export function subscribeCopilotConversation(fn: () => void): () => void {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

export function isCopilotConversationActive(): boolean {
  return state.active
}

export function getCopilotConversationState(): CopilotConversationState {
  return {
    ...state,
    entries: [...state.entries],
  }
}

export function clearCopilotConversationHistory(): void {
  streamEntryIds.clear()
  state = { ...state, entries: [], latestOutgoing: null, lastError: '' }
  emitNow()
}

function closeSonioxSocket(): void {
  sonioxReady = false
  if (sonioxWs) {
    const ws = sonioxWs
    sonioxWs = null
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'stop' }))
      }
      ws.close()
    } catch {}
  }
}

function resetFallbackBuffers(): void {
  ringBuf.fill(0)
  totalWritten = 0
  inSpeech = false
  speechStartSample = 0
  lastVoiceMs = 0
  noiseFloor = 0.02
  fallbackQueue.length = 0
  fallbackInFlight = false
}

function upsertStreamingTurn(msg: {
  id: number
  speaker: 'me' | 'them'
  lang: CopilotLang
  english: string
  target: string
  final: boolean
}): void {
  if (!state.active) return

  if (msg.final && msg.speaker === 'me') {
    const check = msg.english.replace(/[.!?,]+$/g, '').trim()
    if (STOP_CONV_RE.test(check)) {
      void stopCopilotConversation()
      return
    }
    if (BARE_WAKE_RE.test(check)) {
      return
    }
    if (/\b(?:om3ga|omega)\b/i.test(check)) {
      void tryInterceptForegroundOmegaCommand(msg.english)
      return
    }
  }

  let localId = streamEntryIds.get(msg.id)
  const isNew = localId === undefined
  if (localId === undefined) {
    localId = nextEntryId++
    streamEntryIds.set(msg.id, localId)
  }

  const updated: ConversationEntry = {
    id: localId,
    speaker: msg.speaker,
    english: msg.english,
    target: msg.target,
    pronunciation: '',
    lang: msg.lang,
    ts: Date.now(),
  }

  const idx = state.entries.findIndex((e) => e.id === localId)
  const nextEntries =
    idx >= 0
      ? [...state.entries.slice(0, idx), updated, ...state.entries.slice(idx + 1)]
      : [...state.entries, updated].slice(-40)

  state = {
    ...state,
    entries: nextEntries,
    latestOutgoing: updated.speaker === 'me' ? updated : state.latestOutgoing,
    busy: !msg.final,
    lastError: '',
  }

  if (msg.final || isNew) {
    emitNow()
  } else {
    emitThrottled()
  }

  if (msg.final) {
    streamEntryIds.delete(msg.id)
    if (updated.speaker === 'me' && updated.target && getHubPrefs().copilotSpeakAloud) {
      void speakCopilotText(updated.target, updated.lang)
    }
  }
}

function buildSonioxWsUrl(baseUrl: string, lang: CopilotLang, token: string): string {
  const wsBase = baseUrl
    .replace(/\/+$/, '')
    .replace(/^https:/i, 'wss:')
    .replace(/^http:/i, 'ws:')
  const qs = new URLSearchParams({ lang })
  if (token) qs.set('token', token)
  return `${wsBase}/api/copilot/converse-ws?${qs.toString()}`
}

function openSonioxSocket(lang: CopilotLang, epoch: number): void {
  closeSonioxSocket()
  if (!state.active || epoch !== sessionEpoch) return

  const { backendUrl, token } = store.getState()
  const baseUrl = (backendUrl || '').replace(/\/+$/, '')
  if (getConnMode() === 'phone' || !baseUrl || sonioxFailedForSession) return

  const url = buildSonioxWsUrl(baseUrl, lang, token || '')
  let ws: WebSocket
  try {
    ws = new WebSocket(url)
  } catch {
    sonioxFailedForSession = true
    return
  }
  ws.binaryType = 'arraybuffer'
  sonioxWs = ws

  ws.onmessage = (ev) => {
    if (epoch !== sessionEpoch || !state.active || typeof ev.data !== 'string') return
    try {
      const msg = JSON.parse(ev.data) as {
        type?: string
        id?: number
        speaker?: 'me' | 'them'
        lang?: CopilotLang
        english?: string
        target?: string
        final?: boolean
        message?: string
      }
      if (msg.type === 'ready') {
        sonioxReady = true
        markPcReachable(true)
        state = { ...state, lastError: '' }
        emitNow()
      } else if (msg.type === 'turn' && typeof msg.id === 'number') {
        upsertStreamingTurn({
          id: msg.id,
          speaker: msg.speaker === 'them' ? 'them' : 'me',
          lang: msg.lang ?? lang,
          english: (msg.english || '').trim(),
          target: (msg.target || '').trim(),
          final: Boolean(msg.final),
        })
      } else if (msg.type === 'error' && msg.message) {
        console.warn('[copilot-conv] soniox error:', msg.message)
      }
    } catch {}
  }

  ws.onclose = (ev) => {
    if (sonioxWs === ws) {
      sonioxWs = null
      sonioxReady = false
    }
    if (epoch !== sessionEpoch || !state.active) return
    // 4401 = SONIOX_API_KEY not configured on backend -> seamlessly use Gemini fallback
    if (ev.code === 4401 || ev.code === 4402) {
      sonioxFailedForSession = true
      return
    }
    // Brief network hiccup -> reconnect once after 1.5s
    setTimeout(() => {
      if (epoch === sessionEpoch && state.active && !sonioxFailedForSession) {
        openSonioxSocket(state.lang, epoch)
      }
    }, 1500)
  }

  ws.onerror = () => {
    if (!sonioxReady) {
      // Initial handshake failed (e.g., proxy blocks WS) -> fall back to HTTP Gemini seamlessly
      sonioxFailedForSession = true
      closeSonioxSocket()
    }
  }
}

export function setCopilotConversationLang(lang: CopilotLang): void {
  const changed = state.lang !== lang
  setCopilotLang(lang)
  if (changed) {
    streamEntryIds.clear()
    resetFallbackBuffers()
  }
  state = {
    ...state,
    lang,
    ...(changed ? { latestOutgoing: null, lastError: '', busy: false } : {}),
  }
  emitNow()
  if (state.active) {
    if (changed) sessionEpoch++
    sonioxFailedForSession = false
    openSonioxSocket(lang, sessionEpoch)
  }
}

// ---------- Fallback HTTP Gemini / Offline path (only active if Soniox WS is unavailable) ----------

function extractFallbackSlice(startAbs: number, endAbs: number): Uint8Array | null {
  const earliest = Math.max(0, totalWritten - RING_LEN)
  const s = Math.max(earliest, startAbs)
  const count = endAbs - s
  if (count < MIN_UTTERANCE_SAMPLES) return null
  const out = new Int16Array(count)
  for (let i = 0; i < count; i++) out[i] = ringBuf[(s + i) % RING_LEN]!
  return new Uint8Array(out.buffer)
}

function appendFallbackTurn(entry: Omit<ConversationEntry, 'id' | 'ts'>): void {
  const full: ConversationEntry = { ...entry, id: nextEntryId++, ts: Date.now() }
  state = {
    ...state,
    entries: [...state.entries, full].slice(-40),
    latestOutgoing: full.speaker === 'me' ? full : state.latestOutgoing,
    lastError: '',
  }
  emitNow()
  if (full.speaker === 'me' && full.target && getHubPrefs().copilotSpeakAloud) {
    const speakStr = full.target
    void speakCopilotText(speakStr, full.lang)
  }
}

async function drainFallbackQueue(epoch: number): Promise<void> {
  if (fallbackInFlight) return
  const pcm = fallbackQueue.shift()
  if (!pcm || !state.active || epoch !== sessionEpoch) return

  fallbackInFlight = true
  state = { ...state, busy: true }
  emitNow()

  try {
    const lang = state.lang
    const { backendUrl, token } = store.getState()
    const baseUrl = (backendUrl || '').replace(/\/+$/, '')
    // For non-Spanish languages (RU/ZH/LKT) Phone AI isn't available anyway, so always try Bizon unless explicitly in Phone-Only mode
    const usePhoneOnly = !baseUrl || getConnMode() === 'phone' || (lang === 'es' && shouldUsePhoneAi())

    let serverResponded = false
    let timedOut = false
    if (!usePhoneOnly) {
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), 25_000)
      try {
        const headers: Record<string, string> = { 'Content-Type': 'audio/pcm' }
        if (token) headers['Authorization'] = `Bearer ${token}`
        const buf = pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer
        const res = await fetch(
          `${baseUrl}/api/copilot/converse-audio?lang=${encodeURIComponent(lang)}`,
          { method: 'POST', headers, body: buf, signal: ctl.signal }
        )
        serverResponded = true
        markPcReachable(true)
        if (res.ok) {
          const data = (await res.json()) as {
            empty?: boolean
            speaker?: 'me' | 'them'
            heard?: string
            english?: string
            target?: string
            pronunciation?: string
          }
          if (epoch === sessionEpoch && state.active && !data.empty) {
            const english = (data.english || '').trim()
            const target = (data.target || '').trim()
            const heard = (data.heard || '').trim()
            const pronunciation = (data.pronunciation || '').trim()
            if (data.speaker === 'me') {
              const rawMe = (english || heard).trim()
              const cleanMe = rawMe.replace(/[.!?,]+$/g, '').trim()
              if (STOP_CONV_RE.test(cleanMe)) {
                void stopCopilotConversation()
                return
              }
              if (BARE_WAKE_RE.test(cleanMe)) {
                return
              }
              if (/\b(?:om3ga|omega)\b/i.test(rawMe)) {
                const handled = await tryInterceptForegroundOmegaCommand(rawMe)
                if (handled) return
              }
              if (english && target) {
                appendFallbackTurn({ speaker: 'me', english, target, pronunciation, lang })
              }
            } else if (data.speaker === 'them' && english) {
              appendFallbackTurn({ speaker: 'them', english, target: heard, pronunciation: '', lang })
            }
          }
        }
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError'
        if (isAbort) {
          timedOut = true
          if (epoch === sessionEpoch && state.active) {
            state = { ...state, lastError: 'Translation timed out — listening for next sentence.' }
            emitNow()
          }
        } else if (getConnMode() === 'pc' || lang !== 'es') {
          if (epoch === sessionEpoch && state.active) {
            state = { ...state, lastError: 'Server unreachable — retrying on next sentence.' }
            emitNow()
          }
        } else {
          markPcReachable(false)
        }
      } finally {
        clearTimeout(timer)
      }
    }

    // Only fall back to local Phone AI for Spanish (or explicit Phone-Only mode) and never on a transient timeout
    if (!serverResponded && !timedOut && epoch === sessionEpoch && state.active && getConnMode() !== 'pc' && (lang === 'es' || getConnMode() === 'phone')) {
      const text = (await transcribeOffline(pcm, 'en')).trim()
      if (text.length >= 2) {
        if (STOP_CONV_RE.test(text.replace(/[.!?,]+$/g, '').trim())) {
          void stopCopilotConversation()
          return
        }
        const off = await translateSpanishOffline('say', text, lang)
        if (off && off.spanishPhrase) {
          appendFallbackTurn({
            speaker: 'me',
            english: off.english || text,
            target: off.spanishPhrase,
            pronunciation: off.pronunciation || '',
            lang,
          })
        }
      }
    }
  } finally {
    fallbackInFlight = false
    if (epoch === sessionEpoch && state.active && fallbackQueue.length > 0) {
      void drainFallbackQueue(epoch)
    } else if (epoch === sessionEpoch) {
      state = { ...state, busy: false }
      emitNow()
    }
  }
}

function onFallbackPcm(pcm: Uint8Array): void {
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 2))
  if (samples.length === 0) return
  let sumSq = 0
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]!
    ringBuf[totalWritten % RING_LEN] = s
    totalWritten++
    const f = s / 32768
    sumSq += f * f
  }
  const rms = Math.sqrt(sumSq / samples.length)
  const now = Date.now()
  const thresh = Math.max(0.035, noiseFloor * 1.85)

  if (rms >= thresh) {
    if (rms < thresh * 1.35) {
      noiseFloor = Math.min(0.12, noiseFloor * 0.992 + rms * 0.008)
    }
    lastVoiceMs = now
    if (!inSpeech) {
      inSpeech = true
      speechStartSample = Math.max(0, totalWritten - samples.length - PRE_ROLL_SAMPLES)
    } else if (totalWritten - speechStartSample >= MAX_UTTERANCE_SAMPLES) {
      const slice = extractFallbackSlice(speechStartSample, totalWritten)
      inSpeech = false
      speechStartSample = Math.max(0, totalWritten - OVERLAP_SAMPLES)
      if (slice) {
        if (fallbackQueue.length >= 6) fallbackQueue.shift()
        fallbackQueue.push(slice)
        void drainFallbackQueue(sessionEpoch)
      }
    }
  } else if (!inSpeech) {
    noiseFloor = Math.min(0.12, noiseFloor * 0.90 + rms * 0.10)
  } else {
    const holdMs = totalWritten - speechStartSample >= SOFT_SPLIT_SAMPLES ? SOFT_SILENCE_HOLD_MS : SILENCE_HOLD_MS
    if (now - lastVoiceMs >= holdMs) {
      inSpeech = false
      const slice = extractFallbackSlice(speechStartSample, totalWritten)
      if (slice) {
        if (fallbackQueue.length >= 6) fallbackQueue.shift()
        fallbackQueue.push(slice)
        void drainFallbackQueue(sessionEpoch)
      }
    }
  }
}

// ---------- Primary G2 Mic Audio Tap ----------

function onConversationPcm(pcm: Uint8Array): void {
  if (!state.active) return
  // Pause sending mic audio while Piper is speaking OR while Hey Omega wake is listening
  if (isTtsEchoGateActive() || getVoiceWakeOverlayState() !== 'off') return

  if (!sonioxFailedForSession && sonioxWs && sonioxWs.readyState === WebSocket.OPEN) {
    sonioxWs.send(pcm)
    return
  }

  // While Soniox is connecting for the first ~200ms, let it finish connecting rather than double-processing
  if (!sonioxFailedForSession && sonioxWs && sonioxWs.readyState === WebSocket.CONNECTING) {
    return
  }

  onFallbackPcm(pcm)
}

export async function startCopilotConversation(lang?: CopilotLang): Promise<boolean> {
  const targetLang = lang ?? getCopilotLang()
  setCopilotLang(targetLang)

  if (isClearVoiceActive()) {
    await stopClearVoice()
  }

  sessionEpoch++
  sonioxFailedForSession = false
  streamEntryIds.clear()
  resetFallbackBuffers()
  closeSonioxSocket()

  state = {
    ...state,
    active: true,
    lang: targetLang,
    busy: false,
    listening: false,
    lastError: '',
  }
  emitNow()

  openSonioxSocket(targetLang, sessionEpoch)

  const ok = await setClearVoiceAudioTap(onConversationPcm, 'glasses', true)
  state = {
    ...state,
    listening: ok,
    lastError: ok ? '' : 'Waiting for G2 glasses mic connection…',
  }
  emitNow()
  return ok
}

export function saveCopilotConversationToMdNow(): SavedMdFile | null {
  if (state.entries.length === 0) return null
  return saveCopilotLogAsMd({
    lang: state.lang,
    entries: state.entries.map((e) => ({
      speaker: e.speaker,
      english: e.english,
      target: e.target,
    })),
  })
}

export async function stopCopilotConversation(): Promise<void> {
  if (!state.active) return
  if (isMdAutoSaveEnabled('copilot') && state.entries.length > 0) {
    saveCopilotConversationToMdNow()
  }
  sessionEpoch++
  stopCopilotSpeech()
  closeSonioxSocket()
  resetFallbackBuffers()
  streamEntryIds.clear()
  state = {
    ...state,
    active: false,
    busy: false,
    listening: false,
  }
  emitNow()
  await setClearVoiceAudioTap(null)
}

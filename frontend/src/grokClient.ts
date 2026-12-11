import { isMdAutoSaveEnabled, appendAiChatTurnAsMd } from './mdFilesClient'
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
  slotId?: string
  providerLabel?: string
}

const LS_KEY = 'om3ga_grok_sessions_v1'
const LS_AI_CFG_KEY = 'om3ga_ai_provider_v1'
const LS_AI_SLOTS_KEY = 'om3ga_ai_slots_v2'

export type AiProviderId = 'grok' | 'gemini' | 'openai' | 'custom'
export type AiSlotProviderId = 'none' | AiProviderId

export interface AiProviderConfig {
  provider: AiProviderId
  apiKey: string
  model: string
  baseUrl: string
  webSearch: boolean
}

export interface AiChatSlot {
  id: string
  provider: AiSlotProviderId
  label: string
  apiKey: string
  model: string
  baseUrl: string
  webSearch: boolean
}

export const AI_PROVIDER_DEFAULTS: Record<
  AiProviderId,
  { label: string; shortName: string; model: string; baseUrl: string }
> = {
  grok: {
    label: 'Grok (xAI)',
    shortName: 'Grok',
    model: 'grok-4.7',
    baseUrl: 'https://api.x.ai/v1',
  },
  gemini: {
    label: 'Google Gemini',
    shortName: 'Gemini',
    model: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
  },
  openai: {
    label: 'ChatGPT (OpenAI)',
    shortName: 'ChatGPT',
    model: 'gpt-4.1-mini',
    baseUrl: 'https://api.openai.com/v1',
  },
  custom: {
    label: 'Custom / Local (OpenAI-Compatible)',
    shortName: 'Custom AI',
    model: 'llama3.2',
    baseUrl: 'http://127.0.0.1:11434/v1',
  },
}

function emptySlot(id: string): AiChatSlot {
  return {
    id,
    provider: 'none',
    label: '',
    apiKey: '',
    model: '',
    baseUrl: '',
    webSearch: true,
  }
}

export function getAiSlotDisplayName(slot: AiChatSlot): string {
  if (slot.provider === 'none') return 'Not Connected'
  const customLbl = slot.label.trim()
  if (slot.provider === 'custom' && customLbl) return customLbl
  return AI_PROVIDER_DEFAULTS[slot.provider].shortName
}

export function isAiSlotWired(slot: AiChatSlot): boolean {
  if (slot.provider === 'none') return false
  if (slot.provider === 'custom') {
    return Boolean(slot.baseUrl.trim())
  }
  if (slot.provider === 'grok') {
    // Grok may also use a server-configured key in Slot 1
    if (slot.apiKey.trim()) return true
    return slot.id === 'slot1'
  }
  return Boolean(slot.apiKey.trim())
}

function normalizeSlot(raw: Partial<AiChatSlot> | undefined, id: string): AiChatSlot {
  const p = raw?.provider
  const provider: AiSlotProviderId =
    p === 'grok' || p === 'gemini' || p === 'openai' || p === 'custom'
      ? p
      : 'none'
  if (provider === 'none') return emptySlot(id)
  const def = AI_PROVIDER_DEFAULTS[provider]
  return {
    id,
    provider,
    label: typeof raw?.label === 'string' ? raw.label : '',
    apiKey: typeof raw?.apiKey === 'string' ? raw.apiKey : '',
    model:
      typeof raw?.model === 'string' && raw.model.trim()
        ? raw.model.trim()
        : def.model,
    baseUrl:
      typeof raw?.baseUrl === 'string' && raw.baseUrl.trim()
        ? raw.baseUrl.trim()
        : def.baseUrl,
    webSearch: raw?.webSearch !== false,
  }
}

function loadLegacySingleConfig(): AiProviderConfig {
  const def: AiProviderConfig = {
    provider: 'grok',
    apiKey: '',
    model: AI_PROVIDER_DEFAULTS.grok.model,
    baseUrl: AI_PROVIDER_DEFAULTS.grok.baseUrl,
    webSearch: true,
  }
  try {
    const raw = readPersistedSync(LS_AI_CFG_KEY)
    if (!raw) return def
    const p = JSON.parse(raw) as Partial<AiProviderConfig>
    const prov: AiProviderId =
      p.provider === 'gemini' || p.provider === 'openai' || p.provider === 'custom'
        ? p.provider
        : 'grok'
    return {
      provider: prov,
      apiKey: typeof p.apiKey === 'string' ? p.apiKey : '',
      model:
        typeof p.model === 'string' && p.model.trim()
          ? p.model.trim()
          : AI_PROVIDER_DEFAULTS[prov].model,
      baseUrl:
        typeof p.baseUrl === 'string' && p.baseUrl.trim()
          ? p.baseUrl.trim()
          : AI_PROVIDER_DEFAULTS[prov].baseUrl,
      webSearch: p.webSearch !== false,
    }
  } catch {
    return def
  }
}

function loadAiChatSlots(): AiChatSlot[] {
  try {
    const raw = readPersistedSync(LS_AI_SLOTS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length >= 1) {
        return [
          normalizeSlot(parsed[0] as Partial<AiChatSlot>, 'slot1'),
          normalizeSlot(parsed[1] as Partial<AiChatSlot>, 'slot2'),
          normalizeSlot(parsed[2] as Partial<AiChatSlot>, 'slot3'),
        ]
      }
    }
  } catch {}
  const legacy = loadLegacySingleConfig()
  const slot1: AiChatSlot = {
    id: 'slot1',
    provider: legacy.provider,
    label: '',
    apiKey: legacy.apiKey,
    model: legacy.model,
    baseUrl: legacy.baseUrl,
    webSearch: legacy.webSearch,
  }
  return [slot1, emptySlot('slot2'), emptySlot('slot3')]
}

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
let aiSlots: AiChatSlot[] = loadAiChatSlots()
let activeSlotId: string | null = null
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

function persistSlots(): void {
  try {
    writePersisted(LS_AI_SLOTS_KEY, JSON.stringify(aiSlots))
    const primary = getWiredAiSlots()[0] ?? aiSlots[0]
    if (primary && primary.provider !== 'none') {
      writePersisted(
        LS_AI_CFG_KEY,
        JSON.stringify({
          provider: primary.provider,
          apiKey: primary.apiKey,
          model: primary.model,
          baseUrl: primary.baseUrl,
          webSearch: primary.webSearch,
        })
      )
    }
  } catch {}
}

registerPersistedKey(LS_AI_SLOTS_KEY, () => {
  aiSlots = loadAiChatSlots()
  emit()
})

registerPersistedKey(LS_AI_CFG_KEY, () => {
  if (!readPersistedSync(LS_AI_SLOTS_KEY)) {
    aiSlots = loadAiChatSlots()
    emit()
  }
})

export function subscribeGrok(fn: () => void): () => void {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

export function getAiChatSlots(): AiChatSlot[] {
  return aiSlots
}

export function getWiredAiSlots(): AiChatSlot[] {
  return aiSlots.filter(isAiSlotWired)
}

export function getActiveAiSlotId(): string | null {
  return activeSlotId
}

export function setActiveAiSlotId(slotId: string | null): void {
  activeSlotId = slotId
  emit()
}

export function getEffectiveAiSlot(): AiChatSlot {
  const wired = getWiredAiSlots()
  if (activeSlotId) {
    const found = wired.find((s) => s.id === activeSlotId)
    if (found) return found
  }
  if (wired.length > 0) return wired[0]!
  return aiSlots[0] ?? {
    id: 'slot1',
    provider: 'grok',
    label: '',
    apiKey: '',
    model: AI_PROVIDER_DEFAULTS.grok.model,
    baseUrl: AI_PROVIDER_DEFAULTS.grok.baseUrl,
    webSearch: true,
  }
}

export function getActiveAiDisplayName(): string {
  const wired = getWiredAiSlots()
  if (wired.length === 0) return 'AI Chat'
  return getAiSlotDisplayName(getEffectiveAiSlot())
}

export function updateAiChatSlot(
  slotId: string,
  patch: Partial<Omit<AiChatSlot, 'id'>>
): AiChatSlot[] {
  aiSlots = aiSlots.map((slot) => {
    if (slot.id !== slotId) return slot
    const nextProv = patch.provider ?? slot.provider
    if (nextProv === 'none') {
      return emptySlot(slot.id)
    }
    const switching = Boolean(patch.provider && patch.provider !== slot.provider)
    const def = AI_PROVIDER_DEFAULTS[nextProv]
    return {
      ...slot,
      ...patch,
      provider: nextProv,
      label:
        patch.label !== undefined
          ? patch.label
          : switching
            ? ''
            : slot.label,
      model:
        patch.model !== undefined
          ? patch.model
          : switching
            ? def.model
            : slot.model || def.model,
      baseUrl:
        patch.baseUrl !== undefined
          ? patch.baseUrl
          : switching
            ? def.baseUrl
            : slot.baseUrl || def.baseUrl,
      webSearch:
        patch.webSearch !== undefined ? patch.webSearch : slot.webSearch,
    }
  })
  if (activeSlotId && !getWiredAiSlots().some((s) => s.id === activeSlotId)) {
    activeSlotId = null
  }
  persistSlots()
  emit()
  return aiSlots
}

export function selectAiSlotByVoiceAlias(rawAlias: string): AiChatSlot | null {
  const wired = getWiredAiSlots()
  if (wired.length === 0) {
    activeSlotId = null
    return null
  }
  const low = rawAlias.toLowerCase().trim()
  const isGeneric = /^(?:ai|ai\s*chat|ai\s*assistant|ai\s*agent|assistant|agent|chat|chatbot|chat\s*bot)$/.test(
    low
  )
  if (isGeneric) {
    if (wired.length === 1) {
      activeSlotId = wired[0]!.id
      emit()
      return wired[0]!
    }
    activeSlotId = null
    emit()
    return null
  }

  let picked: AiChatSlot | undefined
  if (/grok|grock|groq|brock|grog|x\s*ai/.test(low)) {
    picked = wired.find((s) => s.provider === 'grok')
  } else if (/gemini|google/.test(low)) {
    picked = wired.find((s) => s.provider === 'gemini')
  } else if (/chat\s*gpt|gpt|open\s*ai/.test(low)) {
    picked = wired.find((s) => s.provider === 'openai')
  } else {
    picked = wired.find((s) => {
      const name = getAiSlotDisplayName(s).toLowerCase()
      return (
        name === low ||
        (name.length >= 3 && low.includes(name)) ||
        (low.length >= 3 && name.includes(low))
      )
    })
  }

  if (!picked && wired.length === 1) {
    // Only one AI wired — route any AI alias directly to the wired provider
    picked = wired[0]
  }
  if (!picked) {
    picked = wired[0]
  }
  if (picked) {
    activeSlotId = picked.id
    emit()
    return picked
  }
  return null
}

// Backwards-compatible accessors for callers reading primary config
export function getAiProviderConfig(): AiProviderConfig {
  const eff = getEffectiveAiSlot()
  const prov: AiProviderId = eff.provider === 'none' ? 'grok' : eff.provider
  return {
    provider: prov,
    apiKey: eff.apiKey,
    model: eff.model || AI_PROVIDER_DEFAULTS[prov].model,
    baseUrl: eff.baseUrl || AI_PROVIDER_DEFAULTS[prov].baseUrl,
    webSearch: eff.webSearch,
  }
}

export function updateAiProviderConfig(
  patch: Partial<AiProviderConfig>
): AiProviderConfig {
  updateAiChatSlot('slot1', patch)
  return getAiProviderConfig()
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

export async function refreshGrokSessions(): Promise<{
  ok: boolean
  count: number
  offline?: boolean
  error?: string
}> {
  if (shouldUsePhoneAi()) {
    emit()
    return { ok: false, count: cachedSessions.length, offline: true }
  }
  const { baseUrl, token } = creds()
  if (!baseUrl) {
    emit()
    return {
      ok: false,
      count: cachedSessions.length,
      error: 'No server connected',
    }
  }
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 4500)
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
      return { ok: true, count: cachedSessions.length }
    }
    emit()
    return {
      ok: false,
      count: cachedSessions.length,
      error: `Server HTTP ${res.status}`,
    }
  } catch (err) {
    emit()
    return {
      ok: false,
      count: cachedSessions.length,
      error: (err as Error)?.message || 'Refresh failed',
    }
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

  const slot = getEffectiveAiSlot()
  const provider: AiProviderId = slot.provider === 'none' ? 'grok' : slot.provider
  const providerLabel = getAiSlotDisplayName(slot)

  const { baseUrl, token } = creds()
  if (shouldUsePhoneAi() || !baseUrl) {
    transientErrorPages = [
      [
        `${providerLabel} needs a connected server.`,
        'Check Server Setup or switch MODE to AUTO.',
      ],
    ]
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
        provider,
        apiKey: slot.apiKey.trim() || undefined,
        model: slot.model.trim() || undefined,
        baseUrl: slot.baseUrl.trim() || undefined,
        webSearch: slot.webSearch,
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
      const updated: GrokSessionSummary = {
        ...data.session,
        slotId: slot.id,
        providerLabel,
      }
      cachedSessions = [
        updated,
        ...cachedSessions.filter((s) => s.id !== updated.id),
      ]
      saveCached(cachedSessions)
      if (isMdAutoSaveEnabled('ai')) {
        appendAiChatTurnAsMd({
          sessionId: updated.id,
          title: updated.title,
          providerLabel: updated.providerLabel || providerLabel,
          model: updated.model,
          prompt: clean,
          reply: updated.lastReply || '',
        })
      }
      activeSessionId = updated.id
      transientErrorPages = null
      grokCursor = 0
    } else {
      transientErrorPages = data.pages ?? [
        ['AI error: ' + String(data.error ?? 'request failed').slice(0, 30)],
      ]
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

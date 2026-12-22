import { isMdAutoSaveEnabled, saveNoteAsMd } from './mdFilesClient'
import { readPersistedSync, writePersisted, registerPersistedKey } from './persistStorage'
import { store } from './store'
import { getHubPrefs } from './hubConfig'
import { speakCopilotText } from './copilotTts'
import {
  getConnMode,
  isPcOnline,
  shouldUsePhoneAi,
  markPcReachable,
  translateSpanishOffline,
} from './offlineEngine'

export interface NoteItem {
  id: string
  subject: string
  body: string
  ts: number
}

export type CopilotLang = 'es' | 'ru' | 'zh'

export interface CopilotLangMeta {
  id: CopilotLang
  short: 'ES' | 'RU' | 'ZH' | 'LKT'
  name: string
  upper: string
}

export const COPILOT_LANGS: CopilotLangMeta[] = [
  { id: 'es', short: 'ES', name: 'Spanish', upper: 'SPANISH' },
  { id: 'ru', short: 'RU', name: 'Russian', upper: 'RUSSIAN' },
  { id: 'zh', short: 'ZH', name: 'Mandarin', upper: 'MANDARIN' },
]

const COPILOT_LANG_KEY = 'om3ga_copilot_lang_v1'
const COPILOT_ENABLED_KEY = 'om3ga_copilot_enabled_v1'
// Declared before any registerPersistedKey() call: their callbacks can run during
// module evaluation, and touching a binding declared further down crashes the boot
// with a TDZ ReferenceError once a value for the key exists in storage.
const listeners = new Set<() => void>()
let enabledCopilotLangs: CopilotLang[] = ['es']
registerPersistedKey(COPILOT_ENABLED_KEY, () => {
  enabledCopilotLangs = loadEnabledCopilotLangs()
  activeCopilotLang = loadCopilotLang(enabledCopilotLangs)
  notify()
})

function loadEnabledCopilotLangs(): CopilotLang[] {
  try {
    const raw = readPersistedSync(COPILOT_ENABLED_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return COPILOT_LANGS.map((l) => l.id).filter((id) => parsed.includes(id))
      }
    }
  } catch {}
  return ['es']
}

function loadCopilotLang(enabled: CopilotLang[] = enabledCopilotLangs): CopilotLang {
  try {
    const v = readPersistedSync(COPILOT_LANG_KEY)
    if ((v === 'ru' || v === 'zh' || v === 'es') && (enabled.length === 0 || enabled.includes(v))) {
      return v
    }
  } catch {}
  return enabled[0] ?? 'es'
}

enabledCopilotLangs = loadEnabledCopilotLangs()
let activeCopilotLang: CopilotLang = loadCopilotLang(enabledCopilotLangs)

export function getEnabledCopilotLangs(): CopilotLang[] {
  return [...enabledCopilotLangs]
}

export function setEnabledCopilotLangs(langs: CopilotLang[]): CopilotLang[] {
  const next = COPILOT_LANGS.map((l) => l.id).filter((id) => langs.includes(id))
  enabledCopilotLangs = next
  try { writePersisted(COPILOT_ENABLED_KEY, JSON.stringify(next)) } catch {}
  if (next.length > 0 && !next.includes(activeCopilotLang)) {
    activeCopilotLang = next[0]!
    latestSpanish = null
    try { writePersisted(COPILOT_LANG_KEY, activeCopilotLang) } catch {}
  }
  notify()
  return [...enabledCopilotLangs]
}

export function toggleCopilotLang(id: CopilotLang): CopilotLang[] {
  const cur = new Set(enabledCopilotLangs)
  if (cur.has(id)) cur.delete(id)
  else cur.add(id)
  return setEnabledCopilotLangs(Array.from(cur))
}

export function subscribeCopilotLangs(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function getCopilotLang(): CopilotLang {
  if (enabledCopilotLangs.length > 0 && !enabledCopilotLangs.includes(activeCopilotLang)) {
    return enabledCopilotLangs[0]!
  }
  return activeCopilotLang
}

export function getCopilotLangMeta(lang: CopilotLang = getCopilotLang()): CopilotLangMeta {
  return COPILOT_LANGS.find((l) => l.id === lang) ?? COPILOT_LANGS[0]!
}

export function setCopilotLang(lang: CopilotLang): CopilotLang {
  activeCopilotLang = lang
  if (!enabledCopilotLangs.includes(lang)) {
    enabledCopilotLangs = COPILOT_LANGS.map((l) => l.id).filter(
      (id) => enabledCopilotLangs.includes(id) || id === lang
    )
    try { writePersisted(COPILOT_ENABLED_KEY, JSON.stringify(enabledCopilotLangs)) } catch {}
  }
  try { writePersisted(COPILOT_LANG_KEY, lang) } catch {}
  notify()
  return activeCopilotLang
}

export function cycleCopilotLang(): CopilotLang {
  const order: CopilotLang[] = enabledCopilotLangs.length > 0 ? enabledCopilotLangs : ['es']
  if (order.length <= 1) {
    activeCopilotLang = order[0]!
    return activeCopilotLang
  }
  const curIdx = order.indexOf(activeCopilotLang)
  const next = order[(curIdx + 1) % order.length]!
  activeCopilotLang = next
  latestSpanish = null
  try { writePersisted(COPILOT_LANG_KEY, next) } catch {}
  notify()
  return next
}

export interface SpanishResult {
  lang?: CopilotLang
  mode: 'them' | 'say'
  heard: string
  english: string
  replies: string[]
  spanishPhrase: string
  pronunciation: string
  ts: number
}

export type CustomVoiceIntent =
  | { kind: 'note-subject' }
  | { kind: 'note-body'; subject: string }
  | { kind: 'note-append'; noteId: string; subject: string }
  | { kind: 'spanish-them' }
  | { kind: 'spanish-say' }
  | { kind: 'o3-ask' }
  | { kind: 'search-ask' }
  | { kind: 'nav-dest' }
  | { kind: 'cal-add' }
  | { kind: 'grok-ask'; sessionId: string | null }
  | {
      kind: 'email-reply'
      accountId: string
      to: string
      subject: string
      messageId: string
      references: string[]
    }
  | null

interface PendingNoteOp {
  op: 'create' | 'append' | 'delete'
  localId: string
  subject?: string
  body?: string
  text?: string
}

const NOTES_LS_KEY = 'om3ga_notes_cache_v1'
const OUTBOX_LS_KEY = 'om3ga_notes_outbox_v1'

export function cleanNoteSubject(raw: string): string {
  const s = (raw || '').trim().replace(/[.!?]+$/, '').trim()
  if (!s) return 'Untitled'
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function loadLocalNotes(): NoteItem[] {
  try {
    const raw = readPersistedSync(NOTES_LS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as NoteItem[]) : []
  } catch {
    return []
  }
}

function saveLocalNotes(list: NoteItem[]): void {
  try { writePersisted(NOTES_LS_KEY, JSON.stringify(list)) } catch {}
}

function loadOutbox(): PendingNoteOp[] {
  try {
    const raw = readPersistedSync(OUTBOX_LS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as PendingNoteOp[]) : []
  } catch {
    return []
  }
}

function saveOutbox(ops: PendingNoteOp[]): void {
  try { writePersisted(OUTBOX_LS_KEY, JSON.stringify(ops)) } catch {}
}

let cachedNotes: NoteItem[] = loadLocalNotes()
registerPersistedKey(NOTES_LS_KEY, () => {
  cachedNotes = loadLocalNotes()
  notify()
})
registerPersistedKey(COPILOT_LANG_KEY, () => {
  activeCopilotLang = loadCopilotLang()
  notify()
})
let latestSpanish: SpanishResult | null = null
let copilotHistory: SpanishResult[] = []
let spanishBusy = false
let spanishOnPhone = false
let customVoiceIntent: CustomVoiceIntent = null
let pollingNotesStarted = false
let syncingOutbox = false

function notify(): void {
  listeners.forEach((fn) => fn())
}

function getBackendConfig(): { baseUrl: string; token: string } {
  const { backendUrl, token } = store.getState()
  return {
    baseUrl: (backendUrl || '').replace(/\/+$/, ''),
    token: token || '',
  }
}

function authHeaders(
  extra: Record<string, string> = {}
): Record<string, string> {
  const { token } = getBackendConfig()
  const h: Record<string, string> = { ...extra }
  if (token) h['Authorization'] = `Bearer ${token}`
  return h
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  ms = 4000
): Promise<Response> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: ctl.signal })
  } finally {
    clearTimeout(t)
  }
}

export function setCustomVoiceIntent(intent: CustomVoiceIntent): void {
  customVoiceIntent = intent
}

export function getCustomVoiceIntent(): CustomVoiceIntent {
  return customVoiceIntent
}

export function getCustomVoiceLang(): 'en' | CopilotLang {
  return customVoiceIntent?.kind === 'spanish-them' ? activeCopilotLang : 'en'
}

export function getCustomVoiceLabel(): string | null {
  if (!customVoiceIntent) return null
  if (customVoiceIntent.kind === 'note-subject') return 'Subject'
  if (customVoiceIntent.kind === 'note-append') {
    const s = cleanNoteSubject(customVoiceIntent.subject)
    return `Add · Subject: ${s.slice(0, 18)}`
  }
  if (customVoiceIntent.kind === 'note-body') {
    const s = cleanNoteSubject(customVoiceIntent.subject)
    return `Subject: ${s.slice(0, 22)}`
  }
  if (customVoiceIntent.kind === 'spanish-them') return `${getCopilotLangMeta().upper} (THEM)`
  if (customVoiceIntent.kind === 'spanish-say') return `SAY IN ${getCopilotLangMeta().upper}`
  if (customVoiceIntent.kind === 'o3-ask') return 'O3'
  if (customVoiceIntent.kind === 'search-ask') return 'OMEGA SEARCH'
  if (customVoiceIntent.kind === 'nav-dest') return 'DESTINATION'
  if (customVoiceIntent.kind === 'cal-add') return 'NEW EVENT'
  return null
}

export function getCachedNotes(): NoteItem[] {
  return cachedNotes
}

export function getLatestSpanishResult(): SpanishResult | null {
  return latestSpanish
}

export function getCopilotHistory(): SpanishResult[] {
  return copilotHistory
}

export function clearLatestSpanish(): void {
  latestSpanish = null
  notify()
}

function recordCopilotResult(res: SpanishResult, autoSpeakOverride?: boolean): void {
  latestSpanish = res
  copilotHistory = [res, ...copilotHistory].slice(0, 8)
  const shouldSpeak =
    autoSpeakOverride !== undefined ? autoSpeakOverride : Boolean(getHubPrefs().copilotSpeakAloud)
  if (!shouldSpeak) return
  if (res.mode === 'say' && res.spanishPhrase) {
    const speakLang = res.lang ?? activeCopilotLang
    const speakStr = res.spanishPhrase
    void speakCopilotText(speakStr, speakLang)
  } else if (res.mode === 'them' && res.english && autoSpeakOverride === true) {
    void speakCopilotText(res.english, 'en')
  }
}

export function isSpanishBusy(): boolean {
  return spanishBusy
}

export function isSpanishUsingPhone(): boolean {
  return spanishOnPhone
}

async function flushOutbox(baseUrl: string): Promise<void> {
  if (syncingOutbox) return
  const queue = loadOutbox()
  if (queue.length === 0) return
  syncingOutbox = true
  try {
    const idMap = new Map<string, string>()
    const remaining: PendingNoteOp[] = []
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i]!
      const targetId = idMap.get(item.localId) ?? item.localId
      try {
        if (item.op === 'create') {
          const res = await fetchWithTimeout(`${baseUrl}/api/notes`, {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              subject: item.subject ?? 'Untitled',
              body: item.body ?? '',
            }),
          }, 3500)
          if (res.ok) {
            const d = await res.json()
            if (d?.note?.id) idMap.set(item.localId, String(d.note.id))
          } else {
            remaining.push(...queue.slice(i))
            break
          }
        } else if (item.op === 'append') {
          const url = `${baseUrl}/api/notes/${encodeURIComponent(targetId)}/append`
          const res = await fetchWithTimeout(url, {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ text: item.text ?? '' }),
          }, 3500)
          if (!res.ok && res.status !== 404) {
            remaining.push(...queue.slice(i))
            break
          }
        } else if (item.op === 'delete') {
          const url = `${baseUrl}/api/notes/${encodeURIComponent(targetId)}`
          await fetchWithTimeout(url, {
            method: 'DELETE',
            headers: authHeaders(),
          }, 3500)
        }
      } catch {
        remaining.push(...queue.slice(i))
        break
      }
    }
    saveOutbox(remaining)
  } finally {
    syncingOutbox = false
  }
}

export async function refreshNotes(): Promise<{ ok: boolean; count: number; offline?: boolean }> {
  if (!isPcOnline() && getConnMode() !== 'pc') {
    return { ok: false, count: cachedNotes.length, offline: true }
  }
  const { baseUrl } = getBackendConfig()
  if (!baseUrl) return { ok: false, count: cachedNotes.length, offline: true }
  try {
    await flushOutbox(baseUrl)
    if (loadOutbox().length > 0) return { ok: false, count: cachedNotes.length }
    const res = await fetchWithTimeout(
      `${baseUrl}/api/notes`,
      { headers: authHeaders() },
      4500
    )
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data?.notes)) {
        cachedNotes = data.notes as NoteItem[]
        saveLocalNotes(cachedNotes)
        notify()
      }
    }
  } catch {}

  return { ok: true, count: cachedNotes.length }
}

export function startNotesPolling(onUpdate?: () => void): () => void {
  if (onUpdate) listeners.add(onUpdate)
  if (!pollingNotesStarted) {
    pollingNotesStarted = true
    void refreshNotes()
    setInterval(() => { void refreshNotes() }, 6_000)
  }
  return () => {
    if (onUpdate) listeners.delete(onUpdate)
  }
}

export async function createNoteItem(
  subject: string,
  body: string
): Promise<NoteItem | null> {
  const cleanSubj = cleanNoteSubject(subject)
  const cleanBody = body.trim()
  const { baseUrl } = getBackendConfig()

  if (!shouldUsePhoneAi() && baseUrl) {
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/notes`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ subject: cleanSubj, body: cleanBody }),
      }, 3500)
      if (res.ok) {
        const data = await res.json()
        if (data?.note) {
          const n = data.note as NoteItem
          cachedNotes = [n, ...cachedNotes.filter((x) => x.id !== n.id)]
          saveLocalNotes(cachedNotes)
          if (isMdAutoSaveEnabled('notes')) {
            saveNoteAsMd({ id: n.id, subject: n.subject, body: n.body, ts: n.ts })
          }
          notify()
          return n
        }
      }
    } catch {}
  }

  // Offline / fallback local save + queue sync
  const localNote: NoteItem = {
    id: `local-${Date.now()}`,
    subject: cleanSubj,
    body: cleanBody,
    ts: Date.now(),
  }
  cachedNotes = [localNote, ...cachedNotes]
  saveLocalNotes(cachedNotes)
  saveOutbox([
    ...loadOutbox(),
    {
      op: 'create',
      localId: localNote.id,
      subject: cleanSubj,
      body: cleanBody,
    },
  ])
  if (isMdAutoSaveEnabled('notes')) {
    saveNoteAsMd({ id: localNote.id, subject: localNote.subject, body: localNote.body, ts: localNote.ts })
  }
  notify()
  return localNote
}

export async function appendNoteItem(
  id: string,
  text: string
): Promise<NoteItem | null> {
  const cleanText = text.trim()
  if (!cleanText) return null
  const { baseUrl } = getBackendConfig()

  if (!shouldUsePhoneAi() && baseUrl && !id.startsWith('local-')) {
    try {
      const url = `${baseUrl}/api/notes/${encodeURIComponent(id)}/append`
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ text: cleanText }),
      }, 3500)
      if (res.ok) {
        const data = await res.json()
        if (data?.note) {
          const u = data.note as NoteItem
          cachedNotes = [u, ...cachedNotes.filter((n) => n.id !== u.id)]
          saveLocalNotes(cachedNotes)
          notify()
          return u
        }
      }
    } catch {}
  }

  // Offline / fallback local append + queue sync
  const stamp = new Date().toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })
  const existing = cachedNotes.find((n) => n.id === id)
  if (!existing) return null
  const updated: NoteItem = {
    ...existing,
    body: `${existing.body}\n• [${stamp}] ${cleanText}`,
    ts: Date.now(),
  }
  cachedNotes = [updated, ...cachedNotes.filter((n) => n.id !== id)]
  saveLocalNotes(cachedNotes)
  saveOutbox([
    ...loadOutbox(),
    { op: 'append', localId: id, text: cleanText },
  ])
  notify()
  return updated
}

export async function removeNoteItem(id: string): Promise<boolean> {
  const { baseUrl } = getBackendConfig()
  cachedNotes = cachedNotes.filter((n) => n.id !== id)
  saveLocalNotes(cachedNotes)
  notify()

  if (!shouldUsePhoneAi() && baseUrl && !id.startsWith('local-')) {
    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/api/notes/${encodeURIComponent(id)}`,
        { method: 'DELETE', headers: authHeaders() },
        3500
      )
      if (res.ok) return true
    } catch {}
  }

  saveOutbox([...loadOutbox(), { op: 'delete', localId: id }])
  return true
}

export async function translateSpanish(
  mode: 'them' | 'say',
  text: string,
  opts?: { lang?: CopilotLang; autoSpeak?: boolean },
): Promise<SpanishResult | null> {
  const clean = text.trim()
  if (!clean) return null
  const targetLang = opts?.lang ?? activeCopilotLang
  const route = getConnMode()
  const { baseUrl } = getBackendConfig()

  const usePhone = shouldUsePhoneAi() || !baseUrl
  spanishBusy = true
  spanishOnPhone = usePhone
  notify()

  if (!usePhone && baseUrl) {
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/spanish/translate`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ mode, text: clean, lang: targetLang }),
      }, 4500)
      if (res.ok) {
        const data = await res.json()
        if (data?.result) {
          recordCopilotResult(data.result as SpanishResult, opts?.autoSpeak)
          spanishBusy = false
          notify()
          return latestSpanish
        }
      }
    } catch (err) {
      if (route === 'pc') {
        spanishBusy = false
        notify()
        return null
      }
      markPcReachable(false)
      console.warn('[spanish] PC unreachable, falling back to phone:', err)
    }
  }

  if (route === 'pc') {
    spanishBusy = false
    notify()
    return null
  }

  // Run offline translation on iPhone
  spanishOnPhone = true
  notify()
  try {
    const offRes = await translateSpanishOffline(mode, clean, targetLang)
    if (offRes) recordCopilotResult(offRes, opts?.autoSpeak)
    spanishBusy = false
    notify()
    return latestSpanish
  } catch (err) {
    console.error('[spanish:offline] error:', err)
    spanishBusy = false
    notify()
    return null
  }
}

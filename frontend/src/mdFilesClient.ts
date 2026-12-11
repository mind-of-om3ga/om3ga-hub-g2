import { readPersistedSync, writePersisted, registerPersistedKey } from './persistStorage'

export type MdFileSource = 'clearvoice' | 'notes' | 'ai' | 'copilot'

export interface SavedMdFile {
  id: string
  source: MdFileSource
  title: string
  filename: string
  content: string
  createdAt: number
  updatedAt: number
  externalKey?: string
}

export interface MdAutoSavePrefs {
  clearvoice: boolean
  notes: boolean
  ai: boolean
  copilot: boolean
}

export const MD_SOURCE_META: Record<MdFileSource, { label: string; short: string }> = {
  clearvoice: { label: 'Clear Voice', short: 'Clear Voice' },
  notes: { label: 'Voice Notes', short: 'Notes' },
  ai: { label: 'AI Chat', short: 'AI Chat' },
  copilot: { label: 'Language Co-Pilot', short: 'Co-Pilot' },
}

const LS_FILES_KEY = 'om3ga_saved_md_files_v1'
const LS_PREFS_KEY = 'om3ga_md_autosave_v1'
const MAX_SAVED_FILES = 120
const MAX_TOTAL_CHARS = 1_400_000

const DEFAULT_PREFS: MdAutoSavePrefs = {
  clearvoice: false,
  notes: false,
  ai: false,
  copilot: false,
}

let filesCache: SavedMdFile[] = loadFilesFromStorage()
let prefsCache: MdAutoSavePrefs = loadPrefsFromStorage()
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((fn) => {
    try { fn() } catch {}
  })
}

function parseFiles(raw: string | null): SavedMdFile[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    return arr.filter(
      (x): x is SavedMdFile =>
        Boolean(x) &&
        typeof x.id === 'string' &&
        typeof x.source === 'string' &&
        typeof x.filename === 'string' &&
        typeof x.content === 'string'
    )
  } catch {
    return []
  }
}

function parsePrefs(raw: string | null): MdAutoSavePrefs {
  if (!raw) return { ...DEFAULT_PREFS }
  try {
    const p = JSON.parse(raw)
    return {
      clearvoice: Boolean(p?.clearvoice),
      notes: Boolean(p?.notes),
      ai: Boolean(p?.ai),
      copilot: Boolean(p?.copilot),
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

function loadFilesFromStorage(): SavedMdFile[] {
  return parseFiles(readPersistedSync(LS_FILES_KEY))
}

function loadPrefsFromStorage(): MdAutoSavePrefs {
  return parsePrefs(readPersistedSync(LS_PREFS_KEY))
}

function persistFiles(next: SavedMdFile[]): void {
  let trimmed = next.slice(0, MAX_SAVED_FILES)
  let total = trimmed.reduce((sum, f) => sum + f.content.length, 0)
  while (trimmed.length > 1 && total > MAX_TOTAL_CHARS) {
    const dropped = trimmed.pop()
    total -= dropped ? dropped.content.length : 0
  }
  filesCache = trimmed
  try {
    writePersisted(LS_FILES_KEY, JSON.stringify(filesCache))
  } catch {}
  emit()
}

function persistPrefs(next: MdAutoSavePrefs): void {
  prefsCache = next
  try {
    writePersisted(LS_PREFS_KEY, JSON.stringify(prefsCache))
  } catch {}
  emit()
}

registerPersistedKey(LS_FILES_KEY, (raw) => {
  filesCache = parseFiles(raw)
  emit()
})

registerPersistedKey(LS_PREFS_KEY, (raw) => {
  prefsCache = parsePrefs(raw)
  emit()
})

export function subscribeMdFiles(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getSavedMdFiles(source?: MdFileSource): SavedMdFile[] {
  if (!source) return filesCache
  return filesCache.filter((f) => f.source === source)
}

export function getSavedMdFileById(id: string): SavedMdFile | null {
  return filesCache.find((f) => f.id === id) ?? null
}

export function getSavedMdFileByExternalKey(key: string): SavedMdFile | null {
  return filesCache.find((f) => f.externalKey === key) ?? null
}

export function getMdAutoSavePrefs(): MdAutoSavePrefs {
  return prefsCache
}

export function isMdAutoSaveEnabled(source: MdFileSource): boolean {
  return Boolean(prefsCache[source])
}

export function setMdAutoSave(source: MdFileSource, enabled: boolean): void {
  persistPrefs({ ...prefsCache, [source]: enabled })
}

export function toggleMdAutoSave(source: MdFileSource): boolean {
  const next = !prefsCache[source]
  persistPrefs({ ...prefsCache, [source]: next })
  return next
}

function slugify(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42)
  return cleaned || 'export'
}

function formatDateStamp(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hr = String(d.getHours()).padStart(2, '0')
  const mn = String(d.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${day}_${hr}${mn}`
}

function formatHumanStamp(ts: number): string {
  return new Date(ts).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function makeMdFilename(source: MdFileSource, title: string, ts = Date.now()): string {
  return `${formatDateStamp(ts)}_${source}_${slugify(title)}.md`
}

export function saveMdFile(input: {
  source: MdFileSource
  title: string
  content: string
  externalKey?: string
  filename?: string
}): SavedMdFile {
  const now = Date.now()
  const cleanTitle = input.title.trim() || `${MD_SOURCE_META[input.source].label} ${formatHumanStamp(now)}`
  const existing = input.externalKey
    ? filesCache.find((f) => f.externalKey === input.externalKey)
    : undefined

  if (existing) {
    const updated: SavedMdFile = {
      ...existing,
      title: cleanTitle,
      content: input.content,
      updatedAt: now,
    }
    persistFiles([updated, ...filesCache.filter((f) => f.id !== existing.id)])
    return updated
  }

  const created: SavedMdFile = {
    id: `md-${now}-${Math.random().toString(36).slice(2, 7)}`,
    source: input.source,
    title: cleanTitle,
    filename: input.filename || makeMdFilename(input.source, cleanTitle, now),
    content: input.content,
    createdAt: now,
    updatedAt: now,
    externalKey: input.externalKey,
  }
  persistFiles([created, ...filesCache])
  return created
}

export function deleteMdFile(id: string): void {
  persistFiles(filesCache.filter((f) => f.id !== id))
}

export function clearMdFiles(source?: MdFileSource): void {
  if (!source) {
    persistFiles([])
  } else {
    persistFiles(filesCache.filter((f) => f.source !== source))
  }
}

// ── Per-app Markdown formatters & helpers ──

export function saveClearVoiceTranscriptAsMd(lines: string[]): SavedMdFile | null {
  const cleaned = lines.map((l) => l.trim()).filter(Boolean)
  if (cleaned.length === 0) return null
  const now = Date.now()
  const stamp = formatHumanStamp(now)
  const title = `Clear Voice — ${stamp}`
  const content = [
    `# ${title}`,
    '',
    `- **Source:** OM3GA HUB Clear Voice`,
    `- **Saved:** ${stamp}`,
    '',
    '## Transcript',
    '',
    ...cleaned.map((line) => `${line}\n`),
  ].join('\n')
  return saveMdFile({ source: 'clearvoice', title, content })
}

export function saveNoteAsMd(note: {
  id: string
  subject: string
  body: string
  ts?: number
}): SavedMdFile {
  const ts = note.ts || Date.now()
  const title = (note.subject || 'Voice Note').trim()
  const content = [
    `# ${title}`,
    '',
    `- **Source:** OM3GA HUB Voice Notes`,
    `- **Saved:** ${formatHumanStamp(ts)}`,
    '',
    note.body.trim(),
    '',
  ].join('\n')
  return saveMdFile({
    source: 'notes',
    title,
    content,
    externalKey: `note:${note.id}`,
  })
}

export function appendAiChatTurnAsMd(input: {
  sessionId: string
  title: string
  providerLabel: string
  model: string
  prompt: string
  reply: string
}): SavedMdFile {
  const extKey = `ai:${input.sessionId}`
  const existing = getSavedMdFileByExternalKey(extKey)
  const now = Date.now()
  const stamp = formatHumanStamp(now)
  const turnBlock = [
    `## Turn (${stamp})`,
    '',
    `### You`,
    input.prompt.trim(),
    '',
    `### ${input.providerLabel || 'AI'}`,
    input.reply.trim(),
    '',
  ].join('\n')

  if (existing) {
    return saveMdFile({
      source: 'ai',
      title: input.title || existing.title,
      content: `${existing.content.trimEnd()}\n\n---\n\n${turnBlock}`,
      externalKey: extKey,
    })
  }

  const header = [
    `# ${input.title || 'AI Chat'}`,
    '',
    `- **Source:** OM3GA HUB AI Chat`,
    `- **Provider:** ${input.providerLabel || 'AI'} (${input.model || 'default'})`,
    `- **Started:** ${stamp}`,
    '',
    '---',
    '',
    turnBlock,
  ].join('\n')

  return saveMdFile({
    source: 'ai',
    title: input.title || 'AI Chat',
    content: header,
    externalKey: extKey,
  })
}

export function ensureAiSessionMdFile(session: {
  id: string
  title: string
  providerLabel?: string
  model: string
  lastPrompt: string
  lastReply: string
  pages?: string[][]
  updatedAt?: number
}): SavedMdFile {
  const extKey = `ai:${session.id}`
  const existing = getSavedMdFileByExternalKey(extKey)
  if (existing) return existing
  const stamp = formatHumanStamp(session.updatedAt || Date.now())
  const replyText =
    (session.lastReply && session.lastReply.trim()) ||
    (session.pages ? session.pages.map((p) => p.join('\n')).join('\n\n').trim() : '')
  const content = [
    `# ${session.title || 'AI Chat'}`,
    '',
    `- **Source:** OM3GA HUB AI Chat`,
    `- **Provider:** ${session.providerLabel || 'AI'} (${session.model || 'default'})`,
    `- **Saved:** ${stamp}`,
    '',
    '---',
    '',
    '### You',
    session.lastPrompt?.trim() || '(prompt)',
    '',
    `### ${session.providerLabel || 'AI'}`,
    replyText || '(no response text cached)',
    '',
  ].join('\n')
  return saveMdFile({
    source: 'ai',
    title: session.title || 'AI Chat',
    content,
    externalKey: extKey,
  })
}

export function saveCopilotLogAsMd(input: {
  lang: string
  entries: Array<{ speaker: string; english?: string; target?: string }>
}): SavedMdFile | null {
  if (!input.entries || input.entries.length === 0) return null
  const now = Date.now()
  const stamp = formatHumanStamp(now)
  const langUpper = String(input.lang || 'translation').toUpperCase()
  const title = `Language Co-Pilot (${langUpper}) — ${stamp}`
  const rows: string[] = []
  for (const e of input.entries) {
    if (e.speaker === 'me') {
      if (e.english) rows.push(`**Me (EN):** ${e.english}`)
      if (e.target) rows.push(`**→ (${langUpper}):** ${e.target}`)
      rows.push('')
    } else {
      if (e.target) rows.push(`**Them (${langUpper}):** ${e.target}`)
      if (e.english) rows.push(`**→ (EN):** ${e.english}`)
      rows.push('')
    }
  }
  const content = [
    `# ${title}`,
    '',
    `- **Source:** OM3GA HUB Language Co-Pilot`,
    `- **Language:** ${langUpper}`,
    `- **Saved:** ${stamp}`,
    '',
    '## Conversation',
    '',
    ...rows,
  ].join('\n')
  return saveMdFile({ source: 'copilot', title, content })
}

// ── Copy, Download, and Native Share (AirDrop / Save to Files / Text / Email) ──

export async function copyMdText(content: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(content)
      return true
    }
  } catch {}
  try {
    const ta = document.createElement('textarea')
    ta.value = content
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function downloadMdFile(file: Pick<SavedMdFile, 'filename' | 'content'>): boolean {
  try {
    const blob = new Blob([file.content], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = file.filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    return true
  } catch {
    return false
  }
}

export async function shareMdFile(
  file: Pick<SavedMdFile, 'title' | 'filename' | 'content'>
): Promise<{ ok: boolean; method: 'file-share' | 'text-share' | 'download' | 'cancelled' | 'failed'; message: string }> {
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean
    share?: (data?: ShareData) => Promise<void>
  }

  // 1. Try native OS Share Sheet with actual .md file attached (Save to Files, AirDrop, Mail, Messages)
  if (typeof nav.share === 'function' && typeof File !== 'undefined') {
    for (const mime of ['text/markdown', 'text/plain']) {
      try {
        const f = new File([file.content], file.filename, { type: mime })
        if (!nav.canShare || nav.canShare({ files: [f] })) {
          await nav.share({
            title: file.title,
            files: [f],
          })
          return { ok: true, method: 'file-share', message: `Shared ${file.filename}` }
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return { ok: true, method: 'cancelled', message: '' }
        }
      }
    }

    // 2. Fallback: native OS Share Sheet as Markdown text (still lets user AirDrop, Notes, Messages, Mail)
    try {
      await nav.share({
        title: file.filename,
        text: file.content,
      })
      return { ok: true, method: 'text-share', message: 'Opened phone Share Sheet' }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return { ok: true, method: 'cancelled', message: '' }
      }
    }
  }

  // 3. Fallback: direct browser .md download
  if (downloadMdFile(file)) {
    return { ok: true, method: 'download', message: `Downloaded ${file.filename}` }
  }

  return { ok: false, method: 'failed', message: 'Share unavailable — use Copy instead' }
}

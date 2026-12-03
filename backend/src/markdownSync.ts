import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isHostedMode } from './tenants.ts'
import { join, resolve } from 'node:path'
import type { NoteItem } from './notes.ts'
import type { GrokSession } from './grokBridge.ts'

export interface MarkdownSyncConfig {
  enabled: boolean
  exportDir: string
  lastSyncAt: number
}

const DATA_DIR = join(homedir(), '.cc-g2')
const CFG_FILE = join(DATA_DIR, 'markdown-sync.json')
const DEFAULT_DIR = join(homedir(), 'OM3GA-Markdown')

function expandHome(p: string): string {
  const clean = (p || '').trim()
  if (!clean) return DEFAULT_DIR
  if (clean === '~') return homedir()
  if (clean.startsWith('~/')) return join(homedir(), clean.slice(2))
  return resolve(clean)
}

function loadCfg(): MarkdownSyncConfig {
  try {
    if (existsSync(CFG_FILE)) {
      const raw = JSON.parse(readFileSync(CFG_FILE, 'utf8'))
      return {
        enabled: raw?.enabled !== false,
        exportDir: typeof raw?.exportDir === 'string' && raw.exportDir.trim() ? raw.exportDir.trim() : '~/OM3GA-Markdown',
        lastSyncAt: Number(raw?.lastSyncAt || 0),
      }
    }
  } catch {}
  return { enabled: true, exportDir: '~/OM3GA-Markdown', lastSyncAt: 0 }
}

let cfg: MarkdownSyncConfig = loadCfg()

function saveCfg(): void {
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(CFG_FILE, JSON.stringify(cfg, null, 2), 'utf8')
  } catch {}
}

function safeSlug(text: string): string {
  const s = (text || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 68)
  return s || 'Untitled'
}

function datePrefix(ts: number): string {
  const d = new Date(ts || Date.now())
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function shortTag(id: string): string {
  return (id || 'item').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8) || 'item'
}

function removeByTag(dir: string, tag: string): void {
  try {
    if (!existsSync(dir)) return
    const suffix = `(${tag}).md`
    for (const f of readdirSync(dir)) {
      if (f.endsWith(suffix)) {
        try { unlinkSync(join(dir, f)) } catch {}
      }
    }
  } catch {}
}

export function syncNoteMarkdown(note: NoteItem): void {
  if (isHostedMode()) return
  if (!cfg.enabled) return
  try {
    const base = expandHome(cfg.exportDir)
    const notesDir = join(base, 'Notes')
    mkdirSync(notesDir, { recursive: true })
    const tag = shortTag(note.id)
    removeByTag(notesDir, tag)
    const fname = `${datePrefix(note.ts)} - ${safeSlug(note.subject)} (${tag}).md`
    const iso = new Date(note.ts || Date.now()).toISOString()
    const md = [
      '---',
      `id: ${note.id}`,
      `title: ${JSON.stringify(note.subject)}`,
      `updated: ${iso}`,
      'source: om3ga-hub-note',
      '---',
      '',
      `# ${note.subject}`,
      '',
      note.body || '',
      '',
    ].join('\n')
    writeFileSync(join(notesDir, fname), md, 'utf8')
    cfg.lastSyncAt = Date.now()
    saveCfg()
  } catch (err) {
    console.error('[md-sync] note write failed:', err)
  }
}

export function removeNoteMarkdown(noteId: string): void {
  if (isHostedMode()) return
  try {
    const notesDir = join(expandHome(cfg.exportDir), 'Notes')
    removeByTag(notesDir, shortTag(noteId))
  } catch {}
}

export function syncGrokSessionMarkdown(session: GrokSession): void {
  if (isHostedMode()) return
  if (!cfg.enabled) return
  try {
    const base = expandHome(cfg.exportDir)
    const grokDir = join(base, 'Grok-Chats')
    mkdirSync(grokDir, { recursive: true })
    const tag = shortTag(session.id)
    removeByTag(grokDir, tag)
    const fname = `${datePrefix(session.updatedAt || session.createdAt)} - ${safeSlug(session.title)} (${tag}).md`
    const turns = (session.messages || []).map((m) => {
      const who = m.role === 'user' ? 'You' : 'Grok'
      const tm = new Date(m.ts || Date.now()).toLocaleString()
      return `### ${who} (${tm})\n\n${m.text}\n`
    })
    const md = [
      '---',
      `id: ${session.id}`,
      `title: ${JSON.stringify(session.title)}`,
      `model: ${session.model || 'grok'}`,
      `created: ${new Date(session.createdAt || Date.now()).toISOString()}`,
      `updated: ${new Date(session.updatedAt || Date.now()).toISOString()}`,
      'source: om3ga-hub-grok',
      '---',
      '',
      `# ${session.title}`,
      '',
      ...turns,
    ].join('\n')
    writeFileSync(join(grokDir, fname), md, 'utf8')
    cfg.lastSyncAt = Date.now()
    saveCfg()
  } catch (err) {
    console.error('[md-sync] grok write failed:', err)
  }
}

export function removeGrokSessionMarkdown(sessionId: string): void {
  if (isHostedMode()) return
  try {
    const grokDir = join(expandHome(cfg.exportDir), 'Grok-Chats')
    removeByTag(grokDir, shortTag(sessionId))
  } catch {}
}

export function syncAllMarkdownNow(notes: NoteItem[], sessions: GrokSession[]): { notesCount: number; grokCount: number; resolvedDir: string } {
  if (isHostedMode()) return { notesCount: 0, grokCount: 0, resolvedDir: '' }
  const base = expandHome(cfg.exportDir)
  mkdirSync(join(base, 'Notes'), { recursive: true })
  mkdirSync(join(base, 'Grok-Chats'), { recursive: true })
  if (cfg.enabled) {
    for (const n of notes) syncNoteMarkdown(n)
    for (const s of sessions) syncGrokSessionMarkdown(s)
  }
  cfg.lastSyncAt = Date.now()
  saveCfg()
  return getMarkdownSyncStatus()
}

export function getMarkdownSyncStatus(): {
  enabled: boolean
  exportDir: string
  resolvedDir: string
  lastSyncAt: number
  notesCount: number
  grokCount: number
} {
  const resolvedDir = expandHome(cfg.exportDir)
  let notesCount = 0
  let grokCount = 0
  try {
    const nd = join(resolvedDir, 'Notes')
    if (existsSync(nd)) notesCount = readdirSync(nd).filter((f) => f.endsWith('.md')).length
  } catch {}
  try {
    const gd = join(resolvedDir, 'Grok-Chats')
    if (existsSync(gd)) grokCount = readdirSync(gd).filter((f) => f.endsWith('.md')).length
  } catch {}
  return {
    enabled: cfg.enabled,
    exportDir: cfg.exportDir,
    resolvedDir,
    lastSyncAt: cfg.lastSyncAt,
    notesCount,
    grokCount,
  }
}

export function updateMarkdownSyncConfig(patch: { enabled?: boolean; exportDir?: string }): ReturnType<typeof getMarkdownSyncStatus> {
  if (typeof patch.enabled === 'boolean') cfg.enabled = patch.enabled
  if (typeof patch.exportDir === 'string' && patch.exportDir.trim()) {
    cfg.exportDir = patch.exportDir.trim()
  }
  saveCfg()
  return getMarkdownSyncStatus()
}

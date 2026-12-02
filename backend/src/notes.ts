import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { syncNoteMarkdown, removeNoteMarkdown } from './markdownSync.ts'

export interface NoteItem {
  id: string
  subject: string
  body: string
  ts: number
}

const DATA_DIR = join(homedir(), '.cc-g2')
const NOTES_FILE = join(DATA_DIR, 'notes.json')

function ensureDir(): void {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })
}

export function listNotes(): NoteItem[] {
  try {
    if (!existsSync(NOTES_FILE)) return []
    const raw = JSON.parse(readFileSync(NOTES_FILE, 'utf8'))
    if (!Array.isArray(raw)) return []
    return raw.sort((a, b) => (b.ts || 0) - (a.ts || 0))
  } catch {
    return []
  }
}

function saveNotes(items: NoteItem[]): void {
  ensureDir()
  writeFileSync(NOTES_FILE, JSON.stringify(items, null, 2), 'utf8')
}

export function addNote(subject: string, body: string): NoteItem {
  const stripped = subject.trim().replace(/[.!?]+$/, '').trim()
  const cap = stripped
    ? stripped[0]!.toUpperCase() + stripped.slice(1)
    : ''
  const cleanSubject = cap.slice(0, 120) || 'Untitled Note'
  const cleanBody = body.trim()
  const item: NoteItem = { id: randomUUID(), subject: cleanSubject, body: cleanBody, ts: Date.now() }
  saveNotes([item, ...listNotes()].slice(0, 200))
  syncNoteMarkdown(item)
  return item
}

export function appendNote(id: string, addition: string): NoteItem | null {
  const cleanAdd = addition.trim()
  if (!cleanAdd) return null
  const existing = listNotes()
  const target = existing.find((n) => n.id === id)
  if (!target) return null
  const stamp = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const updated: NoteItem = {
    ...target,
    body: target.body ? `${target.body}\n• [${stamp}] ${cleanAdd}` : cleanAdd,
    ts: Date.now(),
  }
  saveNotes([updated, ...existing.filter((n) => n.id !== id)].slice(0, 200))
  syncNoteMarkdown(updated)
  return updated
}

export function deleteNote(id: string): boolean {
  const existing = listNotes()
  const filtered = existing.filter((n) => n.id !== id)
  if (filtered.length === existing.length) return false
  saveNotes(filtered)
  removeNoteMarkdown(id)
  return true
}

import { useEffect, useState } from 'react'
import { Button } from 'even-toolkit/web'
import {
  getCachedNotes,
  refreshNotes,
  createNoteItem,
  removeNoteItem,
  startNotesPolling,
  type NoteItem,
} from '../hubExtrasClient'
import { saveNoteAsMd, shareMdFile, copyMdText, type MdFileSource } from '../mdFilesClient'
import { MdAutoSaveBar } from './SavedMdFilesCard'

export function VoiceNotesCard({
  enabledOnGlasses,
  onToggleGlasses,
  onOpenMdFiles,
}: {
  enabledOnGlasses: boolean
  onToggleGlasses: () => void
  onOpenMdFiles?: (src: MdFileSource, fileId?: string) => void
}) {
  const [notes, setNotes] = useState<NoteItem[]>(getCachedNotes)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null)

  useEffect(() => {
    void refreshNotes()
    return startNotesPolling(() => setNotes(getCachedNotes()))
  }, [])

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!body.trim()) return
    setSaving(true)
    try {
      await createNoteItem(subject.trim() || 'Quick Note', body.trim())
      setSubject('')
      setBody('')
      setNotes(getCachedNotes())
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string) {
    await removeNoteItem(id)
    setNotes(getCachedNotes())
  }

  async function handleRefresh() {
    setRefreshing(true)
    setRefreshMsg(null)
    try {
      const res = await refreshNotes()
      const fresh = getCachedNotes()
      setNotes(fresh)
      if (res.ok) {
        setRefreshMsg(`Updated · ${fresh.length} note${fresh.length === 1 ? '' : 's'}`)
      } else if (res.offline) {
        setRefreshMsg(`Offline · showing ${fresh.length} local note${fresh.length === 1 ? '' : 's'}`)
      } else {
        setRefreshMsg(`Synced local · ${fresh.length} note${fresh.length === 1 ? '' : 's'}`)
      }
    } finally {
      setRefreshing(false)
      setTimeout(() => setRefreshMsg(null), 3500)
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 flex items-center justify-between gap-2">
        <div>
          <div className="text-[16px] font-bold">Show Voice Notes on Glasses</div>
          <div className="text-[13px] text-text-dim">
            Say &quot;Hey Omega, open notes&quot; to dictate or read saved notes.
          </div>
        </div>
        <Button
          variant={enabledOnGlasses ? 'secondary' : 'ghost'}
          size="sm"
          onClick={onToggleGlasses}
        >
          {enabledOnGlasses ? 'ON' : 'OFF'}
        </Button>
      </div>

      <MdAutoSaveBar
        source="notes"
        description="Automatically saves new voice or typed notes as .md files you can open, copy, share, or save to Files."
        onOpenFiles={onOpenMdFiles ? (src) => onOpenMdFiles(src) : undefined}
      />

      <form onSubmit={(e) => void handleAdd(e)} className="rounded border border-white/15 bg-black/20 p-3 space-y-2">
        <div className="text-normal-subtitle">Add Note</div>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject (e.g. Shopping, Ideas)"
          className="w-full rounded border border-white/15 bg-black/30 px-2.5 py-2 text-xs"
        />
        <textarea
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a note..."
          className="w-full rounded border border-white/15 bg-black/30 px-2.5 py-2 text-xs"
        />
        <div className="flex justify-end">
          <Button type="submit" variant="secondary" size="sm" disabled={saving || !body.trim()}>
            {saving ? 'Saving…' : '+ Save Note'}
          </Button>
        </div>
      </form>

      <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-normal-subtitle">Saved Notes ({notes.length})</div>
          <Button variant="secondary" size="sm" disabled={refreshing} onClick={() => void handleRefresh()}>
            {refreshing ? 'Refreshing…' : '↻ Refresh'}
          </Button>
        </div>
        {refreshMsg && (
          <div className="text-xs font-medium text-emerald-700">{refreshMsg}</div>
        )}
        {notes.length === 0 ? (
          <div className="text-xs text-text-dim">
            No notes yet. Dictate hands-free on your glasses or add one above.
          </div>
        ) : (
          <div className="space-y-2">
            {notes.map((n) => (
              <div
                key={n.id}
                className="rounded border border-white/10 bg-black/25 px-3 py-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold truncate">{n.subject || 'Note'}</div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const saved = saveNoteAsMd({ id: n.id, subject: n.subject, body: n.body, ts: n.ts })
                        void shareMdFile(saved)
                      }}
                    >
                      Share .md
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const saved = saveNoteAsMd({ id: n.id, subject: n.subject, body: n.body, ts: n.ts })
                        void copyMdText(saved.content)
                        setRefreshMsg('Copied note Markdown')
                        setTimeout(() => setRefreshMsg(null), 2200)
                      }}
                    >
                      Copy
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => void handleDelete(n.id)}>
                      ✕
                    </Button>
                  </div>
                </div>
                <div className="text-xs text-text-dim whitespace-pre-wrap leading-snug">
                  {n.body}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Badge, Button } from 'even-toolkit/web'
import { getHubPrefs, subscribeHubConfig, updateHubPrefs } from '../hubConfig'
import {
  listPrivateAudioNotes,
  deletePrivateAudioNote,
  PRIVATE_AUDIO_NOTES_ENABLED,
  startPrivateAudioNoteRecording,
  stopPrivateAudioNoteRecording,
  getPrivateAudioRecState,
  getAudioNotesClipsVersion,
  subscribeAudioNotes,
  setAudioNoteLevelListener,
  formatAudioDuration,
  sharePrivateAudioNote,
  type PrivateAudioNote,
} from '../audioNotesClient'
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

  // Private Live Audio Voice Notes (no transcription — Glasses vs Phone A/B toggle)
  const [, setPrefsTick] = useState(0)
  const [audioClips, setAudioClips] = useState<PrivateAudioNote[]>([])
  const [clipUrls, setClipUrls] = useState<Record<string, string>>({})
  const [audioTitle, setAudioTitle] = useState('')
  const [recordingAudio, setRecordingAudio] = useState(() => getPrivateAudioRecState().recording)
  const [recElapsedMs, setRecElapsedMs] = useState(0)
  const [recLevel, setRecLevel] = useState(0)
  const [audioErr, setAudioErr] = useState<string | null>(null)
  const [audioMsg, setAudioMsg] = useState<string | null>(null)
  const recStartRef = useRef<number>(0)
  const clipUrlsRef = useRef<Record<string, string>>({})

  const reloadAudioClips = async () => {
    try {
      const list = await listPrivateAudioNotes()
      const prev = clipUrlsRef.current
      const next: Record<string, string> = {}
      for (const c of list) {
        next[c.id] = prev[c.id] ?? URL.createObjectURL(c.wavBlob)
      }
      for (const [id, url] of Object.entries(prev)) {
        if (!next[id]) URL.revokeObjectURL(url)
      }
      clipUrlsRef.current = next
      setClipUrls(next)
      setAudioClips(list)
    } catch (err) {
      console.warn('[audioNotes] load failed:', err)
    }
  }

  useEffect(() => {
    void refreshNotes()
    if (PRIVATE_AUDIO_NOTES_ENABLED) void reloadAudioClips()
    let lastClipsVer = getAudioNotesClipsVersion()
    setAudioNoteLevelListener((rms) => setRecLevel(Math.min(100, Math.round(rms * 420))))
    const uNotes = startNotesPolling(() => setNotes(getCachedNotes()))
    const uCfg = subscribeHubConfig(() => setPrefsTick((n) => n + 1))
    const uRec = subscribeAudioNotes(() => {
      const st = getPrivateAudioRecState()
      setRecordingAudio(st.recording)
      if (st.recording) {
        recStartRef.current = st.startedAt
        setRecElapsedMs(st.elapsedMs)
      } else {
        setRecLevel(0)
      }
      const ver = getAudioNotesClipsVersion()
      if (PRIVATE_AUDIO_NOTES_ENABLED && ver !== lastClipsVer) {
        lastClipsVer = ver
        void reloadAudioClips()
      }
    })
    return () => {
      setAudioNoteLevelListener(null)
      uNotes()
      uCfg()
      uRec()
      for (const url of Object.values(clipUrlsRef.current)) {
        URL.revokeObjectURL(url)
      }
      clipUrlsRef.current = {}
    }
  }, [])

  useEffect(() => {
    if (!recordingAudio) return
    const iv = setInterval(() => {
      setRecElapsedMs(Date.now() - recStartRef.current)
    }, 200)
    return () => clearInterval(iv)
  }, [recordingAudio])

  const micSource = getHubPrefs().audioNoteMicSource

  async function handleToggleAudioRecord() {
    setAudioErr(null)
    setAudioMsg(null)
    if (recordingAudio) {
      setRecordingAudio(false)
      setRecLevel(0)
      try {
        const saved = await stopPrivateAudioNoteRecording(audioTitle)
        if (!saved) {
          setAudioErr('Recording too short or no audio captured.')
          return
        }
        setAudioTitle('')
        await reloadAudioClips()
        setAudioMsg(
          `Saved ${formatAudioDuration(saved.durationMs)} clip (${saved.source === 'phone' ? 'Phone Mic' : 'G2 Glasses Mic'})`
        )
        setTimeout(() => setAudioMsg(null), 3500)
      } catch (err) {
        setAudioErr(err instanceof Error ? err.message : 'Failed to stop recording')
      }
      return
    }
    try {
      recStartRef.current = Date.now()
      setRecElapsedMs(0)
      setRecLevel(0)
      await startPrivateAudioNoteRecording(micSource, (rms) => {
        setRecLevel(Math.min(100, Math.round(rms * 420)))
      })
      setRecordingAudio(true)
    } catch (err) {
      setRecordingAudio(false)
      setAudioErr(err instanceof Error ? err.message : 'Microphone open failed')
    }
  }

  async function handleDeleteAudioClip(id: string) {
    await deletePrivateAudioNote(id)
    await reloadAudioClips()
  }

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

      {/* Private Live Audio Voice Notes (Raw Audio, Zero Transcription, Glasses vs Phone A/B) */}
      {PRIVATE_AUDIO_NOTES_ENABLED && (
      <div className="rounded-xl border border-white/20 bg-black/25 p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-normal-subtitle">Private Audio Voice Notes</div>
            <div className="text-[11px] text-text-dim leading-snug">
              Live raw audio recording stored locally on this phone only — no transcription sent anywhere.
            </div>
          </div>
          <Badge>{recordingAudio ? `● REC ${formatAudioDuration(recElapsedMs)}` : `${audioClips.length} clips`}</Badge>
        </div>

        {/* Mic Source A/B Comparison Toggle */}
        <div className="flex items-center justify-between gap-2 rounded border border-black/15 bg-black/5 px-2.5 py-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold">Recording Mic (A/B Compare)</div>
            <div className="text-[11px] text-text-dim leading-snug">
              {micSource === 'phone'
                ? 'Phone Mic active — compare clarity against G2 Glasses.'
                : 'G2 Glasses Mic active — hands-free 16 kHz BLE audio.'}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant={micSource === 'glasses' ? 'secondary' : 'ghost'}
              size="sm"
              disabled={recordingAudio}
              onClick={() => updateHubPrefs({ audioNoteMicSource: 'glasses' })}
            >
              G2 Glasses
            </Button>
            <Button
              variant={micSource === 'phone' ? 'secondary' : 'ghost'}
              size="sm"
              disabled={recordingAudio}
              onClick={() => updateHubPrefs({ audioNoteMicSource: 'phone' })}
            >
              Phone Mic
            </Button>
          </div>
        </div>

        <input
          type="text"
          value={audioTitle}
          disabled={recordingAudio}
          onChange={(e) => setAudioTitle(e.target.value)}
          placeholder="Optional clip label (e.g. G2 test vs Phone test)…"
          className="w-full rounded border border-black/25 bg-white px-2.5 py-2 text-xs text-black placeholder:text-neutral-600"
        />

        {recordingAudio && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-emerald-400">
              <span>● Recording via {micSource === 'phone' ? 'Phone Mic' : 'G2 Glasses Mic'}</span>
              <span>{formatAudioDuration(recElapsedMs)}</span>
            </div>
            <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${Math.max(4, recLevel)}%` }}
              />
            </div>
          </div>
        )}

        <Button
          variant="secondary"
          size="default"
          className={`w-full min-h-[46px] font-bold ${
            recordingAudio ? 'border border-red-500/50 bg-red-600/20 text-red-500' : ''
          }`}
          onClick={() => void handleToggleAudioRecord()}
        >
          {recordingAudio
            ? `■ Stop & Save (${formatAudioDuration(recElapsedMs)})`
            : `● Record Audio Note (${micSource === 'phone' ? 'Phone Mic' : 'G2 Glasses'})`}
        </Button>

        {audioErr && <div className="text-xs text-red-400">{audioErr}</div>}
        {audioMsg && <div className="text-xs text-emerald-500 font-medium">{audioMsg}</div>}

        {audioClips.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-black/10">
            {audioClips.map((clip) => (
              <div
                key={clip.id}
                className="rounded border border-white/15 bg-black/30 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{clip.title}</div>
                    <div className="text-[11px] text-text-dim font-mono">
                      {formatAudioDuration(clip.durationMs)} · {Math.round(clip.sizeBytes / 1024)} KB WAV
                    </div>
                  </div>
                  <Badge>{clip.source === 'phone' ? 'PHONE MIC' : 'G2 GLASSES'}</Badge>
                </div>
                {clipUrls[clip.id] && (
                  <audio
                    controls
                    preload="metadata"
                    src={clipUrls[clip.id]}
                    className="w-full h-9"
                  />
                )}
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="highlight"
                    size="sm"
                    onClick={() => void sharePrivateAudioNote(clip)}
                  >
                    Share / Save .wav
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleDeleteAudioClip(clip.id)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      <MdAutoSaveBar
        source="notes"
        description="Automatically saves new voice or typed notes as .md files you can open, copy, share, or save to Files."
        onOpenFiles={onOpenMdFiles ? (src) => onOpenMdFiles(src) : undefined}
      />

      <form onSubmit={(e) => void handleAdd(e)} className="rounded border border-black/15 bg-black/5 p-3 space-y-2">
        <div className="text-normal-subtitle">Add Note</div>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject (e.g. Shopping, Ideas)"
          className="w-full rounded border border-black/25 bg-white px-2.5 py-2 text-xs text-black placeholder:text-neutral-600"
        />
        <textarea
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a note..."
          className="w-full rounded border border-black/25 bg-white px-2.5 py-2 text-xs text-black placeholder:text-neutral-600"
        />
        <div className="flex justify-end">
          <Button type="submit" variant="secondary" size="sm" disabled={saving || !body.trim()}>
            {saving ? 'Saving…' : '+ Save Note'}
          </Button>
        </div>
      </form>

      <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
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
                className="rounded border border-black/15 bg-white px-3 py-2.5 space-y-2"
              >
                <div className="text-xs font-bold truncate">{n.subject || 'Note'}</div>
                <div className="text-xs text-text-dim whitespace-pre-wrap leading-snug">
                  {n.body}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-black/10">
                  <Button
                    variant="highlight"
                    size="sm"
                    onClick={() => {
                      const saved = saveNoteAsMd({ id: n.id, subject: n.subject, body: n.body, ts: n.ts })
                      void shareMdFile(saved)
                    }}
                  >
                    Share / Save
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
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

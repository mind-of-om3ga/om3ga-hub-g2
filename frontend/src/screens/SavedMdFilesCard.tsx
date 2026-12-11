import { useEffect, useState } from 'react'
import { Badge, Button } from 'even-toolkit/web'
import {
  MD_SOURCE_META,
  subscribeMdFiles,
  getSavedMdFiles,
  getMdAutoSavePrefs,
  toggleMdAutoSave,
  deleteMdFile,
  clearMdFiles,
  copyMdText,
  downloadMdFile,
  shareMdFile,
  type MdFileSource,
  type SavedMdFile,
} from '../mdFilesClient'

const ALL_SOURCES: MdFileSource[] = ['clearvoice', 'notes', 'ai', 'copilot']

function formatWhen(ts: number): string {
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function HomeSavedFilesBadge() {
  const [count, setCount] = useState(() => getSavedMdFiles().length)
  useEffect(() => subscribeMdFiles(() => setCount(getSavedMdFiles().length)), [])
  return (
    <div className="flex flex-wrap items-center gap-2 mt-1">
      <Badge>{count === 1 ? '1 .md file' : `${count} .md files`}</Badge>
    </div>
  )
}

export function MdAutoSaveBar({
  source,
  description,
  onOpenFiles,
  extraAction,
}: {
  source: MdFileSource
  description: string
  onOpenFiles?: (src: MdFileSource) => void
  extraAction?: { label: string; disabled?: boolean; onClick: () => void }
}) {
  const [, setTick] = useState(0)
  useEffect(() => subscribeMdFiles(() => setTick((n) => n + 1)), [])
  const enabled = getMdAutoSavePrefs()[source]
  const count = getSavedMdFiles(source).length

  return (
    <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[15px] font-bold">Auto-Save .md Files</div>
          <div className="text-[12px] text-text-dim leading-snug mt-0.5">
            {description}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`Toggle Auto-Save .md for ${MD_SOURCE_META[source].label}`}
          onClick={() => toggleMdAutoSave(source)}
          className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors ${
            enabled
              ? 'bg-emerald-500 border-emerald-400'
              : 'bg-black/25 border-black/20'
          }`}
        >
          <span
            className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
              enabled ? 'translate-x-7' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {extraAction && (
          <Button
            variant="secondary"
            size="sm"
            disabled={extraAction.disabled}
            onClick={extraAction.onClick}
          >
            {extraAction.label}
          </Button>
        )}
        {onOpenFiles && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenFiles(source)}
          >
            View Saved .md ({count}) ›
          </Button>
        )}
      </div>
    </div>
  )
}

export function SavedMdFilesCard({
  initialFilter = 'all',
  initialOpenFileId = null,
}: {
  initialFilter?: MdFileSource | 'all'
  initialOpenFileId?: string | null
}) {
  const [filter, setFilter] = useState<MdFileSource | 'all'>(initialFilter)
  const [files, setFiles] = useState<SavedMdFile[]>(() => getSavedMdFiles())
  const [prefs, setPrefs] = useState(() => getMdAutoSavePrefs())
  const [selectedId, setSelectedId] = useState<string | null>(initialOpenFileId)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => {
    setFilter(initialFilter)
  }, [initialFilter])

  useEffect(() => {
    if (initialOpenFileId) setSelectedId(initialOpenFileId)
  }, [initialOpenFileId])

  useEffect(() => {
    return subscribeMdFiles(() => {
      setFiles(getSavedMdFiles())
      setPrefs(getMdAutoSavePrefs())
    })
  }, [])

  function flash(msg: string) {
    if (!msg) return
    setStatusMsg(msg)
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 3200)
  }

  async function handleShare(file: SavedMdFile) {
    const res = await shareMdFile(file)
    if (res.message) flash(res.message)
  }

  async function handleCopy(file: SavedMdFile) {
    const ok = await copyMdText(file.content)
    if (ok) {
      setCopiedId(file.id)
      flash('Copied Markdown to clipboard')
      setTimeout(() => setCopiedId((cur) => (cur === file.id ? null : cur)), 2200)
    } else {
      flash('Copy failed — select text below to copy manually')
    }
  }

  function handleDownload(file: SavedMdFile) {
    const ok = downloadMdFile(file)
    flash(ok ? `Downloaded ${file.filename}` : 'Download blocked — tap Share / Save to Files or Copy')
  }

  function handleDelete(id: string) {
    deleteMdFile(id)
    if (selectedId === id) setSelectedId(null)
    flash('Deleted .md file')
  }

  const visibleFiles = filter === 'all' ? files : files.filter((f) => f.source === filter)
  const activeFile = selectedId ? files.find((f) => f.id === selectedId) ?? null : null

  if (activeFile) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSelectedId(null)}
          >
            ‹ Back to Files
          </Button>
          <Badge>{MD_SOURCE_META[activeFile.source].short}</Badge>
        </div>

        <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 space-y-3">
          <div className="space-y-0.5">
            <div className="text-[17px] font-bold leading-snug break-words">
              {activeFile.title}
            </div>
            <div className="text-[11px] font-mono text-text-dim break-all">
              {activeFile.filename} · {formatWhen(activeFile.updatedAt)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="highlight"
              size="default"
              className="min-h-[46px] font-bold"
              onClick={() => void handleShare(activeFile)}
            >
              Share / Save to Files
            </Button>
            <Button
              variant="secondary"
              size="default"
              className="min-h-[46px] font-semibold"
              onClick={() => void handleCopy(activeFile)}
            >
              {copiedId === activeFile.id ? '✓ Copied' : 'Copy Text'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleDownload(activeFile)}
            >
              Download .md
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => handleDelete(activeFile.id)}
            >
              Delete File
            </Button>
          </div>

          {statusMsg && (
            <div className="text-[12px] font-semibold text-emerald-700">
              {statusMsg}
            </div>
          )}

          <div className="text-[11px] text-text-dim leading-snug">
            Tap <strong>Share / Save to Files</strong> to AirDrop, Save to Files, Text, or Email this <span className="font-mono">.md</span> file directly from your phone.
          </div>

          <pre className="w-full max-h-[55vh] overflow-auto rounded-lg border border-black/15 bg-white/80 p-3 text-[12px] font-mono leading-relaxed text-black whitespace-pre-wrap break-words select-text">
            {activeFile.content}
          </pre>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Per-App Auto-Save Controls */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 space-y-2.5">
        <div>
          <div className="text-[16px] font-bold">Auto-Save .md by App</div>
          <div className="text-[12px] text-text-dim leading-snug mt-0.5">
            Turn on any app below to automatically save finished sessions as accessible Markdown (.md) files right on your phone.
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {ALL_SOURCES.map((src) => {
            const on = prefs[src]
            return (
              <button
                key={src}
                type="button"
                onClick={() => toggleMdAutoSave(src)}
                className="flex items-center justify-between gap-2 rounded-lg border border-black/15 bg-white/75 px-3 py-2 text-left transition-colors active:bg-black/10"
              >
                <span className="text-[13px] font-semibold truncate">
                  {MD_SOURCE_META[src].short}
                </span>
                <span
                  className="text-[12px] font-bold shrink-0"
                  style={{ color: on ? '#16a34a' : '#dc2626' }}
                >
                  {on ? 'On' : 'Off'}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant={filter === 'all' ? 'highlight' : 'ghost'}
          size="sm"
          onClick={() => { setFilter('all'); setConfirmClear(false) }}
        >
          All ({files.length})
        </Button>
        {ALL_SOURCES.map((src) => {
          const c = files.filter((f) => f.source === src).length
          return (
            <Button
              key={src}
              variant={filter === src ? 'highlight' : 'ghost'}
              size="sm"
              onClick={() => { setFilter(src); setConfirmClear(false) }}
            >
              {MD_SOURCE_META[src].short} ({c})
            </Button>
          )
        })}
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[12px] font-semibold text-emerald-800">
          {statusMsg}
        </div>
      )}

      {/* Saved Files List */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[16px] font-bold">
            {filter === 'all' ? 'Saved .md Files' : `${MD_SOURCE_META[filter].label} Files`} ({visibleFiles.length})
          </div>
          {visibleFiles.length > 0 && (
            confirmClear ? (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    clearMdFiles(filter === 'all' ? undefined : filter)
                    setConfirmClear(false)
                    flash('Cleared files')
                  }}
                >
                  Confirm Clear
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmClear(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)}>
                Clear All
              </Button>
            )
          )}
        </div>

        {visibleFiles.length === 0 ? (
          <div className="text-[13px] text-text-dim leading-relaxed py-2">
            No saved <span className="font-mono">.md</span> files here yet. Turn on <strong>Auto-Save .md</strong> above (or tap <strong>Save .md</strong> inside Clear Voice, Voice Notes, AI Chat, or Language Co-Pilot) and your files will appear here ready to open, copy, share, or AirDrop.
          </div>
        ) : (
          <div className="space-y-2">
            {visibleFiles.map((file) => {
              const preview = file.content
                .split('\n')
                .map((l) => l.trim())
                .filter((l) => l && !l.startsWith('#') && !l.startsWith('- **') && l !== '---')
                .slice(0, 2)
                .join(' ')
              return (
                <div
                  key={file.id}
                  className="rounded-lg border border-black/15 bg-white/75 p-3 space-y-2"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(file.id)}
                    className="w-full text-left space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[14px] font-bold truncate">{file.title}</div>
                      <Badge>{MD_SOURCE_META[file.source].short}</Badge>
                    </div>
                    <div className="text-[11px] font-mono text-text-dim truncate">
                      {file.filename} · {formatWhen(file.updatedAt)}
                    </div>
                    {preview && (
                      <div className="text-[12px] text-text-dim line-clamp-2 leading-snug">
                        {preview}
                      </div>
                    )}
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-black/10">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedId(file.id)}
                    >
                      Open
                    </Button>
                    <Button
                      variant="highlight"
                      size="sm"
                      onClick={() => void handleShare(file)}
                    >
                      Share / Files
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleCopy(file)}
                    >
                      {copiedId === file.id ? '✓ Copied' : 'Copy'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(file.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

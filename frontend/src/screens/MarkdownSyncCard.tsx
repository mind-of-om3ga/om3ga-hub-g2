import { useEffect, useState } from 'react'
import { Badge, Button } from 'even-toolkit/web'
import {
  fetchMarkdownSyncStatus,
  saveMarkdownSyncConfig,
  triggerMarkdownSyncNow,
  type MaybeMarkdownSyncStatus,
} from '../markdownSyncClient'

function formatLastSync(ts: number): string {
  if (!ts) return 'Never'
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  const rel =
    diffSec < 10
      ? 'just now'
      : diffSec < 60
        ? `${diffSec}s ago`
        : diffSec < 3600
          ? `${Math.floor(diffSec / 60)}m ago`
          : diffSec < 86400
            ? `${Math.floor(diffSec / 3600)}h ago`
            : `${Math.floor(diffSec / 86400)}d ago`
  const stamp = new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  return `${stamp} (${rel})`
}

export function MarkdownSyncCard() {
  const [st, setSt] = useState<MaybeMarkdownSyncStatus>(null)
  const [dirInput, setDirInput] = useState('~/OM3GA-Markdown')
  const [busy, setBusy] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')
  const [, setClockTick] = useState(0)

  useEffect(() => {
    let alive = true
    const load = async (syncInput: boolean) => {
      const cur = await fetchMarkdownSyncStatus()
      if (!alive || !cur) return
      setSt(cur)
      if (syncInput) setDirInput(cur.exportDir)
    }
    void load(true)
    const iv = setInterval(() => {
      setClockTick((n) => n + 1)
      void load(false)
    }, 15000)
    return () => {
      alive = false
      clearInterval(iv)
    }
  }, [])

  async function handleToggle() {
    if (!st) return
    setBusy(true)
    const next = await saveMarkdownSyncConfig({ enabled: !st.enabled })
    if (next) setSt(next)
    setBusy(false)
  }

  async function handleSaveDir() {
    setBusy(true)
    const next = await saveMarkdownSyncConfig({ exportDir: dirInput })
    if (next) {
      setSt(next)
      setSavedMsg('Saved & synced')
      setTimeout(() => setSavedMsg(''), 2500)
    }
    setBusy(false)
  }

  async function handleSyncNow() {
    setBusy(true)
    const next = await triggerMarkdownSyncNow()
    if (next) {
      setSt(next)
      setSavedMsg('Exported all .md files')
      setTimeout(() => setSavedMsg(''), 2500)
    }
    setBusy(false)
  }

  return (
    <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-normal-subtitle">Markdown Folder Sync</div>
          <div className="text-[11px] text-text-dim">
            Auto-exports Voice Notes &amp; saved Grok chats as clean .md files on your Personal Companion Bridge
          </div>
        </div>
        <Badge>{st ? (st.enabled ? 'AUTO-SYNC ON' : 'PAUSED') : 'COMPANION BRIDGE'}</Badge>
      </div>

      {st ? (
        <>
          <div className="flex items-center justify-between rounded border border-white/10 px-2.5 py-1.5 text-xs">
            <div className="space-y-0.5">
              <div>
                Exported: <strong>{st.notesCount}</strong> Notes · <strong>{st.grokCount}</strong> Grok Chats
              </div>
              <div className="text-[11px] text-text-dim">
                Last synced: {formatLastSync(st.lastSyncAt)}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void handleSyncNow()}>
                ↻ Sync Now
              </Button>
              <Button
                variant={st.enabled ? 'secondary' : 'ghost'}
                size="sm"
                disabled={busy}
                onClick={() => void handleToggle()}
              >
                {st.enabled ? 'ON' : 'OFF'}
              </Button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] text-text-dim">Target Folder on Bridge Host (Linux / Mac):</label>
            <div className="flex gap-1.5">
              <input
                className="flex-1 rounded border border-black/25 bg-white px-2.5 py-1.5 text-xs font-mono text-black placeholder:text-neutral-600"
                value={dirInput}
                onChange={(e) => setDirInput(e.target.value)}
                placeholder="~/OM3GA-Markdown"
              />
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => void handleSaveDir()}>
                Save Path
              </Button>
            </div>
            <div className="text-[11px] font-mono text-text-dim">
              Resolved: {st.resolvedDir} {savedMsg ? `· ✓ ${savedMsg}` : ''}
            </div>
          </div>
        </>
      ) : (
        <div className="text-xs text-text-dim">
          Connect your Personal Companion Bridge (Slot 2) to automatically mirror Notes and Grok sessions to local Markdown files.
        </div>
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Badge, Button, Input, StatusDot, Divider, Kbd } from 'even-toolkit/web'
import { storageGet, storageSet, storageRemove } from 'even-toolkit/storage'
import { store, useAppState } from '../store'
import { OM3GA_CONFIG } from '../om3gaConfig'
import { bootstrap, bootstrapCompanion, checkHealth, deleteSession } from '../api'
import { redeemInviteCode } from '../inviteClient'

const LS_URL = 'cc-g2.backendUrl'
const LS_TOK = 'cc-g2.token'
const LS_COMP_URL = 'cc-g2.companionUrl'
const LS_COMP_TOK = 'cc-g2.companionToken'

const DEMO_TERMINAL_LINES = [
  '$ claude "audit G2 glasses nav latency"',
  '● Reading src/glass/screens/main.ts…',
  '● Profiling frame flush interval (18ms)',
  '✓ Fixed stale queue retry in audio.ts',
  '✓ Running npx tsc -b … 0 errors',
  '● Ready for voice follow-up on glasses',
]

async function safeGet(key: string): Promise<string> {
  try { return await storageGet<string>(key, '') }
  catch { return '' }
}
async function safeSet(key: string, value: string): Promise<void> {
  try { await storageSet(key, value) } catch { /* sandboxed */ }
}
async function safeRemove(key: string): Promise<void> {
  try { await storageRemove(key) } catch { /* sandboxed */ }
}

function maskToken(tok: string | null): string {
  if (!tok) return ''
  if (tok.length <= 10) return tok
  return tok.slice(0, 4) + '…' + tok.slice(-4)
}

function shortHost(url: string | null): string {
  if (!url) return ''
  try {
    return new URL(url).host
  } catch {
    return url.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  }
}

function timeAgo(ts: number): string {
  const sec = Math.floor((Date.now() - ts) / 1000)
  if (sec < 60) return 'just now'
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`
  return `${Math.floor(sec / 86400)}d ago`
}

// #8: Human-readable glasses state for companion pane.
function glassesState(mode: string, activeBusy: boolean): { label: string; color: string } | null {
  switch (mode) {
    case 'recording-new': return { label: '● Recording (new session)', color: 'text-negative' }
    case 'recording-turn': return { label: '● Recording (follow-up)', color: 'text-negative' }
    case 'transcribing': return { label: '◐ Transcribing…', color: 'text-warning' }
    case 'picking-project': return { label: 'Picking project…', color: 'text-text' }
    case 'confirming-transcript': return { label: 'Confirming voice…', color: 'text-text' }
    case 'answering': return { label: 'Claude asked a question', color: 'text-warning' }
    default:
      if (activeBusy) return { label: '◐ Claude is working…', color: 'text-warning' }
      return null
  }
}

interface DiagnoseResult {
  url: string; ok: boolean; status?: number; bodySnippet?: string; error?: string; timeMs: number
}

function describeFetchError(err: unknown): string {
  if (err instanceof Error) {
    const name = err.name && err.name !== 'Error' ? `${err.name}: ` : ''
    return `${name}${err.message || String(err)}`
  }
  return String(err)
}

async function runDiagnose(backendUrl: string): Promise<DiagnoseResult> {
  const target = backendUrl.replace(/\/$/, '') + '/api/ping'
  const start = Date.now()
  try {
    const res = await fetch(target, { method: 'GET' })
    const body = await res.text().catch(() => '')
    return { url: target, ok: res.ok, status: res.status, bodySnippet: body.slice(0, 120), timeMs: Date.now() - start }
  } catch (err) {
    return { url: target, ok: false, error: describeFetchError(err), timeMs: Date.now() - start }
  }
}

export function Connect() {
  const state = useAppState()
  const [urlInput, setUrlInput] = useState('')
  const [tokenInput, setTokenInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [diagnose, setDiagnose] = useState<DiagnoseResult | null>(null)
  const [showSetup, setShowSetup] = useState(false)
  const [inviteCode, setInviteCode] = useState('')
  const [inviteBusy, setInviteBusy] = useState(false)
  const [inviteMsg, setInviteMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [compUrlInput, setCompUrlInput] = useState('')
  const [compTokInput, setCompTokInput] = useState('')
  const [savingComp, setSavingComp] = useState(false)
  const [compDiagnose, setCompDiagnose] = useState<DiagnoseResult | null>(null)
  const [showCompSetup, setShowCompSetup] = useState(false)

  useEffect(() => {
    void (async () => {
      const params = new URLSearchParams(window.location.search)
      const qsUrl = params.get('backend')
      const qsTok = params.get('token')
      if (qsUrl && qsTok) {
        setUrlInput(qsUrl)
        setTokenInput(qsTok)
        await Promise.all([safeSet(LS_URL, qsUrl), safeSet(LS_TOK, qsTok)])
        store.setCredentials(qsUrl, qsTok)
        window.history.replaceState({}, '', window.location.pathname)
        await checkAndBoot(qsUrl, qsTok)
        return
      }
      const [savedUrl, savedTok] = await Promise.all([safeGet(LS_URL), safeGet(LS_TOK)])
      if (savedUrl) setUrlInput(savedUrl)
      else setUrlInput('https://api.om3ga.ai')
      if (savedTok) setTokenInput(savedTok)
      if (savedUrl && savedTok) {
        store.setCredentials(savedUrl, savedTok)
        await checkAndBoot(savedUrl, savedTok)
      } else if (import.meta.env.DEV) {
        try {
          const r = await fetch('/__sim_local_auth')
          const j = (await r.json()) as { backendUrl?: string; token?: string }
          if (j?.backendUrl && j?.token) {
            setUrlInput(j.backendUrl)
            setTokenInput(j.token)
            await Promise.all([safeSet(LS_URL, j.backendUrl), safeSet(LS_TOK, j.token)])
            store.setCredentials(j.backendUrl, j.token)
            await checkAndBoot(j.backendUrl, j.token)
            return
          }
        } catch {}
        setShowSetup(true)
      } else {
        setShowSetup(true)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    void (async () => {
      const [savedCompUrl, savedCompTok] = await Promise.all([safeGet(LS_COMP_URL), safeGet(LS_COMP_TOK)])
      if (savedCompUrl) setCompUrlInput(savedCompUrl)
      if (savedCompTok) setCompTokInput(savedCompTok)
      if (savedCompUrl && savedCompTok) {
        store.setCompanionCredentials(savedCompUrl, savedCompTok)
        await checkAndBootCompanion(savedCompUrl, savedCompTok)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function checkAndBootCompanion(url: string, token: string) {
    const result = await checkHealth(url, token)
    if (result.ok) {
      store.setCompanionConnection('ok')
      setCompDiagnose(null)
      setShowCompSetup(false)
      await bootstrapCompanion()
    } else {
      const reason = result.failedUrl
        ? `${result.reason} (url: ${result.failedUrl})`
        : (result.reason ?? 'companion bridge health check failed')
      store.setCompanionConnection('error', reason)
      setShowCompSetup(true)
      const diag = await runDiagnose(url)
      setCompDiagnose(diag)
    }
  }

  async function onSaveCompanion() {
    const url = compUrlInput.trim().replace(/\/+$/, '')
    const token = compTokInput.trim()
    if (!url || !token) return
    setSavingComp(true)
    try {
      await Promise.all([safeSet(LS_COMP_URL, url), safeSet(LS_COMP_TOK, token)])
      store.setCompanionCredentials(url, token)
      await checkAndBootCompanion(url, token)
    } finally {
      setSavingComp(false)
    }
  }

  async function onDisconnectCompanion() {
    await Promise.all([safeRemove(LS_COMP_URL), safeRemove(LS_COMP_TOK)])
    store.clearCompanionCredentials()
    setCompUrlInput('')
    setCompTokInput('')
    setCompDiagnose(null)
    setShowCompSetup(false)
    await bootstrapCompanion()
  }

  async function onDiagnoseCompanion() {
    const url = (compUrlInput || state.companionUrl || '').trim()
    if (!url) return
    setCompDiagnose(null)
    const r = await runDiagnose(url)
    setCompDiagnose(r)
  }

  async function checkAndBoot(url: string, token: string) {
    const result = await checkHealth(url, token)
    if (result.ok) {
      store.setHostedMode(Boolean(result.hostedMode))
      store.setConnection('ok')
      setDiagnose(null)
      setShowSetup(false)
      await bootstrap()
    } else {
      const reason = result.failedUrl
        ? `${result.reason} (url: ${result.failedUrl})`
        : (result.reason ?? 'health check failed')
      store.setConnection('error', reason)
      setShowSetup(true)
      const diag = await runDiagnose(url)
      setDiagnose(diag)
    }
  }

  useEffect(() => {
    if (state.backendUrl) setUrlInput(state.backendUrl)
    if (state.token) setTokenInput(state.token)
    if (state.backendUrl && state.token && state.connection === 'ok') {
      setShowSetup(false)
    }
  }, [state.backendUrl, state.token, state.connection])

  async function onRedeemInvite() {
    if (!inviteCode.trim() || inviteBusy) return
    setInviteBusy(true)
    setInviteMsg(null)
    try {
      const r = await redeemInviteCode(inviteCode)
      if (r.ok) {
        setInviteCode('')
        setInviteMsg({ ok: true, text: `Activated for ${r.label || 'Beta Tester'}!` })
        setShowSetup(false)
      } else {
        setInviteMsg({ ok: false, text: r.error || 'Invite activation failed.' })
      }
    } finally {
      setInviteBusy(false)
    }
  }

  async function onSave() {
    const url = urlInput.trim().replace(/\/$/, '')
    const token = tokenInput.trim()
    if (!url || !token) return
    setSaving(true)
    try {
      await Promise.all([safeSet(LS_URL, url), safeSet(LS_TOK, token)])
      store.setCredentials(url, token)
      await checkAndBoot(url, token)
    } finally {
      setSaving(false)
    }
  }

  async function onLogout() {
    await Promise.all([safeRemove(LS_URL), safeRemove(LS_TOK)])
    store.clearCredentials()
    setUrlInput('')
    setTokenInput('')
    setDiagnose(null)
    setShowSetup(true)
  }

  async function onDiagnose() {
    const url = (urlInput || state.backendUrl || '').trim()
    if (!url) return
    setDiagnose(null)
    const r = await runDiagnose(url)
    setDiagnose(r)
  }

  const configured = Boolean(state.backendUrl && state.token)
  const connected = state.connection === 'ok'
  const activeBusy = state.activeTranscript.length > 0 &&
    state.activeTranscript[state.activeTranscript.length - 1]?.kind !== 'result'
  const gs = glassesState(state.mode, activeBusy)
  const hostLabel = shortHost(state.backendUrl)
  const compConfigured = Boolean(state.companionUrl && state.companionToken)
  const compConnected = state.companionConnection === 'ok'
  const compHostLabel = shortHost(state.companionUrl)
  const usingPrimaryAsCompanion = !compConfigured && connected && !state.hostedMode

  return (
    <div className="space-y-3">
    <div className="rounded border border-white/15 bg-black/20 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-normal-subtitle">Server Connection</div>
          <div className="flex items-center gap-2 mt-0.5 min-w-0">
            <span className="shrink-0 inline-flex items-center">
              <StatusDot connected={connected} />
            </span>
            <span className="text-xs text-text-dim truncate">
              {connected
                ? `${hostLabel || 'Connected'}${state.hostedMode ? (OM3GA_CONFIG.hostedReleaseStage === 'beta' ? ' · Hosted Beta' : ' · Hosted') : ''}`
                : configured
                  ? `Disconnected (${hostLabel})`
                  : 'Not configured'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {configured && <Badge>{maskToken(state.token)}</Badge>}
          <Button variant="secondary" size="sm" onClick={() => setShowSetup(!showSetup)}>
            {showSetup ? 'Hide Setup' : 'Server Setup'}
          </Button>
        </div>
      </div>

      {gs && (
        <div className={`rounded bg-surface px-3 py-1.5 ${gs.color} text-normal-subtitle`}>
          {gs.label}
        </div>
      )}

      {state.connectionError && (
        <div className="rounded bg-negative/10 px-3 py-2">
          <div className="text-normal-detail text-negative break-words">{state.connectionError}</div>
        </div>
      )}

      {showSetup && (
        <div className="space-y-2.5 rounded bg-surface p-3">
          <div className="space-y-1.5 border-b border-black/10 pb-2.5">
            <label className="text-normal-detail text-text-dim">Quick Activate (Beta Invite Code)</label>
            <div className="flex gap-2">
              <Input
                type="text"
                placeholder="OM3GA-XXXXXX"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              />
              <Button
                variant="highlight"
                onClick={() => void onRedeemInvite()}
                disabled={inviteBusy || !inviteCode.trim()}
              >
                {inviteBusy ? 'Activating…' : 'Activate'}
              </Button>
            </div>
            {inviteMsg && (
              <div className={`text-xs ${inviteMsg.ok ? 'text-positive' : 'text-negative'}`}>
                {inviteMsg.text}
              </div>
            )}
          </div>
          <div className="space-y-1">
            <label className="text-normal-detail text-text-dim">Backend URL (Manual / Self-Hosted)</label>
            <Input type="url" placeholder="https://api.om3ga.ai" value={urlInput} onChange={(e) => setUrlInput(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-normal-detail text-text-dim">Bearer token</label>
            <Input type="password" placeholder="om3ga_... bearer token" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onSave} disabled={saving || !urlInput || !tokenInput}>
              {configured ? 'Reconnect' : 'Connect'}
            </Button>
            <Button variant="secondary" onClick={() => void onDiagnose()} disabled={!urlInput && !state.backendUrl}>Diagnose</Button>
            {configured && <Button variant="secondary" onClick={() => void onLogout()}>Logout</Button>}
          </div>
          {diagnose && (
            <div className="text-normal-detail space-y-1">
              <div className="text-text-dim break-words">GET {diagnose.url}</div>
              {diagnose.ok
                ? <div className="text-positive">OK {diagnose.status} · {diagnose.timeMs}ms</div>
                : <div className="text-negative break-words">FAIL {diagnose.error ?? `HTTP ${diagnose.status}`} · {diagnose.timeMs}ms</div>}
              {diagnose.bodySnippet && <div className="text-text-dim break-words font-mono text-xs">{diagnose.bodySnippet}</div>}
            </div>
          )}
        </div>
      )}
    </div>

    <div className="rounded border border-white/15 bg-black/20 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-normal-subtitle">Personal Companion Bridge</div>
          <div className="flex items-center gap-2 mt-0.5 min-w-0">
            <span className="shrink-0 inline-flex items-center">
              <StatusDot connected={compConnected || usingPrimaryAsCompanion} />
            </span>
            <span className="text-xs text-text-dim truncate">
              {compConnected
                ? `${compHostLabel || 'Connected'} · Slot 2 Active`
                : compConfigured
                  ? `Disconnected (${compHostLabel})`
                  : usingPrimaryAsCompanion
                    ? `Using primary server (${hostLabel})`
                    : 'Optional · SMS/Calls Relay (iOS/Android), Terminals & Email'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {compConfigured && <Badge>{maskToken(state.companionToken)}</Badge>}
          <Button variant="secondary" size="sm" onClick={() => setShowCompSetup(!showCompSetup)}>
            {showCompSetup ? 'Hide Bridge' : 'Bridge Setup'}
          </Button>
        </div>
      </div>

      {state.companionError && (
        <div className="rounded bg-negative/10 px-3 py-2">
          <div className="text-normal-detail text-negative break-words">{state.companionError}</div>
        </div>
      )}

      {showCompSetup && (
        <div className="space-y-2 rounded bg-surface p-3">
          <div className="text-xs text-text-dim leading-snug">
            Keep Server Connection above on <strong>https://api.om3ga.ai</strong> for Cloud apps. Optionally add your own Mac/PC HTTPS bridge here (via Tailscale Serve or Cloudflare Tunnel) for iPhone/Android SMS &amp; Calls, Terminals, Email, and Desktop Media.
          </div>
          <div className="space-y-1">
            <label className="text-normal-detail text-text-dim">Companion Bridge URL (HTTPS)</label>
            <Input type="url" placeholder="https://your-computer.tailnet.ts.net" value={compUrlInput} onChange={(e) => setCompUrlInput(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-normal-detail text-text-dim">Companion Bearer token</label>
            <Input type="password" placeholder="Bearer token from ~/.cc-g2/config.json" value={compTokInput} onChange={(e) => setCompTokInput(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onSaveCompanion} disabled={savingComp || !compUrlInput || !compTokInput}>
              {compConfigured ? 'Reconnect Bridge' : 'Connect Bridge'}
            </Button>
            <Button variant="secondary" onClick={() => void onDiagnoseCompanion()} disabled={!compUrlInput && !state.companionUrl}>Diagnose</Button>
            {compConfigured && <Button variant="secondary" onClick={() => void onDisconnectCompanion()}>Disconnect</Button>}
          </div>
          {compDiagnose && (
            <div className="text-normal-detail space-y-1">
              <div className="text-text-dim break-words">GET {compDiagnose.url}</div>
              {compDiagnose.ok
                ? <div className="text-positive">OK {compDiagnose.status} · {compDiagnose.timeMs}ms</div>
                : <div className="text-negative break-words">FAIL {compDiagnose.error ?? `HTTP ${compDiagnose.status}`} · {compDiagnose.timeMs}ms</div>}
              {compDiagnose.bodySnippet && <div className="text-text-dim break-words font-mono text-xs">{compDiagnose.bodySnippet}</div>}
            </div>
          )}
        </div>
      )}
    </div>
    </div>
  )
}

function TerminalBetaPreview() {
  const [step, setStep] = useState(1)

  useEffect(() => {
    const id = window.setInterval(() => {
      setStep((s) => (s >= DEMO_TERMINAL_LINES.length ? 1 : s + 1))
    }, 1400)
    return () => window.clearInterval(id)
  }, [])

  return (
    <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
      <div className="space-y-0.5">
        <div className="text-normal-subtitle">AI Terminals — Beta Preview</div>
        <div className="text-xs text-text-dim">
          Off by default on hosted accounts. Live voice-to-terminal linking is in private beta.
        </div>
      </div>

      <div className="rounded border border-white/10 bg-black/70 p-3 font-mono text-xs space-y-1 min-h-[126px]">
        <div className="flex items-center justify-between text-[10px] text-text-dim pb-1 border-b border-white/10">
          <span>G2 HUD · TERMINAL DEMO</span>
          <span className="text-positive">● PREVIEW</span>
        </div>
        {DEMO_TERMINAL_LINES.slice(0, step).map((ln, i) => (
          <div key={i} className={ln.startsWith('✓') ? 'text-positive' : ln.startsWith('$') ? 'text-text' : 'text-text-dim'}>
            {ln}
            {i === step - 1 ? ' ▍' : ''}
          </div>
        ))}
      </div>

      <p className="text-xs text-text-dim leading-relaxed">
        {OM3GA_CONFIG.hostedReleaseStage === 'beta' ? (
          <>
            Want to beta test linking your own coding terminal to OM3GA HUB? Contact{' '}
            <a href={`mailto:${OM3GA_CONFIG.betaContactEmail}`} className="underline font-mono">
              {OM3GA_CONFIG.betaContactEmail}
            </a>{' '}
            or open the{' '}
            <a href="https://github.com/mind-of-om3ga/om3ga-hub-g2#readme" target="_blank" rel="noreferrer" className="underline font-mono">
              Master Setup README ↗
            </a>
            .
          </>
        ) : (
          <>
            Need help linking your own coding terminal? See the{' '}
            <a href="https://github.com/mind-of-om3ga/om3ga-hub-g2#readme" target="_blank" rel="noreferrer" className="underline font-mono">
              Master Setup README ↗
            </a>
            .
          </>
        )}
      </p>
    </div>
  )
}

export function TerminalSessionsPanel() {
  const state = useAppState()
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; title: string } | null>(null)

  async function onConfirmDelete() {
    if (!deleteConfirm) return
    try {
      await deleteSession(deleteConfirm.id)
      store.deleteSession(deleteConfirm.id)
    } catch (err) {
      console.error(err)
    }
    setDeleteConfirm(null)
  }

  const companionActive = Boolean(
    state.companionUrl && state.companionToken && state.companionConnection === 'ok'
  )
  if (state.hostedMode && !companionActive) {
    return <TerminalBetaPreview />
  }

  return (
    <div className="space-y-3">
      {/* ── Sessions ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-normal-subtitle">Terminal Sessions</span>
          <span className="text-normal-detail text-text-dim">
            {state.sessions.length}{state.activeSessionId ? ' · 1 active' : ''}
          </span>
        </div>

        {state.sessions.length === 0 ? (
          <div className="rounded bg-surface px-3 py-4 text-center">
            <div className="text-normal-body text-text-dim">no sessions yet</div>
            <div className="text-normal-detail text-text-dim mt-1">
              put on glasses · tap <Kbd>[+]</Kbd> · speak
            </div>
          </div>
        ) : (
          <div className="space-y-1" style={{ maxHeight: '55vh', overflowY: 'auto' }}>
            {[...state.sessions]
              .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
              .map((s) => {
                const isActive = s.id === state.activeSessionId
                return (
                  <div
                    key={s.id}
                    className={
                      'flex items-center gap-2 rounded px-2 py-1.5 ' +
                      (isActive ? 'bg-positive/10 border border-positive/20' : 'bg-surface')
                    }
                  >
                    <div className={'w-1.5 h-1.5 rounded-full shrink-0 ' + (isActive ? 'bg-positive' : s.busy ? 'bg-warning' : 'bg-text-dim/30')} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-normal-body">{s.title}</div>
                      <div className="text-normal-detail text-text-dim">
                        {s.projectName} · {timeAgo(s.lastActiveAt)}
                        {s.busy ? ' · working…' : ''}
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setDeleteConfirm({ id: s.id, title: s.title })}>
                      ×
                    </Button>
                  </div>
                )
              })}
          </div>
        )}
      </div>

      {/* #1: Delete confirmation modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-6">
          <div className="rounded-lg bg-surface p-4 space-y-3 max-w-sm w-full shadow-lg">
            <div className="text-normal-title">Delete session?</div>
            <div className="text-normal-body text-text-dim">
              "{deleteConfirm.title}" will be permanently deleted. This cannot be undone.
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="secondary" onClick={() => setDeleteConfirm(null)}>Cancel</Button>
              <Button onClick={() => void onConfirmDelete()}>Delete</Button>
            </div>
          </div>
        </div>
      )}

      <Divider />

      {/* ── Gesture reference ── */}
      <div className="space-y-1">
        <div className="text-normal-detail text-text-dim font-semibold">Terminal glasses controls</div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-normal-detail text-text-dim">
          <span><Kbd>swipe ↑↓</Kbd> scroll list</span>
          <span><Kbd>tap</Kbd> select / record</span>
          <span><Kbd>2tap</Kbd> delete / cancel</span>
          <span><Kbd>[+]</Kbd> new voice session</span>
          <span><Kbd>tap</Kbd> on active = follow-up</span>
          <span><Kbd>2tap</Kbd> on active = close+delete</span>
        </div>
      </div>
    </div>
  )
}

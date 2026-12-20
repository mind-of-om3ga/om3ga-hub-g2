import 'dotenv/config'
import express, { type Request, type Response, type NextFunction } from 'express'
import { loadConfig, saveSettings, type SettingsUpdate } from './config.ts'
import { bearerAuth, extractToken, verifyAnyToken } from './auth.ts'
import { isHostedMode } from './tenants.ts'
import { redeemInviteHandler } from './invites.ts'
import {
  hubStatusHandler,
  hubWaitlistHandler,
  hubCheckoutHandler,
  hubClaimHandler,
  stripeWebhookHandler,
  billingPortalHandler,
  billingRotateTokenHandler,
  billingStatusHandler,
  billingSearchPlusHandler,
} from './billing.ts'
import { searchHandler } from './search.ts'
import { SseHub } from './events.ts'
import { SessionManager } from './sessions/manager.ts'
import { truncateTranscriptForGlasses } from './sessions/store.ts'
import { transcribeHandler, voiceprintEnrollHandler, voiceprintStatusHandler, voiceprintClearHandler, voiceprintConsentHandler } from './transcribe.ts'
import { startVoiceprintRetentionSweep } from './voiceprintStore.ts'
import { listSms, addIncomingSms, addOutgoingSms, popPendingOutgoingSms, saveContactsMap } from './sms.ts'
import { listCalls, addIncomingCall, dismissCall } from './calls.ts'
import { listNotes, addNote, appendNote, deleteNote } from './notes.ts'
import { getLatestSpanish, spanishTranslateHandler, copilotConverseAudioHandler } from './spanish.ts'
import { attachSonioxRelay } from './sonioxRelay.ts'
import { hostedRateLimitMiddleware, getTenantUsageSnapshot } from './rateLimit.ts'
import { ttsHandler, ttsStatusHandler } from './tts.ts'
import { getMarkdownSyncStatus, updateMarkdownSyncConfig, syncAllMarkdownNow } from './markdownSync.ts'
import { mediaStatusHandler, mediaControlHandler } from './mediaBridge.ts'
import { listContactsDirectory } from './sms.ts'
import { listAllGrokSessionsForSync } from './grokBridge.ts'
import {
  o3StatusHandler,
  o3LatestHandler,
  o3AskHandler,
  o3TargetHandler,
  o3ConnectHandler,
} from './o3Bridge.ts'
import {
  grokStatusHandler,
  grokGetSessionHandler,
  grokDeleteSessionHandler,
  grokAskHandler,
} from './grokBridge.ts'
import {
  emailAccountsHandler,
  emailInboxHandler,
  emailMessageHandler,
  emailReplyHandler,
} from './emailBridge.ts'
import {
  portfolioGetHandler,
  portfolioSaveHandler,
  portfolioMetaHandler,
  portfolioSyncHandler,
  portfolioDeleteHandler, portfolioStatelessSyncHandler,
} from './portfolioBridge.ts'
import {
  uiPrefsGetHandler,
  uiPrefsSaveHandler,
} from './uiPrefsBridge.ts'
import {
  calendarAgendaHandler,
  calendarAddEventHandler,
  calendarDeleteEventHandler,
  calendarSaveSourceHandler,
  calendarDeleteSourceHandler,
} from './calendarBridge.ts'

let cfg = loadConfig()
const sse = new SseHub()
const manager = new SessionManager(cfg, sse)

const app = express()
app.set('etag', false)
app.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  next()
})

const QUIET_PATHS = new Set(['/api/health', '/api/events', '/api/ping', '/api/notes', '/api/sms', '/api/calls', '/api/o3/status', '/api/o3/latest', '/api/o3/connect', '/api/grok/status', '/api/portfolio/sources', '/api/ui-prefs', '/api/calendar/agenda'])

app.use((req, res, next) => {
  if (req.method === 'OPTIONS') return next()
  const start = Date.now()
  const fullPath = (req.originalUrl ?? req.url).split('?')[0]
  res.on('finish', () => {
    const status = res.statusCode
    if (QUIET_PATHS.has(fullPath!) && status < 400) return
    const ms = Date.now() - start
    const ts = new Date().toISOString().slice(11, 19)
    console.log(`${ts} ${req.method.padEnd(6)} ${status} ${ms}ms ${fullPath}`)
  })
  next()
})

app.use((req, res, next) => {
  const origin = req.headers.origin
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*')
  }
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
  res.setHeader('Access-Control-Expose-Headers', 'Content-Type')
  res.setHeader('Access-Control-Max-Age', '86400')
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  next()
})

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'cc-g2-backend', hostedMode: isHostedMode() })
})
app.get('/api/ping', (_req, res) => {
  res.type('text/plain').send('pong')
})

// -------- Self-Serve Hosted Signup, Waitlist & Stripe Billing (#10) --------
app.post('/api/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => { void stripeWebhookHandler(req, res) })
app.get('/api/public/hub/status', hubStatusHandler)
app.post('/api/public/hub/waitlist', express.json({ limit: '64kb' }), hubWaitlistHandler)
app.post('/api/public/hub/checkout', express.json({ limit: '64kb' }), (req, res) => { void hubCheckoutHandler(req, res) })
app.get('/api/public/hub/claim', (req, res) => { void hubClaimHandler(req, res) })
app.post('/api/public/hub/redeem', express.json({ limit: '16kb' }), redeemInviteHandler)

const authed = express.Router()
authed.use(bearerAuth(cfg.token))
authed.use((req, res, next) => {
  if (!isHostedMode()) { next(); return }
  const blocked = ['/settings', '/sessions', '/markdown-sync', '/media', '/email']
  if (process.env.HOSTED_O3_ENABLED !== 'true') blocked.push('/o3')
  const hit = blocked.find((prefix) => req.path === prefix || req.path.startsWith(prefix + '/'))
  if (hit) { res.status(403).json({ error: 'disabled_in_hosted_mode', route: hit }); return }
  next()
})
authed.use(hostedRateLimitMiddleware)

// Transcribe uses raw-body middleware before express.json()
authed.post(
  '/transcribe',
  express.raw({ type: '*/*', limit: '15mb' }),
  transcribeHandler,
)
authed.post(
  '/voiceprint/enroll',
  express.raw({ type: '*/*', limit: '15mb' }),
  voiceprintEnrollHandler,
)

authed.use(express.json({ limit: '2mb' }))

authed.get('/voiceprint/status', voiceprintStatusHandler)
authed.delete('/voiceprint', voiceprintClearHandler)
authed.post('/voiceprint/consent', voiceprintConsentHandler)

// Daily biometric retention sweep (365-day inactivity + closed accounts)
if (isHostedMode()) startVoiceprintRetentionSweep()

authed.get('/usage', (_req, res) => {
  res.json(getTenantUsageSnapshot())
})
authed.post('/search', (req, res) => { void searchHandler(req, res) })
authed.get('/billing/status', billingStatusHandler)
authed.post('/billing/search-plus', (req, res) => { void billingSearchPlusHandler(req, res) })
authed.post('/billing/portal', (req, res) => { void billingPortalHandler(req, res) })
authed.post('/billing/rotate', billingRotateTokenHandler)

authed.get('/config', (_req, res) => {
  res.json({
    projects: cfg.projects.map((p) => ({ name: p.name })),
    defaultProjectName: cfg.defaultProjectName,
  })
})

authed.get('/settings', (_req, res) => {
  res.json({
    permissionMode: cfg.permissionMode,
    model: cfg.model,
    defaultProjectName: cfg.defaultProjectName,
    projects: cfg.projects.map((p) => ({ name: p.name })),
  })
})

authed.post('/settings', (req, res) => {
  const body = req.body as SettingsUpdate
  try {
    cfg = saveSettings(cfg, body)
    manager.applyConfig(cfg)
    res.json({
      ok: true,
      permissionMode: cfg.permissionMode,
      model: cfg.model,
      defaultProjectName: cfg.defaultProjectName,
    })
  } catch (err) {
    console.error('[settings] save failed:', err)
    res.status(400).json({ error: (err as Error).message })
  }
})

authed.get('/sessions', (_req, res) => {
  res.json({ sessions: manager.list() })
})

authed.get('/sessions/:id', (req, res) => {
  const s = manager.get(req.params.id!)
  if (!s) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  res.json({
    session: {
      id: s.id,
      title: s.title,
      projectName: s.projectName,
      cwd: s.cwd,
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
      transcript: truncateTranscriptForGlasses(s.transcript, 80),
    },
  })
})

authed.post('/sessions', (req, res) => {
  const body = req.body as { projectName?: string; firstPrompt?: string; model?: string }
  const projectName = String(body.projectName ?? '').trim()
  const firstPrompt = String(body.firstPrompt ?? '').trim()
  if (!projectName || !firstPrompt) {
    res.status(400).json({ error: 'projectName and firstPrompt required' })
    return
  }
  try {
    const session = manager.create({
      projectName,
      firstPrompt,
      model: body.model,
    })
    res.json({ session: { id: session.id, title: session.title, projectName: session.projectName, createdAt: session.createdAt, lastActiveAt: session.lastActiveAt } })
  } catch (err) {
    console.error('[sessions] create failed:', err)
    res.status(400).json({ error: (err as Error).message })
  }
})

authed.post('/sessions/:id/turn', (req, res) => {
  const body = req.body as { text?: string }
  const text = String(body.text ?? '').trim()
  if (!text) {
    res.status(400).json({ error: 'text required' })
    return
  }
  try {
    manager.send(req.params.id!, text)
    res.json({ ok: true })
  } catch (err) {
    console.error('[sessions] turn failed:', err)
    res.status(400).json({ error: (err as Error).message })
  }
})

authed.delete('/sessions/:id', (req, res) => {
  const ok = manager.delete(req.params.id!)
  if (!ok) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  res.json({ ok: true })
})

authed.post('/contacts', express.json({ limit: '5mb' }), (req, res) => {
  const count = saveContactsMap(req.body?.contacts ?? {})
  console.log(`[contacts] synced ${count} verified contact phone numbers`)
  res.json({ ok: true, count })
})

authed.get('/sms', (_req, res) => {
  res.json({ messages: listSms() })
})

const handleIncomingSms = (req: Request, res: Response) => {
  const sender = String(req.body?.sender ?? 'Unknown')
  const body = String(req.body?.body ?? '').trim()
  if (!body) { res.status(400).json({ error: 'empty body' }); return }
  const item = addIncomingSms(sender, body, {
    id: req.body?.id ? String(req.body.id) : undefined,
    address: req.body?.address ? String(req.body.address) : undefined,
    ts: typeof req.body?.ts === 'number' ? req.body.ts : undefined,
    direction: req.body?.direction === 'out' ? 'out' : 'in',
    isContact: req.body?.isContact === true,
  })
  if (!item) { res.json({ ok: true, filtered: true }); return }
  if (!isHostedMode()) console.log('[sms] stored from', item.sender, ':', item.body)
  res.json({ ok: true, item })
}

authed.post('/sms/incoming', handleIncomingSms)
authed.post('/sms', handleIncomingSms)

authed.post('/sms/reply', (req, res) => {
  const recipient = String(req.body?.recipient ?? req.body?.address ?? req.body?.to ?? 'Unknown')
  const displayName = req.body?.sender ? String(req.body.sender) : undefined
  const body = String(req.body?.body ?? '').trim()
  if (!body) { res.status(400).json({ error: 'empty body' }); return }
  const item = addOutgoingSms(recipient, body, displayName)
  if (!isHostedMode()) console.log('[sms] reply queued to', item.sender, `(${item.address}) :`, item.body)
  res.json({ ok: true, item })
})

authed.get('/sms/pending', (req, res) => {
  if (req.query?.relay !== 'mac') {
    res.json({ item: null })
    return
  }
  const raw = popPendingOutgoingSms()
  const item = raw ? { ...raw, recipient: raw.address || raw.sender } : null
  if (item && !isHostedMode()) console.log('[sms] handing queued reply to mac-relay:', item.address, item.body)
  res.json({ item })
})

authed.get('/sms/outbox', (req, res) => {
  res.json({ outbox: [] })
})

authed.post('/sms/outbox/:id/ack', (_req, res) => {
  res.json({ ok: true })
})

authed.get('/calls', (_req, res) => {
  res.json({ calls: listCalls() })
})

const handleIncomingCall = (req: Request, res: Response) => {
  const caller = String(req.body?.caller ?? 'Unknown Caller')
  const item = addIncomingCall(caller, {
    id: req.body?.id ? String(req.body.id) : undefined,
    address: req.body?.address ? String(req.body.address) : undefined,
    status: req.body?.status ? String(req.body.status) : undefined,
    ts: typeof req.body?.ts === 'number' ? req.body.ts : undefined,
    isContact: req.body?.isContact === true,
  })
  if (!item) { res.json({ ok: true, filtered: true }); return }
  if (!isHostedMode()) console.log('[calls] incoming call from', item.caller, 'contact=', item.isContact)
  const st = (item.status || '').toLowerCase()
  const isFresh = Date.now() - item.ts < 120_000
  if (st === 'ringing' || st === 'incoming' || (st !== 'outgoing' && st !== 'answered' && st !== 'dismissed' && isFresh)) {
    sse.publishGlobal({
      kind: 'incoming_call',
      call: {
        id: item.id,
        caller: item.caller,
        address: item.address,
        status: item.status,
        ts: item.ts,
        isContact: item.isContact === true,
      },
    })
  }
  res.json({ ok: true, item })
}

authed.post('/calls/incoming', handleIncomingCall)
authed.post('/calls', handleIncomingCall)

authed.post('/calls/dismiss', (req, res) => {
  const id = String(req.body?.id ?? '')
  const ok = dismissCall(id)
  res.json({ ok })
})

// -------- Notes (v0.2.29) ----------------------------------------------------
authed.get('/notes', (_req, res) => {
  res.json({ notes: listNotes() })
})

authed.post('/notes', (req, res) => {
  const subject = String(req.body?.subject ?? '').trim()
  const body = String(req.body?.body ?? '').trim()
  if (!subject && !body) {
    res.status(400).json({ error: 'subject or body required' })
    return
  }
  const item = addNote(subject || 'Voice Note', body || subject)
  if (!isHostedMode()) console.log('[notes] saved:', item.subject)
  res.json({ ok: true, note: item })
})

authed.post('/notes/:id/append', (req, res) => {
  const id = String(req.params.id ?? '').trim()
  const text = String(req.body?.text ?? req.body?.body ?? '').trim()
  if (!id || !text) { res.status(400).json({ error: 'id and text required' }); return }
  const updated = appendNote(id, text)
  if (!updated) { res.status(404).json({ error: 'note_not_found' }); return }
  console.log('[notes] appended to:', updated.subject)
  res.json({ ok: true, note: updated })
})

authed.delete('/notes/:id', (req, res) => {
  const ok = deleteNote(String(req.params.id ?? ''))
  res.json({ ok })
})

// -------- Spanish Co-Pilot (v0.2.29) -----------------------------------------
authed.get('/spanish/latest', (_req, res) => {
  res.json({ result: getLatestSpanish() })
})

authed.post('/spanish/translate', spanishTranslateHandler)
authed.get('/tts/status', ttsStatusHandler)
authed.post('/tts', ttsHandler)
authed.post('/copilot/converse-audio', express.raw({ type: ['audio/pcm', 'application/octet-stream'], limit: '10mb' }), copilotConverseAudioHandler)

// -------- O3 Bridge (v0.2.39 / Spec v1.0) ---------------------
authed.get('/o3/status', o3StatusHandler)
authed.get('/o3/latest', o3LatestHandler)
authed.post('/o3/ask', o3AskHandler)
authed.post('/o3/target', o3TargetHandler)
authed.post('/o3/connect', o3ConnectHandler)

// -------- Grok Saved Chats + Live Search (v0.2.54) --------
authed.get('/grok/status', grokStatusHandler)
authed.get('/grok/sessions/:id', grokGetSessionHandler)
authed.delete('/grok/sessions/:id', grokDeleteSessionHandler)
authed.post('/grok/ask', grokAskHandler)

// -------- Quiet On-Demand Email (v0.2.57) --------
authed.get('/email/accounts', emailAccountsHandler)
authed.get('/email/:accountId/inbox', emailInboxHandler)
authed.get('/email/:accountId/message/:uid', emailMessageHandler)
authed.post('/email/:accountId/reply', emailReplyHandler)

// -------- Zero-Liability Read-Only Portfolio Sync (v0.2.73) --------
authed.get('/portfolio/sources', portfolioGetHandler)
authed.post('/portfolio/sources', (req, res) => { void portfolioSaveHandler(req, res) })
authed.post('/portfolio/meta', portfolioMetaHandler)
authed.post('/portfolio/sync', (req, res) => { void portfolioSyncHandler(req, res) })
authed.post('/portfolio/stateless-sync', (req, res) => { void portfolioStatelessSyncHandler(req, res) })
authed.delete('/portfolio/sources/:id', portfolioDeleteHandler)

// -------- Persistent UI Preferences Vault (v0.2.77) --------
authed.get('/ui-prefs', uiPrefsGetHandler)
authed.post('/ui-prefs', uiPrefsSaveHandler)

// -------- Hybrid Calendar & Agenda Bridge (Build #4) --------
authed.get('/calendar/agenda', (req, res) => { void calendarAgendaHandler(req, res) })
authed.post('/calendar/events', (req, res) => { void calendarAddEventHandler(req, res) })
authed.delete('/calendar/events/:id', calendarDeleteEventHandler)
authed.post('/calendar/sources', (req, res) => { void calendarSaveSourceHandler(req, res) })
authed.delete('/calendar/sources/:id', calendarDeleteSourceHandler)

// -------- Build #5 & #6: Contacts Directory, Markdown Sync & Media Bridge --------
authed.get('/contacts', (_req, res) => {
  res.json({ contacts: listContactsDirectory() })
})

authed.get('/markdown-sync', (_req, res) => {
  res.json({ ok: true, status: getMarkdownSyncStatus() })
})
authed.post('/markdown-sync', (req, res) => {
  const status = updateMarkdownSyncConfig({
    enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined,
    exportDir: typeof req.body?.exportDir === 'string' ? req.body.exportDir : undefined,
  })
  if (status.enabled) {
    res.json({ ok: true, status: syncAllMarkdownNow(listNotes(), listAllGrokSessionsForSync()) })
    return
  }
  res.json({ ok: true, status })
})
authed.post('/markdown-sync/run', (_req, res) => {
  res.json({ ok: true, status: syncAllMarkdownNow(listNotes(), listAllGrokSessionsForSync()) })
})

authed.get('/media/status', mediaStatusHandler)
authed.post('/media/control', mediaControlHandler)

try {
  if (!isHostedMode()) syncAllMarkdownNow(listNotes(), listAllGrokSessionsForSync())
} catch (err) {
  console.error('[md-sync] initial sync failed:', err)
}


app.use('/api', authed)

app.get('/api/events', (req: Request, res: Response, _next: NextFunction) => {
  const auth = verifyAnyToken(cfg.token, extractToken(req))
  if (!auth.ok) {
    res.status(401).end('unauthorized')
    return
  }
  const sessionId = String(req.query.sessionId ?? '*')
  const channel = sessionId === '*' ? '*' : `session:${sessionId}`
  sse.subscribe(channel, res, auth.tenant?.id ?? 'default')
})

app.use((req, res) => {
  res.status(404).json({ error: 'not_found', path: req.path })
})

const PORT = Number(process.env.PORT ?? 8787)
const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`cc-g2-backend listening on http://0.0.0.0:${PORT}`)
})

const sonioxRelay = attachSonioxRelay(server, (tok) => verifyAnyToken(cfg.token, tok))

function shutdown() {
  console.log('\n[shutdown] saving state and killing child CLIs...')
  manager.shutdown()
  sonioxRelay.close()
  sse.close()
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 3000).unref()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

setInterval(() => {}, 3600_000)

import type { Request, Response } from 'express'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { paginateText } from './o3Bridge.ts'
import { syncGrokSessionMarkdown, removeGrokSessionMarkdown } from './markdownSync.ts'

const STATE_DIR = join(homedir(), '.cc-g2')
const ENV_FILE = join(STATE_DIR, 'grok.env')
const CHATS_FILE = join(STATE_DIR, 'grok-chats.json')
const XAI_URL = 'https://api.x.ai/v1/responses'
const DEFAULT_MODEL = process.env.GROK_MODEL ?? 'grok-4.7'

const HUD_SYSTEM_PROMPT =
  'You are an AI Assistant on Even Realities G2 smart glasses HUD ' +
  '(44 chars wide, 8 lines per page). Give direct, clear, factual answers. ' +
  'Use live search tools when available and helpful for current info. ' +
  'Plain text only: NO markdown headers, NO bold asterisks, NO tables, ' +
  'and NO raw URLs unless asked. Keep answers concise (1 to 3 short paragraphs) ' +
  'unless asked for depth.'

export interface GrokMessage {
  role: 'user' | 'assistant'
  text: string
  ts: number
}

export interface GrokSession {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  lastResponseId: string | null
  model: string
  messages: GrokMessage[]
  latestPages: string[][]
}

function loadApiKey(): string {
  const fromEnv = (
    process.env.XAI_API_KEY ??
    process.env.GROK_API_KEY ??
    ''
  ).trim()
  if (fromEnv) return fromEnv
  try {
    if (existsSync(ENV_FILE)) {
      const raw = readFileSync(ENV_FILE, 'utf8')
      for (const ln of raw.split(/\r?\n/)) {
        const m = ln.match(
          /^\s*(?:XAI_API_KEY|GROK_API_KEY)\s*=\s*["']?([^"'\s]+)["']?/
        )
        if (m?.[1]) return m[1].trim()
      }
    }
  } catch {}
  return ''
}

function loadSessionsFromDisk(): GrokSession[] {
  try {
    if (existsSync(CHATS_FILE)) {
      const parsed = JSON.parse(readFileSync(CHATS_FILE, 'utf8'))
      if (Array.isArray(parsed)) return parsed as GrokSession[]
    }
  } catch {}
  return []
}

let sessions: GrokSession[] = loadSessionsFromDisk()

function saveSessionsToDisk(): void {
  try {
    mkdirSync(STATE_DIR, { recursive: true })
    writeFileSync(CHATS_FILE, JSON.stringify(sessions.slice(0, 50), null, 2))
    if (sessions[0]) syncGrokSessionMarkdown(sessions[0])
  } catch (err) {
    console.error('[grok] failed saving chats:', err)
  }
}

function makeTitle(firstPrompt: string): string {
  const cleaned = firstPrompt
    .replace(/^[\s"'¿¡]+|[\s"'?!.,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return 'AI Chat'
  return cleaned.length <= 36 ? cleaned : cleaned.slice(0, 35).trimEnd() + '…'
}

function cleanForHud(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/\s*\(https?:\/\/[^\s)]+\)/g, '')
    .replace(/\[\[\d+\]\]\([^)]+\)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractOutputText(data: Record<string, any>): string {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim()
  }
  const chunks: string[] = []
  if (Array.isArray(data?.output)) {
    for (const item of data.output) {
      if (item?.type === 'message' && Array.isArray(item.content)) {
        for (const c of item.content) {
          if (
            (c?.type === 'output_text' || c?.type === 'text') &&
            typeof c.text === 'string'
          ) {
            chunks.push(c.text)
          }
        }
      } else if (typeof item?.text === 'string') {
        chunks.push(item.text)
      }
    }
  }
  if (chunks.length > 0) return chunks.join('\n').trim()
  const legacy = data?.choices?.[0]?.message?.content
  return typeof legacy === 'string' ? legacy.trim() : ''
}

async function callResponsesApi(
  apiKey: string,
  model: string,
  prompt: string,
  session: GrokSession | null,
  webSearch: boolean
): Promise<Record<string, any>> {
  const prevId = session?.lastResponseId ?? null
  let input: Array<{ role: string; content: string }>
  if (prevId) {
    input = [{ role: 'user', content: prompt }]
  } else {
    const history = (session?.messages ?? []).slice(-12).map((m) => ({
      role: m.role,
      content: m.text,
    }))
    input = [
      { role: 'system', content: HUD_SYSTEM_PROMPT },
      ...history,
      { role: 'user', content: prompt },
    ]
  }

  const body: Record<string, unknown> = {
    model: model || DEFAULT_MODEL,
    input,
    store: true,
  }
  if (webSearch) {
    body.tools = [{ type: 'web_search' }, { type: 'x_search' }]
  }
  if (prevId) body.previous_response_id = prevId

  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 120_000)
  try {
    const res = await fetch(XAI_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify(body),
      signal: ctl.signal,
    })
    const json = (await res.json().catch(() => ({}))) as Record<string, any>
    if (!res.ok) {
      const detail =
        json?.error?.message ?? json?.error ?? ('HTTP ' + String(res.status))
      throw new Error(String(detail))
    }
    return json
  } finally {
    clearTimeout(t)
  }
}

async function callOpenAiCompatApi(
  endpointUrl: string,
  apiKey: string,
  model: string,
  prompt: string,
  session: GrokSession | null
): Promise<Record<string, any>> {
  const history = (session?.messages ?? []).slice(-12).map((m) => ({
    role: m.role,
    content: m.text,
  }))
  const messages = [
    { role: 'system', content: HUD_SYSTEM_PROMPT },
    ...history,
    { role: 'user', content: prompt },
  ]
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (apiKey) headers['Authorization'] = 'Bearer ' + apiKey

  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 120_000)
  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages }),
      signal: ctl.signal,
    })
    const json = (await res.json().catch(() => ({}))) as Record<string, any>
    if (!res.ok) {
      const detail =
        json?.error?.message ?? json?.error ?? ('HTTP ' + String(res.status))
      throw new Error(String(detail))
    }
    return json
  } finally {
    clearTimeout(t)
  }
}

function summarize(s: GrokSession) {
  const lastAssistant = [...s.messages]
    .reverse()
    .find((m) => m.role === 'assistant')
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user')
  return {
    id: s.id,
    title: s.title,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    model: s.model,
    turnCount: Math.ceil(s.messages.length / 2),
    lastPrompt: lastUser?.text ?? '',
    lastReply: lastAssistant?.text ?? '',
    pages:
      s.latestPages?.length > 0
        ? s.latestPages
        : paginateText(lastAssistant?.text ?? '(empty)', 44, 8),
  }
}

export function grokStatusHandler(_req: Request, res: Response): void {
  sessions.sort((a, b) => b.updatedAt - a.updatedAt)
  res.json({
    ok: true,
    configured: Boolean(loadApiKey()),
    model: DEFAULT_MODEL,
    sessions: sessions.map(summarize),
  })
}

export function grokGetSessionHandler(req: Request, res: Response): void {
  const s = sessions.find((x) => x.id === req.params.id)
  if (!s) {
    res.status(404).json({ error: 'session_not_found' })
    return
  }
  res.json({ ok: true, session: summarize(s), messages: s.messages })
}

export function grokDeleteSessionHandler(req: Request, res: Response): void {
  const id = String(req.params.id ?? '')
  const before = sessions.length
  sessions = sessions.filter((x) => x.id !== id)
  if (sessions.length !== before) saveSessionsToDisk()
  removeGrokSessionMarkdown(id)
  res.json({ ok: before !== sessions.length })
}

export async function grokAskHandler(
  req: Request,
  res: Response
): Promise<void> {
  const text = String(req.body?.text ?? '').trim()
  const requestedId = req.body?.sessionId
    ? String(req.body.sessionId).trim()
    : ''
  const cols = Math.max(24, Math.min(60, Number(req.body?.pageCols) || 44))
  const rows = Math.max(3, Math.min(10, Number(req.body?.pageLines) || 8))

  if (!text) {
    res.status(400).json({ error: 'text required' })
    return
  }

  const rawProvider = String(req.body?.provider ?? 'grok').trim().toLowerCase()
  const provider =
    rawProvider === 'gemini' || rawProvider === 'openai' || rawProvider === 'custom'
      ? rawProvider
      : 'grok'
  const bodyKey = String(req.body?.apiKey ?? '').trim()
  const bodyModel = String(req.body?.model ?? '').trim()
  const bodyBaseUrl = String(req.body?.baseUrl ?? '').trim()
  const webSearch = req.body?.webSearch !== false

  const apiKey =
    provider === 'grok'
      ? bodyKey || loadApiKey()
      : provider === 'gemini'
        ? bodyKey || (process.env.GEMINI_API_KEY ?? '').trim()
        : provider === 'openai'
          ? bodyKey || (process.env.OPENAI_API_KEY ?? '').trim()
          : bodyKey

  if (provider !== 'custom' && !apiKey) {
    const msg =
      provider === 'grok'
        ? 'Missing API key. Add your key in AI Assistant settings or ~/.cc-g2/grok.env'
        : `Missing ${provider.toUpperCase()} API key. Add it in AI Assistant settings.`
    res.status(500).json({
      ok: false,
      error: msg,
      pages: paginateText(msg, cols, rows),
    })
    return
  }

  const reqModel =
    bodyModel ||
    (provider === 'gemini'
      ? 'gemini-2.5-flash'
      : provider === 'openai'
        ? 'gpt-4.1-mini'
        : provider === 'custom'
          ? 'llama3.2'
          : DEFAULT_MODEL)

  let session = requestedId
    ? (sessions.find((s) => s.id === requestedId) ?? null)
    : null

  try {
    let data: Record<string, any>
    if (provider === 'grok') {
      try {
        data = await callResponsesApi(apiKey, reqModel, text, session, webSearch)
      } catch (firstErr) {
        if (session?.lastResponseId) {
          console.warn(
            '[ai] previous_response_id expired, replaying history:',
            (firstErr as Error).message
          )
          session.lastResponseId = null
          data = await callResponsesApi(apiKey, reqModel, text, session, webSearch)
        } else {
          throw firstErr
        }
      }
    } else {
      const base =
        provider === 'gemini'
          ? 'https://generativelanguage.googleapis.com/v1beta/openai'
          : provider === 'openai'
            ? 'https://api.openai.com/v1'
            : (bodyBaseUrl || 'http://127.0.0.1:11434/v1').replace(/\/+$/, '')
      const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`
      data = await callOpenAiCompatApi(endpoint, apiKey, reqModel, text, session)
    }

    const rawReply = extractOutputText(data) || '(no response)'
    const reply = cleanForHud(rawReply) || rawReply
    const pages = paginateText(reply, cols, rows)
    const respId =
      provider === 'grok' && typeof data?.id === 'string' ? data.id : null
    const usedModel =
      typeof data?.model === 'string' ? data.model : reqModel
    const now = Date.now()

    if (!session) {
      session = {
        id: randomUUID().slice(0, 12),
        title: makeTitle(text),
        createdAt: now,
        updatedAt: now,
        lastResponseId: respId,
        model: usedModel,
        messages: [],
        latestPages: pages,
      }
      sessions.unshift(session)
    }

    session.messages.push({ role: 'user', text, ts: now })
    session.messages.push({ role: 'assistant', text: reply, ts: now })
    session.updatedAt = now
    session.lastResponseId = respId
    session.model = usedModel
    session.latestPages = pages

    sessions.sort((a, b) => b.updatedAt - a.updatedAt)
    saveSessionsToDisk()

    console.log(
      `[grok] chat=${session.id} "${session.title}" pages=${pages.length}`
    )
    res.json({
      ok: true,
      session: summarize(session),
    })
  } catch (err) {
    const msg = (err as Error).message || 'AI API request failed'
    console.error('[ai] error:', msg)
    const errText = 'AI error: ' + msg
    res.status(502).json({
      ok: false,
      error: msg,
      pages: paginateText(errText, cols, rows),
    })
  }
}

export function listAllGrokSessionsForSync(): GrokSession[] {
  return sessions
}

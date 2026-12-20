import type { Request, Response } from 'express'
import { checkSearchQuota, recordSearchUsage } from './rateLimit.ts'
import { getCurrentTenant } from './tenants.ts'

interface SerperOrganic {
  title?: string
  link?: string
  snippet?: string
  date?: string
}

interface SerperResponse {
  answerBox?: {
    title?: string
    answer?: string
    snippet?: string
    snippetHighlighted?: string[]
  }
  knowledgeGraph?: {
    title?: string
    type?: string
    description?: string
    attributes?: Record<string, string>
  }
  organic?: SerperOrganic[]
}

function extractDomain(url?: string): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function stripUrlsAndMarkdown(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/^[ \t]*[-*]\s+/gm, '• ')
    .replace(/\*\*([^\n*]+)\*\*/g, '$1')
    .replace(/\*([^\n*]+)\*/g, '$1')
    .replace(/`([^\n`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function runSerperSearch(query: string, apiKey: string): Promise<SerperResponse> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 10_000)
  try {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ q: query, num: 6, gl: 'us', hl: 'en' }),
      signal: ctl.signal,
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      throw new Error(`serper_http_${res.status}: ${errText.slice(0, 160)}`)
    }
    return (await res.json()) as SerperResponse
  } finally {
    clearTimeout(timer)
  }
}

function buildSearchContext(data: SerperResponse): {
  contextText: string
  sources: Array<{ title: string; domain: string }>
} {
  const lines: string[] = []
  const sources: Array<{ title: string; domain: string }> = []

  if (data.answerBox) {
    const ab = data.answerBox
    const parts = [ab.title, ab.answer, ab.snippet, ...(ab.snippetHighlighted ?? [])]
      .filter((x): x is string => Boolean(x && x.trim()))
    if (parts.length > 0) lines.push(`ANSWER BOX: ${parts.join(' — ')}`)
  }

  if (data.knowledgeGraph) {
    const kg = data.knowledgeGraph
    const head = [kg.title, kg.type, kg.description].filter(Boolean).join(' — ')
    if (head) lines.push(`KNOWLEDGE GRAPH: ${head}`)
    if (kg.attributes && typeof kg.attributes === 'object') {
      const attrs = Object.entries(kg.attributes)
        .slice(0, 6)
        .map(([k, v]) => `${k}: ${v}`)
        .join('; ')
      if (attrs) lines.push(`ATTRIBUTES: ${attrs}`)
    }
  }

  const organic = Array.isArray(data.organic) ? data.organic.slice(0, 5) : []
  for (let i = 0; i < organic.length; i++) {
    const item = organic[i]!
    const title = (item.title ?? '').trim()
    const snippet = (item.snippet ?? '').trim()
    const date = (item.date ?? '').trim()
    const domain = extractDomain(item.link)
    if (title || snippet) {
      lines.push(
        `[${i + 1}] ${title}${date ? ` (${date})` : ''}${domain ? ` [${domain}]` : ''}: ${snippet}`
      )
      if (title) sources.push({ title: title.slice(0, 80), domain })
    }
  }

  return { contextText: lines.join('\n'), sources }
}

async function summarizeWithGeminiFlashLite(
  query: string,
  contextText: string,
  apiKey: string,
): Promise<{ answer: string; model: string }> {
  const model = (process.env.GEMINI_SEARCH_MODEL ?? 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite'
  const todayUtc = new Date().toISOString().slice(0, 10)
  const systemText = [
    'You are Omega Search for Even Realities G2 smart glasses.',
    `Today is ${todayUtc}. Answer ONLY using the provided web search snippets below.`,
    'Rules: 2 to 4 short sentences max, plain text only, zero markdown, zero URLs, zero filler.',
    'Lead with the direct answer (exact numbers, dates, times, or names).',
    'If the snippets do not clearly answer the query, say so plainly in one sentence — never invent facts.',
  ].join(' ')

  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 12_000)
  try {
    // Strictly NO tools / NO google_search grounding fallback, and NO custom temperature/topP/topK on 3.5 Flash-Lite
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [
          {
            role: 'user',
            parts: [{ text: `Query: ${query}\n\nWeb snippets:\n${contextText}` }],
          },
        ],
        generationConfig: {
          maxOutputTokens: 260,
          thinkingConfig: { thinkingLevel: 'MINIMAL' },
        },
      }),
      signal: ctl.signal,
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      throw new Error(`gemini_http_${res.status}: ${errText.slice(0, 200)}`)
    }
    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> }
      }>
    }
    const parts = payload.candidates?.[0]?.content?.parts ?? []
    const rawText = parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text!)
      .join('')
      .trim()
    return {
      answer: stripUrlsAndMarkdown(rawText) || 'No clear answer found in search results.',
      model,
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function searchHandler(req: Request, res: Response): Promise<void> {
  const query = String(req.body?.query ?? '').trim()
  if (!query) {
    res.status(400).json({ ok: false, error: 'query_required' })
    return
  }
  if (query.length > 400) {
    res.status(400).json({ ok: false, error: 'query_too_long' })
    return
  }

  const tenant = getCurrentTenant()
  const gate = checkSearchQuota(tenant)
  if (!gate.ok) {
    if (gate.retryAfterSec) res.setHeader('Retry-After', String(gate.retryAfterSec))
    const msg =
      gate.error === 'monthly_search_quota_exceeded'
        ? gate.snapshot.canUpgrade
          ? `Monthly search limit reached (${gate.snapshot.used}/${gate.snapshot.limit}). Upgrade to Omega Search Plus (+$5/mo for 500 searches) in Paid Services.`
          : `Monthly search limit reached (${gate.snapshot.used}/${gate.snapshot.limit}). Resets ${gate.snapshot.resetAt.slice(0, 10)}.`
        : 'Too many requests. Wait a moment and try again.'
    res.status(gate.status ?? 429).json({
      ok: false,
      error: gate.error,
      message: msg,
      quota: gate.snapshot,
    })
    return
  }

  const serperKey = (process.env.SERPER_API_KEY ?? '').trim()
  const geminiKey = (process.env.GEMINI_API_KEY ?? '').trim()
  if (!serperKey || !geminiKey) {
    res.status(503).json({
      ok: false,
      error: 'search_not_configured',
      message: 'Omega Search is not configured on this server yet.',
    })
    return
  }

  const startedAt = Date.now()
  try {
    const serperData = await runSerperSearch(query, serperKey)
    const quotaAfter = recordSearchUsage(tenant)
    const { contextText, sources } = buildSearchContext(serperData)

    if (!contextText) {
      res.json({
        ok: true,
        query,
        answer: 'No clear search results found for that query.',
        sources: [],
        engine: 'serper',
        latencyMs: Date.now() - startedAt,
        quota: quotaAfter,
      })
      return
    }

    let answer = ''
    let engine = 'serper+gemini-3.5-flash-lite'
    try {
      const summed = await summarizeWithGeminiFlashLite(query, contextText, geminiKey)
      answer = summed.answer
      engine = `serper+${summed.model}`
    } catch (sumErr) {
      console.error('[search] gemini summarize failed, using direct serper snippet:', (sumErr as Error).message)
      // Fallback strictly to Serper's own top snippet — NEVER Gemini Grounding
      const fallback =
        serperData.answerBox?.answer ||
        serperData.answerBox?.snippet ||
        serperData.organic?.[0]?.snippet ||
        'No clear search summary available.'
      answer = stripUrlsAndMarkdown(fallback)
      engine = 'serper-snippet'
    }

    res.json({
      ok: true,
      query,
      answer,
      sources: sources.slice(0, 3),
      engine,
      latencyMs: Date.now() - startedAt,
      quota: quotaAfter,
    })
  } catch (err) {
    console.error('[search] failed:', (err as Error).message)
    res.status(502).json({
      ok: false,
      error: 'search_upstream_failed',
      message: 'Web search failed. Try again in a moment.',
    })
  }
}

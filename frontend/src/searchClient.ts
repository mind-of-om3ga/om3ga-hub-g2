import { store } from './store'

export interface SearchSource {
  title: string
  domain: string
}

export interface SearchQuotaSnapshot {
  month: string
  used: number
  limit: number | null
  remaining: number | null
  unlimited: boolean
  searchPlus: boolean
  paywallHidden: boolean
  canUpgrade: boolean
  resetAt: string
}

export interface BillingStatus {
  ok: boolean
  hostedMode: boolean
  showPaidServices: boolean
  tier: string
  planName?: string
  basePriceUsd?: number
  searchPlusPriceUsd?: number
  totalMonthlyUsd?: number
  searchPlus?: boolean
  searchPlusConfigured?: boolean
  canToggleSearchPlus?: boolean
  hasStripePortal?: boolean
  search?: SearchQuotaSnapshot
}

export interface SearchTurn {
  ok: boolean
  query: string
  answer: string
  sources: SearchSource[]
  engine: string
  latencyMs: number
  pages: string[][]
  pageCount: number
  quota?: SearchQuotaSnapshot
  error?: string
  ts: number
}

const MAX_COLS = 38
const LINES_PER_PAGE = 7

function cleanSearchText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/^[ \t]*[-*•]\s+/gm, '• ')
    .replace(/\*\*([^\n*]+)\*\*/g, '$1')
    .replace(/\*([^\n*]+)\*/g, '$1')
    .replace(/`([^\n`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function wrapText(text: string, width = MAX_COLS): string[] {
  const out: string[] = []
  const cleaned = cleanSearchText(text)
  for (const para of cleaned.split('\n')) {
    const trimmed = para.trim()
    if (!trimmed) continue
    let cur = ''
    for (const word of trimmed.split(/\s+/)) {
      if (!cur) {
        cur = word.length > width ? word.slice(0, width) : word
      } else if (cur.length + 1 + word.length <= width) {
        cur += ' ' + word
      } else {
        out.push(cur)
        cur = word.length > width ? word.slice(0, width) : word
      }
    }
    if (cur) out.push(cur)
  }
  return out
}

function buildSearchPages(
  _query: string,
  answer: string,
  sources: SearchSource[],
  quota?: SearchQuotaSnapshot,
): string[][] {
  const all: string[] = wrapText(answer)

  if (sources.length > 0) {
    const domains = sources
      .map((s) => s.domain || s.title)
      .filter(Boolean)
      .slice(0, 3)
      .join(' · ')
    if (domains) {
      for (const ln of wrapText(`Src: ${domains}`)) all.push(ln)
    }
  }
  if (quota && !quota.unlimited && !quota.paywallHidden && quota.limit !== null) {
    all.push(`Quota: ${quota.used}/${quota.limit} this month`)
  }

  const pages: string[][] = []
  for (let i = 0; i < all.length; i += LINES_PER_PAGE) {
    pages.push(all.slice(i, i + LINES_PER_PAGE))
  }
  return pages.length > 0 ? pages : [['No results.']]
}

let latestSearch: SearchTurn | null = null
let searchBusy = false
let busyQuery = ''
let busyStartedAt = 0
let busyTimer: ReturnType<typeof setInterval> | null = null
let searchCursor = 0
let activeSearchReqId = 0
let activeSearchAbort: AbortController | null = null
let billingStatus: BillingStatus | null = null

function sanitizeSearchError(raw?: string): string {
  const msg = (raw || '').trim()
  if (!msg) return 'Search failed. Please try again.'
  if (/gemini|tavily|serper|openai|grounding|fallback|bizon|key file|http\s*\d{3}|upstream|traceback|socket|econn/i.test(msg)) {
    return 'Search could not complete that request. Please try again.'
  }
  return msg
}
let billingLoading = false

const searchSubs = new Set<() => void>()
const billingSubs = new Set<() => void>()

function emitSearch(): void {
  searchSubs.forEach((fn) => fn())
}

function emitBilling(): void {
  billingSubs.forEach((fn) => fn())
}

export function subscribeSearch(fn: () => void): () => void {
  searchSubs.add(fn)
  return () => { searchSubs.delete(fn) }
}

export function subscribeBillingStatus(fn: () => void): () => void {
  billingSubs.add(fn)
  return () => { billingSubs.delete(fn) }
}

export function getLatestSearchTurn(): SearchTurn | null {
  return latestSearch
}

export function isSearchBusy(): boolean {
  return searchBusy
}

export function getSearchBusyQuery(): string {
  return busyQuery
}

export function getSearchBusySec(): number {
  if (!searchBusy || !busyStartedAt) return 0
  return Math.max(1, Math.floor((Date.now() - busyStartedAt) / 1000))
}

export function getSearchCursor(): number {
  return searchCursor
}

export function setSearchCursor(n: number): void {
  searchCursor = Math.max(0, n)
  emitSearch()
}

export function getBillingStatusSnapshot(): BillingStatus | null {
  return billingStatus
}

export function isBillingStatusLoading(): boolean {
  return billingLoading
}

function getApiAuth(): { base: string; token: string } | null {
  const st = store.getState()
  if (!st.backendUrl || !st.token) return null
  return { base: st.backendUrl.replace(/\/+$/, ''), token: st.token }
}

export async function refreshBillingStatus(): Promise<BillingStatus | null> {
  const auth = getApiAuth()
  if (!auth) {
    billingStatus = null
    emitBilling()
    return null
  }
  billingLoading = true
  emitBilling()
  try {
    const res = await fetch(`${auth.base}/api/billing/status`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${auth.token}` },
    })
    if (!res.ok) {
      billingStatus = null
      return null
    }
    const data = (await res.json()) as BillingStatus
    billingStatus = data
    return data
  } catch {
    return billingStatus
  } finally {
    billingLoading = false
    emitBilling()
  }
}

export async function setSearchPlusEnabled(
  enable: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const auth = getApiAuth()
  if (!auth) return { ok: false, error: 'Not connected to server.' }
  try {
    const res = await fetch(`${auth.base}/api/billing/search-plus`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: enable ? 'enable' : 'disable' }),
    })
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `Request failed (${res.status})` }
    }
    await refreshBillingStatus()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: (err as Error).message || 'Network error' }
  }
}

export async function openBillingPortalUrl(): Promise<{ ok: boolean; url?: string; error?: string }> {
  const auth = getApiAuth()
  if (!auth) return { ok: false, error: 'Not connected to server.' }
  try {
    const res = await fetch(`${auth.base}/api/billing/portal`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${auth.token}` },
    })
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string }
    if (!res.ok || !data.ok || !data.url) {
      return { ok: false, error: data.error || 'Could not open billing portal.' }
    }
    return { ok: true, url: data.url }
  } catch (err) {
    return { ok: false, error: (err as Error).message || 'Network error' }
  }
}

export async function askOmegaSearch(rawQuery: string): Promise<SearchTurn> {
  const query = rawQuery.trim()
  const auth = getApiAuth()
  if (!query || !auth) {
    const errMsg = !query ? 'Say a search query after "Omega, search".' : 'Not connected to server.'
    const pages = buildSearchPages(query || 'Search', errMsg, [])
    latestSearch = {
      ok: false,
      query,
      answer: errMsg,
      sources: [],
      engine: 'none',
      latencyMs: 0,
      pages,
      pageCount: pages.length,
      error: errMsg,
      ts: Date.now(),
    }
    searchCursor = 0
    emitSearch()
    return latestSearch
  }

  if (activeSearchAbort) {
    try { activeSearchAbort.abort() } catch {}
  }
  const reqId = ++activeSearchReqId
  const ctl = new AbortController()
  activeSearchAbort = ctl

  latestSearch = null
  searchBusy = true
  busyQuery = query
  busyStartedAt = Date.now()
  searchCursor = 0
  if (busyTimer) clearInterval(busyTimer)
  busyTimer = setInterval(() => emitSearch(), 1000)
  emitSearch()

  try {
    const res = await fetch(`${auth.base}/api/search`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query }),
      signal: ctl.signal,
    })
    if (reqId !== activeSearchReqId) {
      return latestSearch ?? {
        ok: false, query, answer: '', sources: [], engine: 'superseded',
        latencyMs: 0, pages: [['']], pageCount: 1, ts: Date.now(),
      }
    }
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      answer?: string
      message?: string
      error?: string
      sources?: SearchSource[]
      engine?: string
      latencyMs?: number
      quota?: SearchQuotaSnapshot
    }
    if (reqId !== activeSearchReqId) {
      return latestSearch ?? {
        ok: false, query, answer: '', sources: [], engine: 'superseded',
        latencyMs: 0, pages: [['']], pageCount: 1, ts: Date.now(),
      }
    }

    if (data.quota && billingStatus) {
      billingStatus = { ...billingStatus, search: data.quota }
      emitBilling()
    }

    if (!res.ok || !data.ok) {
      const errMsg = sanitizeSearchError(data.message || data.error)
      const pages = buildSearchPages(query, errMsg, [], data.quota)
      latestSearch = {
        ok: false,
        query,
        answer: errMsg,
        sources: [],
        engine: 'error',
        latencyMs: data.latencyMs || 0,
        pages,
        pageCount: pages.length,
        quota: data.quota,
        error: errMsg,
        ts: Date.now(),
      }
      return latestSearch
    }

    const answer = (data.answer || '').trim() || 'No clear search results found.'
    const sources = Array.isArray(data.sources) ? data.sources : []
    const pages = buildSearchPages(query, answer, sources, data.quota)
    latestSearch = {
      ok: true,
      query,
      answer,
      sources,
      engine: data.engine || 'search',
      latencyMs: data.latencyMs || 0,
      pages,
      pageCount: pages.length,
      quota: data.quota,
      ts: Date.now(),
    }
    return latestSearch
  } catch (err) {
    if (reqId !== activeSearchReqId || (err as Error)?.name === 'AbortError') {
      return latestSearch ?? {
        ok: false, query, answer: '', sources: [], engine: 'aborted',
        latencyMs: 0, pages: [['']], pageCount: 1, ts: Date.now(),
      }
    }
    const errMsg = sanitizeSearchError((err as Error).message)
    const pages = buildSearchPages(query, errMsg, [])
    latestSearch = {
      ok: false,
      query,
      answer: errMsg,
      sources: [],
      engine: 'error',
      latencyMs: 0,
      pages,
      pageCount: pages.length,
      error: errMsg,
      ts: Date.now(),
    }
    return latestSearch
  } finally {
    if (reqId === activeSearchReqId) {
      activeSearchAbort = null
      searchBusy = false
      busyStartedAt = 0
      if (busyTimer) {
        clearInterval(busyTimer)
        busyTimer = null
      }
      searchCursor = 0
      emitSearch()
    }
  }
}

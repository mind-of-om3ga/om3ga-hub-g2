import { store } from './store'
import {
  readPersistedSync,
  writePersisted,
  registerPersistedKey,
  waitForPersistenceHydration,
} from './persistStorage'

export type PortfolioSourceType = 'manual' | 'api' | 'wallet'
export type WalletChain = 'BTC' | 'ETH' | 'XRP' | 'SOL'

export interface PortfolioSource {
  id: string
  label: string
  type: PortfolioSourceType
  provider?: 'kraken' | 'nexo-pro'
  keyPreview?: string
  chain?: WalletChain
  addressOrUrl?: string
  holdings: Record<string, number>
  coinOrder?: string[]
  hiddenCoins?: string[]
  lastSyncedAt?: number | null
  lastError?: string | null
}

export interface PortfolioHoldingLine {
  symbol: string
  amount: number
  usdValue: number
  pct24h: number | null
}

export interface PortfolioAccountComputed {
  id: string
  label: string
  type: PortfolioSourceType
  provider?: 'kraken' | 'nexo-pro'
  keyPreview?: string
  usdTotal: number
  pct24h: number | null
  items: PortfolioHoldingLine[]
  hiddenItems: PortfolioHoldingLine[]
  dustCount: number
  lastError?: string | null
}

export interface PortfolioSummary {
  hasSources: boolean
  totalUsd: number
  totalPct24h: number | null
  accounts: PortfolioAccountComputed[]
}

export interface PortfolioFilterConfig {
  minUsdThreshold: number
}

const LS_PORTFOLIO_KEY = 'om3ga_portfolio_sources_v1'
const LS_PORTFOLIO_CFG_KEY = 'om3ga_portfolio_cfg_v1'
const LS_PORTFOLIO_DEL_KEY = 'om3ga_portfolio_deleted_v1'
const LS_PORTFOLIO_API_CREDS_KEY = 'om3ga_portfolio_api_creds_v1'

interface PhoneApiCreds {
  provider: 'kraken' | 'nexo-pro'
  apiKey: string
  apiSecret: string
}

const STABLE_ONE_USD = new Set([
  'USD', 'ZUSD', 'USDT', 'USDC', 'DAI', 'PYUSD', 'RLUSD', 'FDUSD', 'USDP', 'GUSD',
])

function loadStoredSources(): PortfolioSource[] {
  try {
    const raw = readPersistedSync(LS_PORTFOLIO_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as PortfolioSource[]) : []
  } catch {
    return []
  }
}

function loadFilterCfg(): PortfolioFilterConfig {
  try {
    const raw = readPersistedSync(LS_PORTFOLIO_CFG_KEY)
    if (!raw) return { minUsdThreshold: 1 }
    const parsed = JSON.parse(raw)
    const min = Number(parsed?.minUsdThreshold)
    return { minUsdThreshold: Number.isFinite(min) && min >= 0 ? min : 1 }
  } catch {
    return { minUsdThreshold: 1 }
  }
}

function loadDeletedIds(): Set<string> {
  try {
    const raw = readPersistedSync(LS_PORTFOLIO_DEL_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set()
  } catch {
    return new Set()
  }
}

let sources: PortfolioSource[] = loadStoredSources()
let filterCfg: PortfolioFilterConfig = loadFilterCfg()
function loadPhoneApiCreds(): Record<string, PhoneApiCreds> {
  try {
    const raw = readPersistedSync(LS_PORTFOLIO_API_CREDS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PhoneApiCreds>) : {}
  } catch {
    return {}
  }
}

let deletedIds: Set<string> = loadDeletedIds()
let phoneApiCreds: Record<string, PhoneApiCreds> = loadPhoneApiCreds()
let syncing = false
let started = false
let syncedBackendOnce = false
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((fn) => fn())
}

function saveStoredSources(): void {
  writePersisted(LS_PORTFOLIO_KEY, JSON.stringify(sources))
}

function saveDeletedIds(): void {
  writePersisted(LS_PORTFOLIO_DEL_KEY, JSON.stringify(Array.from(deletedIds).slice(-50)))
}

function savePhoneApiCreds(): void {
  writePersisted(LS_PORTFOLIO_API_CREDS_KEY, JSON.stringify(phoneApiCreds))
}

function maskApiKey(k: string): string {
  const t = (k || '').trim()
  if (!t) return ''
  if (t.length <= 8) return '••••'
  return `${t.slice(0, 4)}…${t.slice(-4)}`
}

function isHostedBackend(): boolean {
  const st = store.getState()
  if (st.hostedMode) return true
  return /:\/\/api\.om3ga\.ai(\/|$)/i.test(st.backendUrl || '')
}

function dedupeClientSources(list: PortfolioSource[]): PortfolioSource[] {
  const out: PortfolioSource[] = []
  const seenIds = new Set<string>()
  for (const s of list) {
    if (!s || !s.id || deletedIds.has(s.id) || seenIds.has(s.id)) continue
    seenIds.add(s.id)
    out.push(s)
  }
  return out
}

registerPersistedKey(LS_PORTFOLIO_KEY, () => {
  const loaded = loadStoredSources()
  if (loaded.length > 0 || sources.length === 0) {
    sources = dedupeClientSources(loaded)
    emit()
  }
})

registerPersistedKey(LS_PORTFOLIO_CFG_KEY, () => {
  filterCfg = loadFilterCfg()
  emit()
})

registerPersistedKey(LS_PORTFOLIO_API_CREDS_KEY, () => {
  phoneApiCreds = loadPhoneApiCreds()
  emit()
})

registerPersistedKey(LS_PORTFOLIO_DEL_KEY, () => {
  deletedIds = loadDeletedIds()
  const filtered = sources.filter((s) => !deletedIds.has(s.id))
  if (filtered.length !== sources.length) {
    sources = filtered
    emit()
  }
})

export function subscribePortfolio(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function getPortfolioSources(): PortfolioSource[] {
  return sources
}

export function isPortfolioSyncing(): boolean {
  return syncing
}

export function getPortfolioMinUsd(): number {
  return filterCfg.minUsdThreshold
}

export function setPortfolioMinUsd(minUsd: number): void {
  filterCfg = { minUsdThreshold: Math.max(0, minUsd) }
  writePersisted(LS_PORTFOLIO_CFG_KEY, JSON.stringify(filterCfg))
  void pushMetaToServer()
  emit()
}

export function getAllPortfolioSymbols(): string[] {
  const syms = new Set<string>()
  for (const s of sources) {
    for (const [k, qty] of Object.entries(s.holdings ?? {})) {
      const up = k.trim().toUpperCase()
      if (up && qty > 0 && !STABLE_ONE_USD.has(up)) syms.add(up)
    }
  }
  return Array.from(syms)
}

function backendCfg(): { baseUrl: string; headers: Record<string, string> } {
  const { backendUrl, token } = store.getState()
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) h['Authorization'] = `Bearer ${token}`
  return { baseUrl: (backendUrl || '').replace(/\/+$/, ''), headers: h }
}

async function fetchJsonWithTimeout(url: string, init: RequestInit, ms = 6500): Promise<Response> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: ctl.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function flushDeletedIdsOnServer(): Promise<void> {
  if (isHostedBackend()) return
  const { baseUrl, headers } = backendCfg()
  if (!baseUrl || deletedIds.size === 0) return
  for (const delId of Array.from(deletedIds)) {
    try {
      await fetchJsonWithTimeout(`${baseUrl}/api/portfolio/sources/${encodeURIComponent(delId)}`, {
        method: 'DELETE',
        headers,
      }, 4500)
    } catch {}
  }
}

async function pushNonApiSourceToServer(src: PortfolioSource): Promise<void> {
  if (isHostedBackend()) return
  const { baseUrl, headers } = backendCfg()
  if (!baseUrl || src.type === 'api') return
  try {
    await fetchJsonWithTimeout(`${baseUrl}/api/portfolio/sources`, {
      method: 'POST',
      headers,
      body: JSON.stringify(src),
    })
  } catch {}
}

async function pushMetaToServer(): Promise<void> {
  if (isHostedBackend()) return
  const { baseUrl, headers } = backendCfg()
  if (!baseUrl) return
  try {
    await fetchJsonWithTimeout(`${baseUrl}/api/portfolio/meta`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        minUsdThreshold: filterCfg.minUsdThreshold,
        orderedIds: sources.map((s) => s.id),
        accountUpdates: sources.map((s) => ({
          id: s.id,
          coinOrder: s.coinOrder ?? [],
          hiddenCoins: s.hiddenCoins ?? [],
        })),
      }),
    })
  } catch {}
}

function normalizeCoinOrder(existingOrder: string[] | undefined, holdings: Record<string, number>): string[] {
  const keys = Object.keys(holdings).filter((k) => (holdings[k] ?? 0) > 0).map((k) => k.trim().toUpperCase())
  const base = Array.isArray(existingOrder)
    ? existingOrder.map((k) => k.trim().toUpperCase()).filter((k) => keys.includes(k))
    : []
  for (const k of keys) {
    if (!base.includes(k)) base.push(k)
  }
  return base
}

export function parseHoldingsTextOrCsv(raw: string): Record<string, number> {
  const out: Record<string, number> = {}
  const text = (raw || '').trim()
  if (!text) return out
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return out

  const headerLower = lines[0]!.toLowerCase()
  if (headerLower.includes('output currency') && headerLower.includes('output amount')) {
    const cols = lines[0]!.split(',').map((c) => c.trim().replace(/^"|"$/g, '').toLowerCase())
    const idxType = cols.findIndex((c) => c === 'type')
    const idxInCur = cols.findIndex((c) => c === 'input currency')
    const idxInAmt = cols.findIndex((c) => c === 'input amount')
    const idxOutCur = cols.findIndex((c) => c === 'output currency')
    const idxOutAmt = cols.findIndex((c) => c === 'output amount')

    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i]!.split(',').map((c) => c.trim().replace(/^"|"$/g, ''))
      const txType = (idxType >= 0 ? parts[idxType] : '')?.toLowerCase() ?? ''
      const inCur = (idxInCur >= 0 ? parts[idxInCur] : '')?.toUpperCase() ?? ''
      const inAmt = Number(idxInAmt >= 0 ? parts[idxInAmt] : 0)
      const outCur = (idxOutCur >= 0 ? parts[idxOutCur] : '')?.toUpperCase() ?? ''
      const outAmt = Number(idxOutAmt >= 0 ? parts[idxOutAmt] : 0)
      if (txType.includes('locking') || txType.includes('unlocking')) continue
      if (outCur && Number.isFinite(outAmt) && outAmt !== 0) out[outCur] = (out[outCur] ?? 0) + outAmt
      if (
        inCur &&
        Number.isFinite(inAmt) &&
        inAmt !== 0 &&
        (txType.includes('exchange') || txType.includes('withdraw') || txType.includes('sell'))
      ) {
        out[inCur] = (out[inCur] ?? 0) - Math.abs(inAmt)
      }
    }
    for (const k of Object.keys(out)) {
      if ((out[k] ?? 0) <= 0.000001) delete out[k]
    }
    return out
  }

  const chunks = text.split(/[\r\n;]+/)
  for (const chunk of chunks) {
    const subPairs =
      chunk.includes(',') && !/^\s*[A-Za-z0-9]{2,10}\s*,\s*[\d.]+\s*$/.test(chunk)
        ? chunk.split(',')
        : [chunk]
    for (const item of subPairs) {
      const m = item.trim().match(/^([A-Za-z0-9]{2,10})\s*[:=\s,]+\s*([0-9]+(?:\.[0-9]+)?)$/)
      if (m) {
        const sym = m[1]!.toUpperCase()
        const qty = Number(m[2])
        if (sym && Number.isFinite(qty) && qty > 0) out[sym] = qty
      }
    }
  }
  return out
}

export function formatHoldingsForEdit(holdings: Record<string, number>): string {
  return Object.entries(holdings)
    .filter(([, q]) => q > 0)
    .map(([sym, q]) => `${sym} ${Number(q.toFixed(6))}`)
    .join('\n')
}

export function saveManualSource(
  label: string,
  holdingsText: string,
  existingId?: string
): { ok: boolean; error?: string } {
  const cleanLabel = label.trim() || 'Nexo'
  const holdings = parseHoldingsTextOrCsv(holdingsText)
  if (Object.keys(holdings).length === 0) {
    return { ok: false, error: 'Enter at least one coin and quantity (example: XRP 100000)' }
  }
  const prev =
    (existingId ? sources.find((s) => s.id === existingId) : undefined) ??
    sources.find((s) => s.type === 'manual' && s.label.toLowerCase() === cleanLabel.toLowerCase())
  const id = prev?.id || existingId || `manual-${Date.now().toString(36)}`
  deletedIds.delete(id)
  saveDeletedIds()

  const entry: PortfolioSource = {
    id,
    label: cleanLabel,
    type: 'manual',
    holdings,
    coinOrder: Object.keys(holdings).map((k) => k.trim().toUpperCase()),
    hiddenCoins: prev?.hiddenCoins ?? [],
    lastSyncedAt: Date.now(),
    lastError: null,
  }
  sources = prev ? sources.map((s) => (s.id === id ? entry : s)) : [...sources, entry]
  sources = dedupeClientSources(sources)
  saveStoredSources()
  void pushNonApiSourceToServer(entry)
  emit()
  return { ok: true }
}

function extractAddress(chain: WalletChain, raw: string): string {
  const s = raw.trim()
  if (chain === 'ETH') {
    const m = s.match(/0x[a-fA-F0-9]{40}/)
    return m ? m[0] : s
  }
  if (chain === 'BTC') {
    const m = s.match(/\b(bc1[a-zA-HJ-NP-Z0-9]{25,89}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/)
    return m ? m[1]! : s
  }
  if (chain === 'XRP') {
    const m = s.match(/\b(r[1-9A-HJ-NP-Za-km-z]{24,34})\b/)
    return m ? m[1]! : s
  }
  const parts = s.split('/').filter(Boolean)
  return parts[parts.length - 1] ?? s
}

async function fetchPublicWalletBalance(chain: WalletChain, rawInput: string): Promise<Record<string, number>> {
  const addr = extractAddress(chain, rawInput)
  if (!addr) throw new Error('Invalid wallet address or explorer link')
  if (chain === 'BTC') {
    const res = await fetch(`https://mempool.space/api/address/${encodeURIComponent(addr)}`)
    if (!res.ok) throw new Error('BTC address lookup failed')
    const d = await res.json()
    const btc = Math.max(0, (Number(d?.chain_stats?.funded_txo_sum ?? 0) - Number(d?.chain_stats?.spent_txo_sum ?? 0)) / 1e8)
    return btc > 0 ? { BTC: btc } : {}
  }
  if (chain === 'XRP') {
    const res = await fetch('https://xrplcluster.com/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'account_info', params: [{ account: addr, ledger_index: 'validated' }] }),
    })
    if (!res.ok) throw new Error('XRP Ledger lookup failed')
    const d = await res.json()
    const xrp = Math.max(0, Number(d?.result?.account_data?.Balance ?? 0) / 1e6)
    return xrp > 0 ? { XRP: xrp } : {}
  }
  if (chain === 'ETH') {
    const res = await fetch('https://ethereum-rpc.publicnode.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [addr, 'latest'] }),
    })
    if (!res.ok) throw new Error('ETH RPC lookup failed')
    const d = await res.json()
    const eth = Number(BigInt(String(d?.result ?? '0x0'))) / 1e18
    return eth > 0 ? { ETH: eth } : {}
  }
  const res = await fetch('https://solana-rpc.publicnode.com', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [addr] }),
  })
  if (!res.ok) throw new Error('Solana RPC lookup failed')
  const d = await res.json()
  const sol = Math.max(0, Number(d?.result?.value ?? 0) / 1e9)
  return sol > 0 ? { SOL: sol } : {}
}

export async function addOrSyncWalletSource(
  label: string,
  chain: WalletChain,
  addressOrUrl: string,
  existingId?: string
): Promise<{ ok: boolean; error?: string }> {
  const id = existingId || `wallet-${Date.now().toString(36)}`
  deletedIds.delete(id)
  saveDeletedIds()
  syncing = true
  emit()
  try {
    const holdings = await fetchPublicWalletBalance(chain, addressOrUrl)
    const entry: PortfolioSource = {
      id,
      label: label.trim() || `${chain} Wallet`,
      type: 'wallet',
      chain,
      addressOrUrl: addressOrUrl.trim(),
      holdings,
      coinOrder: Object.keys(holdings),
      hiddenCoins: [],
      lastSyncedAt: Date.now(),
      lastError: null,
    }
    const exists = sources.some((s) => s.id === id)
    sources = exists ? sources.map((s) => (s.id === id ? entry : s)) : [...sources, entry]
    saveStoredSources()
    void pushNonApiSourceToServer(entry)
    syncing = false
    emit()
    return { ok: true }
  } catch (err) {
    syncing = false
    emit()
    return { ok: false, error: (err as Error).message || 'Wallet lookup failed' }
  }
}

function mergeWithServerVault(serverList: any[], serverMinUsd?: number): void {
  if (!Array.isArray(serverList)) return
  if (typeof serverMinUsd === 'number' && serverMinUsd >= 0 && filterCfg.minUsdThreshold === 1) {
    filterCfg = { minUsdThreshold: serverMinUsd }
    writePersisted(LS_PORTFOLIO_CFG_KEY, JSON.stringify(filterCfg))
  }

  const localById = new Map(sources.map((s) => [s.id, s]))
  const serverMapped: PortfolioSource[] = []

  for (const raw of serverList) {
    const id = String(raw?.id ?? '')
    if (!id || deletedIds.has(id)) continue
    const prev = localById.get(id)
    const stype: PortfolioSourceType =
      raw.type === 'manual' ? 'manual' : raw.type === 'wallet' ? 'wallet' : 'api'
    const holdings = (raw.holdings && typeof raw.holdings === 'object' ? raw.holdings : {}) as Record<string, number>
    serverMapped.push({
      id,
      label: String(raw.label || prev?.label || 'Kraken'),
      type: stype,
      provider: raw.provider === 'nexo-pro' ? 'nexo-pro' : raw.provider === 'kraken' ? 'kraken' : undefined,
      keyPreview: raw.keyPreview ? String(raw.keyPreview) : undefined,
      chain: raw.chain,
      addressOrUrl: raw.addressOrUrl,
      holdings,
      coinOrder: normalizeCoinOrder(
        Array.isArray(raw.coinOrder) && raw.coinOrder.length > 0 ? raw.coinOrder : prev?.coinOrder,
        holdings
      ),
      hiddenCoins:
        Array.isArray(raw.hiddenCoins) && raw.hiddenCoins.length > 0
          ? raw.hiddenCoins
          : prev?.hiddenCoins ?? [],
      lastSyncedAt: typeof raw.lastSyncedAt === 'number' ? raw.lastSyncedAt : prev?.lastSyncedAt ?? null,
      lastError: raw.lastError ? String(raw.lastError) : null,
    })
  }

  const serverIds = new Set(serverMapped.map((s) => s.id))
  const serverLabels = new Set(serverMapped.map((s) => `${s.type}:${s.label.trim().toLowerCase()}`))

  const localUnsyncedNonApi: PortfolioSource[] = []
  for (const loc of sources) {
    if (loc.type !== 'api' && !deletedIds.has(loc.id)) {
      const sig = `${loc.type}:${loc.label.trim().toLowerCase()}`
      if (!serverIds.has(loc.id) && !serverLabels.has(sig)) {
        localUnsyncedNonApi.push(loc)
        void pushNonApiSourceToServer(loc)
      }
    }
  }

  sources = dedupeClientSources([...serverMapped, ...localUnsyncedNonApi])
  saveStoredSources()
}

async function statelessSyncApiCreds(
  provider: 'kraken' | 'nexo-pro',
  apiKey: string,
  apiSecret: string
): Promise<{ ok: boolean; holdings?: Record<string, number>; error?: string }> {
  const { baseUrl, headers } = backendCfg()
  if (!baseUrl) return { ok: false, error: 'Connect your OM3GA backend in Settings first.' }
  const res = await fetchJsonWithTimeout(
    `${baseUrl}/api/portfolio/stateless-sync`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ provider, apiKey, apiSecret }),
    },
    10000
  )
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.ok) {
    return { ok: false, error: String(data?.error || `Sync HTTP ${res.status}`) }
  }
  return { ok: true, holdings: (data.holdings ?? {}) as Record<string, number> }
}

export async function saveApiSourceOnServer(params: {
  id?: string
  provider: 'kraken' | 'nexo-pro'
  label: string
  apiKey: string
  apiSecret: string
}): Promise<{ ok: boolean; error?: string }> {
  const { baseUrl, headers } = backendCfg()
  if (!baseUrl) {
    return {
      ok: false,
      error: 'Connect your OM3GA server in Settings first (or use Manual/CSV below for offline mode).',
    }
  }
  if (params.id) {
    deletedIds.delete(params.id)
    saveDeletedIds()
  }
  syncing = true
  emit()
  try {
    if (isHostedBackend()) {
      const cleanLabel = params.label.trim() || (params.provider === 'nexo-pro' ? 'Nexo Pro' : 'Kraken')
      const cleanKey = params.apiKey.trim()
      const cleanSecret = params.apiSecret.trim()
      const syncRes = await statelessSyncApiCreds(params.provider, cleanKey, cleanSecret)
      if (!syncRes.ok) {
        syncing = false
        emit()
        return { ok: false, error: syncRes.error || 'Exchange sync failed' }
      }
      const prev =
        (params.id ? sources.find((s) => s.id === params.id) : undefined) ??
        sources.find(
          (s) =>
            s.type === 'api' &&
            (s.provider ?? 'kraken') === params.provider &&
            s.label.toLowerCase() === cleanLabel.toLowerCase()
        )
      const id = prev?.id || params.id || `api-${Date.now().toString(36)}`
      const holdings = syncRes.holdings ?? {}
      const entry: PortfolioSource = {
        id,
        label: cleanLabel,
        type: 'api',
        provider: params.provider,
        keyPreview: maskApiKey(cleanKey),
        holdings,
        coinOrder: normalizeCoinOrder(prev?.coinOrder, holdings),
        hiddenCoins: prev?.hiddenCoins ?? [],
        lastSyncedAt: Date.now(),
        lastError: null,
      }
      phoneApiCreds = {
        ...phoneApiCreds,
        [id]: { provider: params.provider, apiKey: cleanKey, apiSecret: cleanSecret },
      }
      savePhoneApiCreds()
      sources = prev ? sources.map((s) => (s.id === id ? entry : s)) : [entry, ...sources]
      sources = dedupeClientSources(sources)
      saveStoredSources()
      syncing = false
      emit()
      return { ok: true }
    }

    const res = await fetchJsonWithTimeout(`${baseUrl}/api/portfolio/sources`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...params, type: 'api' }),
    }, 10000)
    const data = await res.json()
    if (!res.ok && data?.error) {
      syncing = false
      emit()
      return { ok: false, error: String(data.error) }
    }
    mergeWithServerVault(data?.sources ?? [], data?.minUsdThreshold)
    syncing = false
    emit()
    if (data?.error) return { ok: false, error: String(data.error) }
    return { ok: true }
  } catch (err) {
    syncing = false
    emit()
    return { ok: false, error: (err as Error).message || 'Could not reach backend server' }
  }
}

export async function removePortfolioSource(id: string): Promise<void> {
  deletedIds.add(id)
  saveDeletedIds()
  if (phoneApiCreds[id]) {
    const nextCreds = { ...phoneApiCreds }
    delete nextCreds[id]
    phoneApiCreds = nextCreds
    savePhoneApiCreds()
  }
  sources = sources.filter((s) => s.id !== id)
  saveStoredSources()
  emit()

  if (isHostedBackend()) {
    deletedIds.delete(id)
    saveDeletedIds()
    return
  }

  const { baseUrl, headers } = backendCfg()
  if (baseUrl) {
    try {
      const res = await fetchJsonWithTimeout(`${baseUrl}/api/portfolio/sources/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      })
      if (res.ok) {
        deletedIds.delete(id)
        saveDeletedIds()
      }
    } catch {}
  }
}

export async function syncAllPortfolioSources(forceApiSync = false): Promise<void> {
  if (syncing) return
  await waitForPersistenceHydration()

  const { baseUrl, headers } = backendCfg()
  syncing = true
  emit()

  if (baseUrl && isHostedBackend()) {
    const apiSources = sources.filter((s) => s.type === 'api')
    for (const src of apiSources) {
      const creds = phoneApiCreds[src.id]
      if (!creds) continue
      if (!forceApiSync && src.lastSyncedAt) continue
      try {
        const r = await statelessSyncApiCreds(creds.provider, creds.apiKey, creds.apiSecret)
        if (r.ok && r.holdings) {
          sources = sources.map((s) =>
            s.id === src.id
              ? {
                  ...s,
                  holdings: r.holdings!,
                  coinOrder: normalizeCoinOrder(s.coinOrder, r.holdings!),
                  lastSyncedAt: Date.now(),
                  lastError: null,
                }
              : s
          )
        } else if (r.error) {
          sources = sources.map((s) => (s.id === src.id ? { ...s, lastError: r.error! } : s))
        }
      } catch {}
    }
    syncedBackendOnce = true
  } else if (baseUrl) {
    try {
      await flushDeletedIdsOnServer()

      const endpoint = forceApiSync
        ? `${baseUrl}/api/portfolio/sync`
        : `${baseUrl}/api/portfolio/sources`
      const res = await fetchJsonWithTimeout(endpoint, {
        method: forceApiSync ? 'POST' : 'GET',
        headers,
        body: forceApiSync ? JSON.stringify({}) : undefined,
      }, 9000)
      if (res.ok) {
        const d = await res.json()
        if (Array.isArray(d?.sources)) {
          mergeWithServerVault(d.sources, d?.minUsdThreshold)
          syncedBackendOnce = true
        }
      }
    } catch {}
  }

  const wallets = sources.filter((s) => s.type === 'wallet' && s.chain && s.addressOrUrl)
  let walletChanged = false
  for (const w of wallets) {
    try {
      const h = await fetchPublicWalletBalance(w.chain!, w.addressOrUrl!)
      sources = sources.map((s) =>
        s.id === w.id ? { ...s, holdings: h, lastSyncedAt: Date.now(), lastError: null } : s
      )
      walletChanged = true
    } catch {}
  }

  if (sources.length > 0 || walletChanged) {
    saveStoredSources()
  }
  syncing = false
  emit()
}

export function startPortfolioEngine(onUpdate?: () => void): () => void {
  if (onUpdate) listeners.add(onUpdate)
  if (!started) {
    started = true
    void syncAllPortfolioSources(false)

    store.subscribe(() => {
      const url = store.getState().backendUrl
      if (url && !syncedBackendOnce && !syncing) {
        void syncAllPortfolioSources(false)
      }
    })

    setInterval(() => {
      void syncAllPortfolioSources(true)
    }, 5 * 60_000)
  }
  return () => {
    if (onUpdate) listeners.delete(onUpdate)
  }
}

export function movePortfolioAccount(id: string, dir: -1 | 1): void {
  const idx = sources.findIndex((s) => s.id === id)
  if (idx < 0) return
  const target = idx + dir
  if (target < 0 || target >= sources.length) return
  const copy = [...sources]
  const [picked] = copy.splice(idx, 1)
  copy.splice(target, 0, picked!)
  sources = copy
  saveStoredSources()
  void pushMetaToServer()
  emit()
}

export function movePortfolioCoin(accountId: string, symbol: string, dir: -1 | 1): void {
  const src = sources.find((s) => s.id === accountId)
  if (!src) return
  const symUp = symbol.trim().toUpperCase()
  const currentOrder = normalizeCoinOrder(src.coinOrder, src.holdings)
  const idx = currentOrder.indexOf(symUp)
  if (idx < 0) return
  const target = idx + dir
  if (target < 0 || target >= currentOrder.length) return
  const nextOrder = [...currentOrder]
  const [picked] = nextOrder.splice(idx, 1)
  nextOrder.splice(target, 0, picked!)
  sources = sources.map((s) => (s.id === accountId ? { ...s, coinOrder: nextOrder } : s))
  saveStoredSources()
  void pushMetaToServer()
  emit()
}

export function togglePortfolioCoinHidden(accountId: string, symbol: string): void {
  const sym = symbol.trim().toUpperCase()
  sources = sources.map((s) => {
    if (s.id !== accountId) return s
    const set = new Set((s.hiddenCoins ?? []).map((x) => x.toUpperCase()))
    if (set.has(sym)) set.delete(sym)
    else set.add(sym)
    return { ...s, hiddenCoins: Array.from(set) }
  })
  saveStoredSources()
  void pushMetaToServer()
  emit()
}

export function computePortfolioSummary(
  getQuote: (sym: string) => { price: number | null; pct24h: number | null } | undefined
): PortfolioSummary {
  if (sources.length === 0) {
    return { hasSources: false, totalUsd: 0, totalPct24h: null, accounts: [] }
  }

  const minUsd = filterCfg.minUsdThreshold
  let grandTotal = 0
  let grandWeightedPctNum = 0
  let grandWeightedBase = 0
  const accounts: PortfolioAccountComputed[] = []

  for (const src of sources) {
    let acctTotal = 0
    let acctPctNum = 0
    let acctPctBase = 0
    const visibleItems: PortfolioHoldingLine[] = []
    const hiddenItems: PortfolioHoldingLine[] = []
    let dustCount = 0
    const hiddenSet = new Set((src.hiddenCoins ?? []).map((x) => x.toUpperCase()))

    for (const [rawSym, qty] of Object.entries(src.holdings ?? {})) {
      const sym = rawSym.trim().toUpperCase()
      if (!sym || !Number.isFinite(qty) || qty <= 0) continue

      const isStable = STABLE_ONE_USD.has(sym)
      const q = isStable ? { price: 1, pct24h: 0 } : getQuote(sym)
      const hasPrice = q?.price != null && Number.isFinite(q.price) && q.price > 0
      const price = hasPrice ? q!.price! : 0
      const usdVal = qty * price
      const pct = q?.pct24h ?? null

      if (minUsd > 0) {
        if (hasPrice && usdVal < minUsd) {
          dustCount++
          continue
        }
        if (!hasPrice && qty < 0.01) {
          dustCount++
          continue
        }
      }

      const lineItem: PortfolioHoldingLine = {
        symbol: sym,
        amount: qty,
        usdValue: usdVal,
        pct24h: pct,
      }

      if (hiddenSet.has(sym)) {
        hiddenItems.push(lineItem)
        continue
      }

      acctTotal += usdVal
      if (usdVal > 0 && pct != null && Number.isFinite(pct)) {
        acctPctNum += usdVal * pct
        acctPctBase += usdVal
      }
      visibleItems.push(lineItem)
    }

    const orderList = Array.isArray(src.coinOrder) ? src.coinOrder : []
    const sorter = (a: PortfolioHoldingLine, b: PortfolioHoldingLine) => {
      const ia = orderList.indexOf(a.symbol)
      const ib = orderList.indexOf(b.symbol)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return b.usdValue - a.usdValue
    }
    visibleItems.sort(sorter)
    hiddenItems.sort(sorter)

    const acctPct = acctPctBase > 0 ? acctPctNum / acctPctBase : null
    grandTotal += acctTotal
    if (acctPctBase > 0) {
      grandWeightedPctNum += acctPctNum
      grandWeightedBase += acctPctBase
    }

    accounts.push({
      id: src.id,
      label: src.label,
      type: src.type,
      provider: src.provider,
      keyPreview: src.keyPreview,
      usdTotal: acctTotal,
      pct24h: acctPct,
      items: visibleItems,
      hiddenItems,
      dustCount,
      lastError: src.lastError,
    })
  }

  return {
    hasSources: true,
    totalUsd: grandTotal,
    totalPct24h: grandWeightedBase > 0 ? grandWeightedPctNum / grandWeightedBase : null,
    accounts,
  }
}

export function formatUsdTotal(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '$0'
  if (val >= 1000) return '$' + Math.round(val).toLocaleString()
  return '$' + val.toFixed(2)
}

export function formatCoinAmount(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0'
  if (val >= 100) {
    return Number.isInteger(val)
      ? val.toLocaleString()
      : val.toLocaleString(undefined, { maximumFractionDigits: 2 })
  }
  if (val >= 1) {
    return Number(val.toFixed(4)).toLocaleString(undefined, { maximumFractionDigits: 4 })
  }
  return Number(val.toFixed(6)).toString()
}

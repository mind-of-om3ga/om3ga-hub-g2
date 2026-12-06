import { createHash, createHmac, randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { getTenantDataDir, getTenantFile, isHostedMode } from './tenants.ts'
import type { Request, Response } from 'express'

export type ApiProvider = 'kraken' | 'nexo-pro'
export type SourceKind = 'api' | 'manual' | 'wallet'

interface StoredPortfolioSource {
  id: string
  type?: SourceKind
  provider?: ApiProvider
  label: string
  apiKey?: string
  apiSecret?: string
  chain?: 'BTC' | 'ETH' | 'XRP' | 'SOL'
  addressOrUrl?: string
  holdings: Record<string, number>
  coinOrder?: string[]
  hiddenCoins?: string[]
  lastSyncedAt: number | null
  lastError: string | null
}

interface StoredPortfolioMeta {
  minUsdThreshold: number
}

const storePath = () => getTenantFile('portfolio-sources.json')
const metaPath = () => getTenantFile('portfolio-meta.json')

function loadSources(): StoredPortfolioSource[] {
  try {
    const p = storePath()
    if (!existsSync(p)) return []
    const parsed = JSON.parse(readFileSync(p, 'utf8'))
    return Array.isArray(parsed) ? (parsed as StoredPortfolioSource[]) : []
  } catch {
    return []
  }
}

function saveSources(list: StoredPortfolioSource[]): void {
  getTenantDataDir()
  const p = storePath()
  if (existsSync(p)) {
    try { copyFileSync(p, `${p}.bak`) } catch {}
  }
  writeFileSync(p, JSON.stringify(list, null, 2), { mode: 0o600 })
  try { chmodSync(p, 0o600) } catch {}
}

function loadMeta(): StoredPortfolioMeta {
  try {
    const p = metaPath()
    if (!existsSync(p)) return { minUsdThreshold: 1 }
    const parsed = JSON.parse(readFileSync(p, 'utf8'))
    const min = Number(parsed?.minUsdThreshold)
    return { minUsdThreshold: Number.isFinite(min) && min >= 0 ? min : 1 }
  } catch {
    return { minUsdThreshold: 1 }
  }
}

function saveMeta(meta: StoredPortfolioMeta): void {
  getTenantDataDir()
  const p = metaPath()
  writeFileSync(p, JSON.stringify(meta, null, 2), { mode: 0o600 })
  try { chmodSync(p, 0o600) } catch {}
}

function maskKey(k?: string): string {
  const t = (k || '').trim()
  if (!t) return ''
  if (t.length <= 8) return '••••'
  return `${t.slice(0, 4)}…${t.slice(-4)}`
}

function normalizeKrakenAsset(raw: string): string {
  let sym = raw.trim().toUpperCase()
  sym = sym.replace(/(\d+)?\.[A-Z]+$/, '')
  if (sym === 'ETH2') sym = 'ETH'
  const legacyMap: Record<string, string> = {
    XXBT: 'BTC', XBT: 'BTC', XETH: 'ETH', XXRP: 'XRP', XXLM: 'XLM',
    XLTC: 'LTC', XXDG: 'DOGE', XDG: 'DOGE', XZEC: 'ZEC', XXMR: 'XMR',
    XETC: 'ETC', XREP: 'REP', ZUSD: 'USD', ZEUR: 'EUR', ZGBP: 'GBP', ZCAD: 'CAD',
  }
  if (legacyMap[sym]) return legacyMap[sym]!
  if (sym.length === 4 && (sym.startsWith('X') || sym.startsWith('Z'))) {
    const stripped = sym.slice(1)
    if (legacyMap[stripped]) return legacyMap[stripped]!
  }
  return sym
}

async function fetchKrakenReadOnlyBalances(apiKey: string, apiSecret: string): Promise<Record<string, number>> {
  const path = '/0/private/Balance'
  const nonce = String(Date.now() * 1000)
  const bodyStr = `nonce=${nonce}`
  let secretBuf: Buffer
  try {
    secretBuf = Buffer.from(apiSecret.trim(), 'base64')
  } catch {
    throw new Error('Invalid Kraken API Secret (must be base64 string from Kraken Pro)')
  }
  const hash = createHash('sha256').update(nonce + bodyStr).digest()
  const sig = createHmac('sha512', secretBuf)
    .update(Buffer.concat([Buffer.from(path, 'utf8'), hash]))
    .digest('base64')

  const res = await fetch(`https://api.kraken.com${path}`, {
    method: 'POST',
    headers: {
      'API-Key': apiKey.trim(),
      'API-Sign': sig,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: bodyStr,
  })
  if (!res.ok) throw new Error(`Kraken HTTP ${res.status}`)
  const data = (await res.json()) as { error?: string[]; result?: Record<string, string> }
  if (Array.isArray(data.error) && data.error.length > 0) {
    throw new Error(data.error.join(', '))
  }
  const holdings: Record<string, number> = {}
  for (const [rawAsset, rawAmt] of Object.entries(data.result ?? {})) {
    const qty = Number(rawAmt)
    if (!Number.isFinite(qty) || qty <= 0.000001) continue
    if (rawAsset.toUpperCase() === 'KFEE') continue
    const sym = normalizeKrakenAsset(rawAsset)
    if (!sym || sym === 'EUR' || sym === 'GBP' || sym === 'CAD') continue
    holdings[sym] = (holdings[sym] ?? 0) + qty
  }
  return holdings
}

async function fetchNexoProReadOnlyBalances(apiKey: string, apiSecret: string): Promise<Record<string, number>> {
  const nonce = String(Date.now())
  const sig = createHmac('sha256', apiSecret.trim()).update(nonce).digest('base64')
  const res = await fetch('https://pro-api.nexo.io/api/v1/accountSummary', {
    method: 'GET',
    headers: {
      'X-API-KEY': apiKey.trim(),
      'X-NONCE': nonce,
      'X-SIGNATURE': sig,
      Accept: 'application/json',
    },
  })
  if (!res.ok) throw new Error(`Nexo Pro HTTP ${res.status}`)
  const data = (await res.json()) as { balances?: Array<{ assetName?: string; totalBalance?: string | number }> }
  const holdings: Record<string, number> = {}
  for (const b of data.balances ?? []) {
    const sym = String(b.assetName ?? '').trim().toUpperCase()
    const qty = Number(b.totalBalance)
    if (!sym || !Number.isFinite(qty) || qty <= 0.000001) continue
    holdings[sym] = (holdings[sym] ?? 0) + qty
  }
  return holdings
}

async function syncSingleApiSource(src: StoredPortfolioSource): Promise<StoredPortfolioSource> {
  if ((src.type ?? 'api') !== 'api' || !src.apiKey || !src.apiSecret) return src
  try {
    const holdings =
      src.provider === 'nexo-pro'
        ? await fetchNexoProReadOnlyBalances(src.apiKey, src.apiSecret)
        : await fetchKrakenReadOnlyBalances(src.apiKey, src.apiSecret)
    return { ...src, type: 'api', holdings, lastSyncedAt: Date.now(), lastError: null }
  } catch (err) {
    return { ...src, type: 'api', lastError: (err as Error).message || 'Sync failed' }
  }
}

function serializePublic(list: StoredPortfolioSource[]) {
  return list.map((s) => {
    const srcType: SourceKind = s.type ?? 'api'
    return {
      id: s.id,
      type: srcType,
      provider: s.provider,
      label: s.label,
      keyPreview: srcType === 'api' ? maskKey(s.apiKey) : undefined,
      chain: s.chain,
      addressOrUrl: s.addressOrUrl,
      holdings: s.holdings ?? {},
      coinOrder: Array.isArray(s.coinOrder) ? s.coinOrder : [],
      hiddenCoins: Array.isArray(s.hiddenCoins) ? s.hiddenCoins : [],
      lastSyncedAt: s.lastSyncedAt ?? null,
      lastError: s.lastError ?? null,
    }
  })
}

export function portfolioGetHandler(_req: Request, res: Response): void {
  if (isHostedMode()) {
    res.json({ sources: [], minUsdThreshold: 1, statelessOnly: true })
    return
  }
  res.json({
    sources: serializePublic(loadSources()),
    minUsdThreshold: loadMeta().minUsdThreshold,
  })
}

export async function portfolioSaveHandler(req: Request, res: Response): Promise<void> {
  if (isHostedMode()) {
    res.status(403).json({ error: 'stateless_only_in_hosted_mode' })
    return
  }
  const list = loadSources()
  const reqType: SourceKind =
    req.body?.type === 'manual' ? 'manual' : req.body?.type === 'wallet' ? 'wallet' : 'api'

  if (reqType === 'manual' || reqType === 'wallet') {
    const labelClean = String(req.body?.label ?? 'Nexo').trim() || 'Nexo'
    const reqId = String(req.body?.id ?? '').trim()
    const prev =
      list.find((x) => x.id === reqId) ??
      list.find((x) => (x.type ?? 'api') === reqType && x.label.toLowerCase() === labelClean.toLowerCase())
    const id = prev?.id || reqId || `${reqType}-${randomUUID().slice(0, 8)}`
    const holdings =
      req.body?.holdings && typeof req.body.holdings === 'object'
        ? (req.body.holdings as Record<string, number>)
        : prev?.holdings ?? {}

    const entry: StoredPortfolioSource = {
      id,
      type: reqType,
      label: labelClean,
      chain: req.body?.chain ?? prev?.chain,
      addressOrUrl: req.body?.addressOrUrl ?? prev?.addressOrUrl,
      holdings,
      coinOrder: Array.isArray(req.body?.coinOrder) ? req.body.coinOrder : prev?.coinOrder ?? Object.keys(holdings),
      hiddenCoins: Array.isArray(req.body?.hiddenCoins) ? req.body.hiddenCoins : prev?.hiddenCoins ?? [],
      lastSyncedAt: Date.now(),
      lastError: null,
    }
    const exists = list.some((x) => x.id === id)
    const next = exists ? list.map((x) => (x.id === id ? entry : x)) : [...list, entry]
    saveSources(next)
    res.json({ ok: true, sources: serializePublic(next), minUsdThreshold: loadMeta().minUsdThreshold })
    return
  }

  const provider: ApiProvider = req.body?.provider === 'nexo-pro' ? 'nexo-pro' : 'kraken'
  const label = String(req.body?.label ?? '').trim() || (provider === 'nexo-pro' ? 'Nexo Pro' : 'Kraken')
  const apiKey = String(req.body?.apiKey ?? '').trim()
  const apiSecret = String(req.body?.apiSecret ?? '').trim()
  const existingId = req.body?.id ? String(req.body.id).trim() : ''

  if (!apiKey || !apiSecret) {
    res.status(400).json({ error: 'Read-only API Key and Secret are required' })
    return
  }

  const matchedPrev =
    (existingId ? list.find((x) => x.id === existingId) : undefined) ??
    list.find(
      (x) =>
        (x.type ?? 'api') === 'api' &&
        (x.provider ?? 'kraken') === provider &&
        x.label.toLowerCase() === label.toLowerCase()
    )

  let entry: StoredPortfolioSource = {
    id: matchedPrev?.id || existingId || `api-${randomUUID().slice(0, 8)}`,
    type: 'api',
    provider,
    label,
    apiKey,
    apiSecret,
    holdings: matchedPrev?.holdings ?? {},
    coinOrder: matchedPrev?.coinOrder ?? [],
    hiddenCoins: matchedPrev?.hiddenCoins ?? [],
    lastSyncedAt: matchedPrev?.lastSyncedAt ?? null,
    lastError: null,
  }

  entry = await syncSingleApiSource(entry)
  const hadMatch = list.some((x) => x.id === entry.id)
  const next = hadMatch
    ? list.map((x) => (x.id === entry.id ? entry : x))
    : [entry, ...list]

  saveSources(next)
  res.json({
    ok: !entry.lastError,
    error: entry.lastError,
    sources: serializePublic(next),
    minUsdThreshold: loadMeta().minUsdThreshold,
  })
}

export function portfolioMetaHandler(req: Request, res: Response): void {
  if (isHostedMode()) {
    res.status(403).json({ error: 'stateless_only_in_hosted_mode' })
    return
  }
  let list = loadSources()
  const meta = loadMeta()

  if (typeof req.body?.minUsdThreshold === 'number' && req.body.minUsdThreshold >= 0) {
    meta.minUsdThreshold = req.body.minUsdThreshold
    saveMeta(meta)
  }

  if (Array.isArray(req.body?.accountUpdates)) {
    const updMap = new Map<string, { coinOrder?: string[]; hiddenCoins?: string[] }>()
    for (const u of req.body.accountUpdates) {
      if (u && typeof u.id === 'string') updMap.set(u.id, u)
    }
    list = list.map((s) => {
      const u = updMap.get(s.id)
      if (!u) return s
      return {
        ...s,
        coinOrder: Array.isArray(u.coinOrder) ? u.coinOrder : s.coinOrder,
        hiddenCoins: Array.isArray(u.hiddenCoins) ? u.hiddenCoins : s.hiddenCoins,
      }
    })
  }

  if (Array.isArray(req.body?.orderedIds) && req.body.orderedIds.length > 0) {
    const order = req.body.orderedIds.map((x: unknown) => String(x))
    const byId = new Map(list.map((s) => [s.id, s]))
    const reordered: StoredPortfolioSource[] = []
    for (const id of order) {
      const found = byId.get(id)
      if (found) {
        reordered.push(found)
        byId.delete(id)
      }
    }
    for (const leftover of byId.values()) reordered.push(leftover)
    list = reordered
  }

  saveSources(list)
  res.json({ ok: true, sources: serializePublic(list), minUsdThreshold: meta.minUsdThreshold })
}

export async function portfolioSyncHandler(req: Request, res: Response): Promise<void> {
  if (isHostedMode()) {
    res.status(403).json({ error: 'stateless_only_in_hosted_mode' })
    return
  }
  const targetId = req.body?.id ? String(req.body.id).trim() : ''
  const list = loadSources()
  const updated: StoredPortfolioSource[] = []
  for (const s of list) {
    if ((s.type ?? 'api') === 'api' && (!targetId || s.id === targetId)) {
      updated.push(await syncSingleApiSource(s))
    } else {
      updated.push(s)
    }
  }
  saveSources(updated)
  res.json({ ok: true, sources: serializePublic(updated), minUsdThreshold: loadMeta().minUsdThreshold })
}

export function portfolioDeleteHandler(req: Request, res: Response): void {
  if (isHostedMode()) {
    res.status(403).json({ error: 'stateless_only_in_hosted_mode' })
    return
  }
  const id = String(req.params.id ?? '').trim()
  const list = loadSources()
  const target = list.find((x) => x.id === id)
  const next = list.filter((x) => x.id !== id)
  saveSources(next)
  if (target) {
    console.log(`[portfolio] removed source ${id} (${target.label})`)
  }
  res.json({ ok: true, sources: serializePublic(next), minUsdThreshold: loadMeta().minUsdThreshold })
}


export async function portfolioStatelessSyncHandler(req: Request, res: Response): Promise<void> {
  const provider: ApiProvider = req.body?.provider === 'nexo-pro' ? 'nexo-pro' : 'kraken'
  const apiKey = String(req.body?.apiKey ?? '').trim()
  const apiSecret = String(req.body?.apiSecret ?? '').trim()
  if (!apiKey || !apiSecret) {
    res.status(400).json({ ok: false, error: 'Read-only API Key and Secret are required' })
    return
  }
  try {
    const holdings =
      provider === 'nexo-pro'
        ? await fetchNexoProReadOnlyBalances(apiKey, apiSecret)
        : await fetchKrakenReadOnlyBalances(apiKey, apiSecret)
    res.json({ ok: true, holdings, syncedAt: Date.now() })
  } catch (err) {
    res.status(400).json({ ok: false, error: (err as Error).message || 'Exchange sync failed' })
  }
}

import { readPersistedSync, writePersisted, registerPersistedKey } from './persistStorage'
import { getAllPortfolioSymbols, subscribePortfolio, startPortfolioEngine } from './portfolioClient'
export interface CryptoCoinMeta {
  symbol: string
  name: string
  summary: string
  isCustom?: boolean
}

export interface CryptoQuote {
  symbol: string
  price: number | null
  pct24h: number | null
  high24h: number | null
  low24h: number | null
  updatedAt: number
}

export const TOP_CRYPTO_CATALOG: CryptoCoinMeta[] = [
  {
    symbol: 'BTC',
    name: 'Bitcoin',
    summary:
      'Original decentralized cryptocurrency, widely treated as digital gold and a store of value.',
  },
  {
    symbol: 'ETH',
    name: 'Ethereum',
    summary:
      'Leading smart contract blockchain powering decentralized apps (dApps) and DeFi.',
  },
  {
    symbol: 'BNB',
    name: 'BNB',
    summary:
      'Native utility token for transaction fees, staking, and apps across the BNB Chain ecosystem.',
  },
  {
    symbol: 'XRP',
    name: 'XRP',
    summary:
      'Digital asset built for fast, low-cost cross-border payments and liquidity settlement on the XRP Ledger.',
  },
  {
    symbol: 'SOL',
    name: 'Solana',
    summary:
      'High-throughput Layer 1 blockchain known for low fees and active consumer, DeFi, and trading apps.',
  },
]

const LS_CRYPTO_KEY = 'om3ga_crypto_watchlist_v3'
const DEFAULT_SYMBOLS = ['BTC', 'ETH', 'BNB', 'XRP', 'SOL']

interface StoredCryptoPrefs {
  enabledSymbols: string[]
  customCoins: CryptoCoinMeta[]
}

function loadCryptoPrefs(): StoredCryptoPrefs {
  try {
    const raw = readPersistedSync(LS_CRYPTO_KEY)
    if (!raw) return { enabledSymbols: [...DEFAULT_SYMBOLS], customCoins: [] }
    const parsed = JSON.parse(raw) as Partial<StoredCryptoPrefs>
    const enabled = Array.isArray(parsed.enabledSymbols)
      ? parsed.enabledSymbols
          .map((s) => String(s).trim().toUpperCase())
          .filter(Boolean)
      : [...DEFAULT_SYMBOLS]
    const custom = Array.isArray(parsed.customCoins)
      ? parsed.customCoins
          .filter((c) => c && typeof c.symbol === 'string' && c.symbol.trim())
          .map((c) => ({ ...c, isCustom: true }))
      : []
    return {
      enabledSymbols: enabled,
      customCoins: custom,
    }
  } catch {
    return { enabledSymbols: [...DEFAULT_SYMBOLS], customCoins: [] }
  }
}

let cryptoPrefs: StoredCryptoPrefs = loadCryptoPrefs()

registerPersistedKey(LS_CRYPTO_KEY, () => {
  cryptoPrefs = loadCryptoPrefs()
  void refreshCryptoPrices()
  emit()
})
const quotes = new Map<string, CryptoQuote>()
let busy = false
let started = false
const subs = new Set<() => void>()

function emit(): void {
  subs.forEach((fn) => fn())
}

function saveCryptoPrefs(): void {
  try {
    writePersisted(LS_CRYPTO_KEY, JSON.stringify(cryptoPrefs))
  } catch {}
}

export function subscribeCrypto(fn: () => void): () => void {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

export function getAllCatalogCoins(): CryptoCoinMeta[] {
  return [...TOP_CRYPTO_CATALOG, ...cryptoPrefs.customCoins]
}

export function getEnabledSymbols(): string[] {
  return cryptoPrefs.enabledSymbols
}

export function isCryptoSymbolEnabled(symbol: string): boolean {
  return cryptoPrefs.enabledSymbols.includes(symbol.trim().toUpperCase())
}

export function getTrackedCoins(): CryptoCoinMeta[] {
  const all = getAllCatalogCoins()
  const enabled = new Set(cryptoPrefs.enabledSymbols)
  return all.filter((c) => enabled.has(c.symbol))
}

export function toggleCryptoSymbol(symbol: string): void {
  const sym = symbol.trim().toUpperCase()
  if (!sym) return
  const set = new Set(cryptoPrefs.enabledSymbols)
  if (set.has(sym)) {
    set.delete(sym)
  } else {
    set.add(sym)
  }
  const ordered = getAllCatalogCoins()
    .map((c) => c.symbol)
    .filter((s) => set.has(s))
  cryptoPrefs = { ...cryptoPrefs, enabledSymbols: ordered }
  saveCryptoPrefs()
  void refreshCryptoPrices()
  emit()
}

export function addCustomCryptoCoin(rawSymbol: string): void {
  const sym = rawSymbol
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/USD$/, '')
  if (!sym) return
  const exists = getAllCatalogCoins().some((c) => c.symbol === sym)
  const customCoins = exists
    ? cryptoPrefs.customCoins
    : [
        ...cryptoPrefs.customCoins,
        {
          symbol: sym,
          name: sym,
          summary: `Custom ${sym}/USD live spot market feed added in OM3GA Hub.`,
          isCustom: true,
        },
      ]
  const enabledSymbols = cryptoPrefs.enabledSymbols.includes(sym)
    ? cryptoPrefs.enabledSymbols
    : [...cryptoPrefs.enabledSymbols, sym]
  cryptoPrefs = { customCoins, enabledSymbols }
  saveCryptoPrefs()
  void refreshCryptoPrices()
  emit()
}

export function removeCustomCryptoCoin(symbol: string): void {
  const sym = symbol.trim().toUpperCase()
  cryptoPrefs = {
    customCoins: cryptoPrefs.customCoins.filter((c) => c.symbol !== sym),
    enabledSymbols: cryptoPrefs.enabledSymbols.filter((s) => s !== sym),
  }
  saveCryptoPrefs()
  emit()
}

export function getCoinQuote(symbol: string): CryptoQuote | undefined {
  return quotes.get(symbol.toUpperCase())
}

export function isCryptoBusy(): boolean {
  return busy
}

const TO_KRAKEN_PAIR: Record<string, string> = {
  BTC: 'XBTUSD',
  DOGE: 'XDGUSD',
}

function normalizeKrakenKey(k: string): string {
  const up = k.toUpperCase()
  if (up.includes('XBT')) return 'BTC'
  if (up.includes('XDG')) return 'DOGE'
  if (up === 'XETHZUSD') return 'ETH'
  if (up === 'XXRPZUSD') return 'XRP'
  if (up === 'XLTCZUSD') return 'LTC'
  if (up === 'XXLMZUSD') return 'XLM'
  return up.replace(/Z?USD$/, '').replace(/^X/, '')
}

async function fetchCoinbaseFallback(sym: string): Promise<void> {
  const pair = `${sym}-USD`
  try {
    const res = await fetch(
      `https://api.exchange.coinbase.com/products/${encodeURIComponent(pair)}/stats`,
      { headers: { Accept: 'application/json' } }
    )
    if (res.ok) {
      const d = await res.json()
      const last = Number(d?.last)
      const open = Number(d?.open)
      const high = Number(d?.high)
      const low = Number(d?.low)
      if (Number.isFinite(last) && last > 0) {
        quotes.set(sym, {
          symbol: sym,
          price: last,
          pct24h:
            Number.isFinite(open) && open > 0 ? ((last - open) / open) * 100 : null,
          high24h: Number.isFinite(high) && high > 0 ? high : null,
          low24h: Number.isFinite(low) && low > 0 ? low : null,
          updatedAt: Date.now(),
        })
        return
      }
    }
  } catch {}

  try {
    const fb = await fetch(
      `https://api.coinbase.com/v2/prices/${encodeURIComponent(pair)}/spot`
    )
    if (fb.ok) {
      const j = await fb.json()
      const amt = Number(j?.data?.amount)
      if (Number.isFinite(amt) && amt > 0) {
        quotes.set(sym, {
          symbol: sym,
          price: amt,
          pct24h: quotes.get(sym)?.pct24h ?? null,
          high24h: quotes.get(sym)?.high24h ?? null,
          low24h: quotes.get(sym)?.low24h ?? null,
          updatedAt: Date.now(),
        })
      }
    }
  } catch {}
}

export async function refreshCryptoPrices(): Promise<void> {
  const syms = Array.from(new Set([...getAllCatalogCoins().map((c) => c.symbol), ...getAllPortfolioSymbols()]))
  if (syms.length === 0) return
  busy = true
  emit()

  const hit = new Set<string>()
  try {
    const krakenPairs = syms.map((s) => TO_KRAKEN_PAIR[s] ?? `${s}USD`).join(',')
    const res = await fetch(
      `https://api.kraken.com/0/public/Ticker?pair=${encodeURIComponent(krakenPairs)}`
    )
    if (res.ok) {
      const data = (await res.json()) as {
        result?: Record<
          string,
          { c?: string[]; o?: string; h?: string[]; l?: string[] }
        >
      }
      if (data?.result) {
        for (const [rawKey, val] of Object.entries(data.result)) {
          const sym = syms.find(
            (s) =>
              normalizeKrakenKey(rawKey) === s ||
              rawKey.toUpperCase() === `${s}USD`
          )
          if (!sym) continue
          const last = Number(val?.c?.[0])
          const open = Number(val?.o)
          const high = Number(val?.h?.[1] ?? val?.h?.[0])
          const low = Number(val?.l?.[1] ?? val?.l?.[0])
          if (Number.isFinite(last) && last > 0) {
            quotes.set(sym, {
              symbol: sym,
              price: last,
              pct24h:
                Number.isFinite(open) && open > 0
                  ? ((last - open) / open) * 100
                  : null,
              high24h: Number.isFinite(high) && high > 0 ? high : null,
              low24h: Number.isFinite(low) && low > 0 ? low : null,
              updatedAt: Date.now(),
            })
            hit.add(sym)
          }
        }
      }
    }
  } catch {}

  let missing = syms.filter((s) => !hit.has(s))
  if (missing.length > 0) {
    await Promise.all(missing.map((s) => fetchCoinbaseFallback(s)))
    for (const s of missing) {
      if ((quotes.get(s)?.price ?? 0) > 0) hit.add(s)
    }
  }

  missing = syms.filter((s) => !hit.has(s))
  if (missing.length > 0) {
    try {
      const fsyms = missing.slice(0, 25).join(',')
      const ccRes = await fetch(
        `https://min-api.cryptocompare.com/data/pricemultifull?fsyms=${encodeURIComponent(fsyms)}&tsyms=USD`
      )
      if (ccRes.ok) {
        const ccJson = await ccRes.json()
        const rawBlock = ccJson?.RAW ?? {}
        for (const s of missing) {
          const usdNode = rawBlock?.[s]?.USD
          const p = Number(usdNode?.PRICE)
          const pct = Number(usdNode?.CHANGEPCT24HOUR)
          const hi = Number(usdNode?.HIGH24HOUR)
          const lo = Number(usdNode?.LOW24HOUR)
          if (Number.isFinite(p) && p > 0) {
            quotes.set(s, {
              symbol: s,
              price: p,
              pct24h: Number.isFinite(pct) ? pct : null,
              high24h: Number.isFinite(hi) && hi > 0 ? hi : null,
              low24h: Number.isFinite(lo) && lo > 0 ? lo : null,
              updatedAt: Date.now(),
            })
          }
        }
      }
    } catch {}
  }

  busy = false
  emit()
}

export function startCryptoPolling(onUpdate?: () => void): () => void {
  if (onUpdate) subs.add(onUpdate)
  if (!started) {
    started = true
    startPortfolioEngine(() => {
      void refreshCryptoPrices()
      emit()
    })
    subscribePortfolio(() => emit())
    void refreshCryptoPrices()
    setInterval(() => {
      void refreshCryptoPrices()
    }, 25_000)
  }
  return () => {
    if (onUpdate) subs.delete(onUpdate)
  }
}

export function formatPriceShort(price: number | null | undefined): string {
  if (price == null || !Number.isFinite(price)) return '—'
  if (price >= 1000) return '$' + Math.round(price).toLocaleString()
  if (price >= 10) return '$' + price.toFixed(2)
  if (price >= 0.1) return '$' + price.toFixed(3)
  return '$' + price.toFixed(4)
}

export function formatPctShort(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return ''
  const sign = pct >= 0 ? '+' : ''
  return `${sign}${pct.toFixed(2)}%`
}

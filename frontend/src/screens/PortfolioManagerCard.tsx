import { useAppState } from '../store'
import { useEffect, useState, type ChangeEvent } from 'react'
import { Button, Badge } from 'even-toolkit/web'
import { getCoinQuote, formatPctShort, refreshCryptoPrices } from '../cryptoClient'
import {
  subscribePortfolio,
  getPortfolioSources,
  computePortfolioSummary,
  formatUsdTotal,
  formatCoinAmount,
  saveManualSource,
  saveApiSourceOnServer,
  addOrSyncWalletSource,
  removePortfolioSource,
  syncAllPortfolioSources,
  formatHoldingsForEdit,
  isPortfolioSyncing,
  movePortfolioAccount,
  movePortfolioCoin,
  getPortfolioMinUsd,
  setPortfolioMinUsd,
  togglePortfolioCoinHidden,
  type WalletChain,
  type PortfolioSource,
} from '../portfolioClient'

type AddMode = 'none' | 'manual' | 'api' | 'wallet'
const DUST_OPTIONS = [
  { label: 'Hide <$1', val: 1 },
  { label: 'Hide <$5', val: 5 },
  { label: 'Hide <$25', val: 25 },
  { label: 'Show All', val: 0 },
]

export function PortfolioManagerCard() {
  const [, setTick] = useState(0)
  const [mode, setMode] = useState<AddMode>('none')
  const [editingId, setEditingId] = useState<string | undefined>(undefined)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [showHiddenFor, setShowHiddenFor] = useState<Record<string, boolean>>({})

  const [label, setLabel] = useState('Nexo')
  const [holdingsText, setHoldingsText] = useState('')

  const [provider, setProvider] = useState<'kraken' | 'nexo-pro'>('kraken')
  const [apiKey, setApiKey] = useState('')
  const [apiSecret, setApiSecret] = useState('')

  const [chain, setChain] = useState<WalletChain>('XRP')
  const [walletInput, setWalletInput] = useState('')

  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  useEffect(() => {
    return subscribePortfolio(() => setTick((n) => n + 1))
  }, [])

  const sources = getPortfolioSources()
  const summary = computePortfolioSummary((sym) => getCoinQuote(sym))
  const syncing = isPortfolioSyncing()
  const minUsd = getPortfolioMinUsd()

  function openManualForm(src?: PortfolioSource) {
    setStatusMsg(null)
    setConfirmRemoveId(null)
    setMode('manual')
    if (src) {
      setEditingId(src.id)
      setLabel(src.label)
      setHoldingsText(formatHoldingsForEdit(src.holdings))
    } else {
      setEditingId(undefined)
      setLabel('Nexo')
      setHoldingsText('')
    }
  }

  function openApiForm(src?: PortfolioSource) {
    setStatusMsg(null)
    setConfirmRemoveId(null)
    setMode('api')
    if (src) {
      setEditingId(src.id)
      setProvider(src.provider === 'nexo-pro' ? 'nexo-pro' : 'kraken')
      setLabel(src.label)
    } else {
      setEditingId(undefined)
      setProvider('kraken')
      setLabel('Kraken')
    }
    setApiKey('')
    setApiSecret('')
  }

  function openWalletForm(src?: PortfolioSource) {
    setStatusMsg(null)
    setConfirmRemoveId(null)
    setMode('wallet')
    if (src) {
      setEditingId(src.id)
      setChain(src.chain ?? 'XRP')
      setLabel(src.label)
      setWalletInput(src.addressOrUrl ?? '')
    } else {
      setEditingId(undefined)
      setChain('XRP')
      setLabel('Cold Wallet')
      setWalletInput('')
    }
  }

  function handleCsvFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const txt = String(reader.result ?? '')
      setHoldingsText(txt)
      setStatusMsg(`Loaded ${file.name} — tap Save Totals below.`)
    }
    reader.readAsText(file)
  }

  async function submitManual() {
    const res = saveManualSource(label, holdingsText, editingId)
    if (!res.ok) {
      setStatusMsg(res.error ?? 'Check format')
      return
    }
    void refreshCryptoPrices()
    setMode('none')
    setEditingId(undefined)
    setStatusMsg(null)
  }

  async function submitApi() {
    const res = await saveApiSourceOnServer({
      id: editingId,
      provider,
      label: label.trim() || (provider === 'nexo-pro' ? 'Nexo Pro' : 'Kraken'),
      apiKey,
      apiSecret,
    })
    if (!res.ok) {
      setStatusMsg(res.error ?? 'API sync failed')
      return
    }
    void refreshCryptoPrices()
    setApiKey('')
    setApiSecret('')
    setEditingId(undefined)
    setMode('none')
    setStatusMsg(null)
  }

  async function submitWallet() {
    const res = await addOrSyncWalletSource(label, chain, walletInput, editingId)
    if (!res.ok) {
      setStatusMsg(res.error ?? 'Wallet lookup failed')
      return
    }
    void refreshCryptoPrices()
    setEditingId(undefined)
    setMode('none')
    setStatusMsg(null)
  }

  const { hostedMode } = useAppState()
  const pctStr = formatPctShort(summary.totalPct24h)

  return (
    <div className="rounded border border-white/15 bg-black/25 p-3 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-normal-subtitle">Portfolio Totals (Read-Only)</div>
          <div className="text-[11px] text-text-dim leading-snug">
            {hostedMode ? 'Zero custody risk — read-only keys stay on your phone (stateless TLS pass-through).' : 'Zero custody risk — auto-hides dust & vaults settings permanently.'}
          </div>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            void syncAllPortfolioSources(true)
            void refreshCryptoPrices()
          }}
        >
          {syncing ? 'Syncing…' : '↻ Sync'}
        </Button>
      </div>

      {/* Combined Total Banner */}
      <div className="flex items-center justify-between rounded border border-white/10 bg-black/40 px-3 py-2">
        <span className="text-xs font-medium">PORTFOLIO</span>
        <div className="text-right">
          <span className="text-sm font-semibold font-mono">
            {formatUsdTotal(summary.totalUsd)}
          </span>
          {pctStr && (
            <span className="ml-1.5 text-[11px] font-mono text-text-dim">
              ({pctStr})
            </span>
          )}
        </div>
      </div>

      {/* Dust Filter Bar */}
      {summary.hasSources && (
        <div className="space-y-1">
          <div className="text-[11px] text-text-dim">
            Small Balance / Dust Filter:
          </div>
          <div className="grid grid-cols-4 gap-1">
            {DUST_OPTIONS.map((opt) => (
              <Button
                key={opt.val}
                variant={minUsd === opt.val ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setPortfolioMinUsd(opt.val)}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* Configured Accounts + Option B Tree Breakdown & Manage/Remove Controls */}
      {summary.accounts.length > 0 && (
        <div className="space-y-2">
          {summary.accounts.map((acct, aIdx) => {
            const rawSrc = sources.find((s) => s.id === acct.id)
            const showingHidden = Boolean(showHiddenFor[acct.id])
            const confirmingDelete = confirmRemoveId === acct.id

            return (
              <div
                key={acct.id}
                className="rounded border border-white/10 bg-black/20 p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold tracking-wide truncate">
                        ▸ {acct.label.toUpperCase()} ({formatUsdTotal(acct.usdTotal)})
                      </span>
                      <Badge>
                        {acct.type === 'api'
                          ? 'API Sync'
                          : acct.type === 'wallet'
                            ? 'Wallet'
                            : 'Manual'}
                      </Badge>
                    </div>
                    {acct.type === 'api' && acct.keyPreview && (
                      <div className="text-[10px] font-mono text-text-dim pl-3">
                        Key: {acct.keyPreview}
                      </div>
                    )}
                  </div>

                  {summary.accounts.length > 1 && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={aIdx === 0}
                        onClick={() => movePortfolioAccount(acct.id, -1)}
                      >
                        ▲
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={aIdx === summary.accounts.length - 1}
                        onClick={() => movePortfolioAccount(acct.id, 1)}
                      >
                        ▼
                      </Button>
                    </div>
                  )}
                </div>

                {/* Visible Per-Coin Rows (Option B Tree Markers) */}
                {acct.items.length > 0 && (
                  <div className="space-y-1" style={{ paddingLeft: "22px" }}>
                    {acct.items.map((item, cIdx) => {
                      const branch = cIdx === acct.items.length - 1 ? '└' : '├'
                      return (
                        <div
                          key={item.symbol}
                          className="flex items-center justify-between gap-1 text-[11px] font-mono"
                        >
                          <span className="text-white/90 truncate">
                            {branch} {item.symbol}: {formatCoinAmount(item.amount)} ({formatUsdTotal(item.usdValue)})
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {acct.items.length > 1 && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={cIdx === 0}
                                  onClick={() => movePortfolioCoin(acct.id, item.symbol, -1)}
                                >
                                  ▲
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={cIdx === acct.items.length - 1}
                                  onClick={() => movePortfolioCoin(acct.id, item.symbol, 1)}
                                >
                                  ▼
                                </Button>
                              </>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => togglePortfolioCoinHidden(acct.id, item.symbol)}
                            >
                              Hide
                            </Button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Dust + Hidden Summary Footer */}
                {(acct.dustCount > 0 || acct.hiddenItems.length > 0) && (
                  <div className="flex items-center justify-between pt-0.5 text-[10px] text-text-dim">
                    <span>
                      {acct.dustCount > 0
                        ? `${acct.dustCount} dust coin${acct.dustCount === 1 ? '' : 's'} (<$${minUsd}) auto-hidden`
                        : ''}
                    </span>
                    {acct.hiddenItems.length > 0 && (
                      <button
                        type="button"
                        className="underline text-white/70"
                        onClick={() =>
                          setShowHiddenFor((p) => ({ ...p, [acct.id]: !showingHidden }))
                        }
                      >
                        {showingHidden
                          ? 'Done managing hidden'
                          : `${acct.hiddenItems.length} manually hidden (Unhide)`}
                      </button>
                    )}
                  </div>
                )}

                {showingHidden && acct.hiddenItems.length > 0 && (
                  <div className="space-y-1 rounded border border-white/10 bg-black/30 p-2">
                    {acct.hiddenItems.map((h) => (
                      <div
                        key={h.symbol}
                        className="flex items-center justify-between text-[11px] font-mono text-text-dim"
                      >
                        <span>
                          {h.symbol}: {formatCoinAmount(h.amount)} ({formatUsdTotal(h.usdValue)})
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => togglePortfolioCoinHidden(acct.id, h.symbol)}
                        >
                          Show
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                {acct.lastError && (
                  <div className="text-[10px] text-red-400">{acct.lastError}</div>
                )}

                {/* Account Action Row: Update Key / Edit + Explicit Remove API / Remove */}
                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-white/10">
                  {confirmingDelete ? (
                    <>
                      <span className="text-[11px] text-red-300 mr-auto">
                        Delete {acct.label.toUpperCase()}?
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmRemoveId(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setConfirmRemoveId(null)
                          void removePortfolioSource(acct.id)
                        }}
                      >
                        Confirm Remove
                      </Button>
                    </>
                  ) : (
                    <>
                      {rawSrc?.type === 'api' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openApiForm(rawSrc)}
                        >
                          Update Key
                        </Button>
                      )}
                      {rawSrc?.type === 'manual' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openManualForm(rawSrc)}
                        >
                          Edit
                        </Button>
                      )}
                      {rawSrc?.type === 'wallet' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openWalletForm(rawSrc)}
                        >
                          Edit
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmRemoveId(acct.id)}
                      >
                        {acct.type === 'api' ? 'Remove API' : 'Remove'}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Quick No-Code Add Buttons */}
      <div className="grid grid-cols-3 gap-1.5">
        <Button
          variant={mode === 'api' ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => (mode === 'api' ? setMode('none') : openApiForm())}
        >
          + API Key
        </Button>
        <Button
          variant={mode === 'manual' ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => (mode === 'manual' ? setMode('none') : openManualForm())}
        >
          + Nexo / CSV
        </Button>
        <Button
          variant={mode === 'wallet' ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => (mode === 'wallet' ? setMode('none') : openWalletForm())}
        >
          + Wallet Link
        </Button>
      </div>

      {/* FORM 1: Read-Only Exchange API Key (Kraken / Nexo Pro) */}
      {mode === 'api' && (
        <div className="rounded border border-white/15 bg-black/40 p-2.5 space-y-2">
          <div className="text-xs font-medium">
            {editingId ? `Update ${label} API Key` : 'Paste Read-Only Exchange API Key'}
          </div>
          <div className="text-[11px] text-text-dim leading-snug">
            In Kraken Pro &rarr; Settings &rarr; API, enable <strong>Query Funds ONLY</strong> (leave Withdraw &amp; Trade unchecked). {hostedMode ? 'Stored only on your phone — synced via stateless TLS pass-through, never saved on OM3GA servers.' : 'Stored privately on your self-hosted server.'}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              variant={provider === 'kraken' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => {
                setProvider('kraken')
                if (!editingId) setLabel('Kraken')
              }}
            >
              Kraken
            </Button>
            <Button
              variant={provider === 'nexo-pro' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => {
                setProvider('nexo-pro')
                if (!editingId) setLabel('Nexo Pro')
              }}
            >
              Nexo Pro
            </Button>
          </div>
          <input
            type="text"
            placeholder="Account Label (e.g. Kraken)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full rounded border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white"
          />
          <input
            type="text"
            placeholder="Paste Read-Only API Key"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="w-full rounded border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs font-mono text-white"
          />
          <input
            type="password"
            placeholder="Paste API Secret (Private Key)"
            value={apiSecret}
            onChange={(e) => setApiSecret(e.target.value)}
            className="w-full rounded border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs font-mono text-white"
          />
          {statusMsg && <div className="text-[11px] text-red-400">{statusMsg}</div>}
          <div className="flex justify-end gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setMode('none')
                setEditingId(undefined)
              }}
            >
              Cancel
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void submitApi()}>
              {syncing ? 'Connecting…' : editingId ? 'Update & Sync' : 'Save & Sync'}
            </Button>
          </div>
        </div>
      )}

      {/* FORM 2: Nexo Savings / Manual Coin Counts or CSV Upload */}
      {mode === 'manual' && (
        <div className="rounded border border-white/15 bg-black/40 p-2.5 space-y-2">
          <div className="text-xs font-medium">
            {editingId ? `Edit ${label}` : 'Add Nexo / Custom Account Holdings'}
          </div>
          <div className="text-[11px] text-text-dim leading-snug">
            Zero keys needed — type coin quantities (live USD updates every 25s) or upload a Nexo Transactions CSV file.
          </div>
          <input
            type="text"
            placeholder="Account Name (e.g. Nexo)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full rounded border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white"
          />
          <textarea
            rows={4}
            placeholder={'XRP 100000\nBTC 0.25'}
            value={holdingsText}
            onChange={(e) => setHoldingsText(e.target.value)}
            className="w-full rounded border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs font-mono text-white"
          />
          <div className="flex items-center justify-between gap-2">
            <label className="cursor-pointer rounded border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-white/90">
              Import CSV File
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={handleCsvFile}
                className="hidden"
              />
            </label>
            <div className="flex gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setMode('none')
                  setEditingId(undefined)
                }}
              >
                Cancel
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void submitManual()}>
                Save Totals
              </Button>
            </div>
          </div>
          {statusMsg && <div className="text-[11px] text-white/80">{statusMsg}</div>}
        </div>
      )}

      {/* FORM 3: Public Wallet Address or Explorer Link */}
      {mode === 'wallet' && (
        <div className="rounded border border-white/15 bg-black/40 p-2.5 space-y-2">
          <div className="text-xs font-medium">
            {editingId ? `Edit ${label}` : 'Paste Public Wallet Link or Address'}
          </div>
          <div className="text-[11px] text-text-dim leading-snug">
            Works 100% phone-only — paste an explorer link (xrpscan, mempool.space, etherscan, solscan) or public address.
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(['XRP', 'BTC', 'ETH', 'SOL'] as WalletChain[]).map((c) => (
              <Button
                key={c}
                variant={chain === c ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setChain(c)}
              >
                {c}
              </Button>
            ))}
          </div>
          <input
            type="text"
            placeholder="Label (e.g. Cold XRP)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full rounded border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white"
          />
          <input
            type="text"
            placeholder="Paste public wallet address or explorer URL"
            value={walletInput}
            onChange={(e) => setWalletInput(e.target.value)}
            className="w-full rounded border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs font-mono text-white"
          />
          {statusMsg && <div className="text-[11px] text-red-400">{statusMsg}</div>}
          <div className="flex justify-end gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setMode('none')
                setEditingId(undefined)
              }}
            >
              Cancel
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void submitWallet()}>
              {syncing ? 'Checking…' : editingId ? 'Save Wallet' : 'Add Wallet'}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

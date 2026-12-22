import { useEffect, useState } from 'react'
import { Button } from 'even-toolkit/web'
import { useAppState } from '../store'
import {
  getBillingStatusSnapshot,
  isBillingStatusLoading,
  openBillingPortalUrl,
  refreshBillingStatus,
  setSearchPlusEnabled,
  subscribeBillingStatus,
  type BillingStatus,
} from '../searchClient'

export function PaidServicesCard() {
  const app = useAppState()
  const [status, setStatus] = useState<BillingStatus | null>(() => getBillingStatusSnapshot())
  const [loading, setLoading] = useState<boolean>(() => isBillingStatusLoading())
  const [busyAction, setBusyAction] = useState<'toggle' | 'portal' | null>(null)
  const [confirmToggle, setConfirmToggle] = useState<boolean>(false)
  const [feedback, setFeedback] = useState<string>('')

  useEffect(() => {
    const unsub = subscribeBillingStatus(() => {
      setStatus(getBillingStatusSnapshot())
      setLoading(isBillingStatusLoading())
    })
    if (app.hostedMode && app.connection === 'ok' && app.backendUrl && app.token) {
      void refreshBillingStatus()
    }
    return unsub
  }, [app.hostedMode, app.connection, app.backendUrl, app.token])

  // Strictly hidden for Bizon/self-hosted, admin, and invited family accounts
  if (!app.hostedMode || app.connection !== 'ok' || !status?.showPaidServices) {
    return null
  }

  const searchPlus = Boolean(status.searchPlus)
  const search = status.search
  const used = search?.used ?? 0
  const limit = search?.limit ?? (searchPlus ? 500 : 50)
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  const resetDate = search?.resetAt ? search.resetAt.slice(0, 10) : ''

  async function handleConfirmToggle() {
    setBusyAction('toggle')
    setFeedback('')
    const res = await setSearchPlusEnabled(!searchPlus)
    setBusyAction(null)
    setConfirmToggle(false)
    if (!res.ok) {
      setFeedback(res.error || 'Could not update Omega Search Plus.')
    } else {
      setFeedback(
        !searchPlus
          ? 'Omega Search Plus active (500 searches/mo).'
          : 'Omega Search Plus removed (back to 50 searches/mo).',
      )
    }
  }

  async function handleOpenPortal() {
    setBusyAction('portal')
    setFeedback('')
    const res = await openBillingPortalUrl()
    setBusyAction(null)
    if (!res.ok || !res.url) {
      setFeedback(res.error || 'Could not open Stripe billing portal.')
      return
    }
    window.open(res.url, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="pt-2 space-y-2.5">
      <div className="flex items-center justify-between px-1">
        <div className="text-[13px] font-extrabold uppercase tracking-wider text-text-dim">
          Paid Services
        </div>
        <div className="text-[13px] font-bold text-text-dim">
          ${status.totalMonthlyUsd ?? (searchPlus ? 10 : 5)}/mo total
        </div>
      </div>

      <div className="rounded-xl border border-black/20 bg-black/5 p-4 space-y-3.5">
        {/* Base Hosted Server */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[17px] font-bold leading-snug">OM3GA Hosted Server</div>
            <div className="text-[13px] text-text-dim leading-snug">
              Managed cloud relay, Clear Voice, Co-Pilot &amp; 50 searches/mo
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-emerald-500/20 border border-emerald-600/40 px-2.5 py-0.5 text-[12px] font-bold text-emerald-800">
            $5/mo · Active
          </span>
        </div>

        {/* Omega Search Plus Add-On */}
        <div className="border-t border-black/15 pt-3 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[17px] font-bold leading-snug">Omega Search Plus</div>
              <div className="text-[13px] text-text-dim leading-snug">
                Adds +$5/mo to your subscription · upgrades cap to 500 searches/mo
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-bold border ${
                searchPlus
                  ? 'bg-emerald-500/20 border-emerald-600/40 text-emerald-800'
                  : 'bg-black/10 border-black/20 text-text-dim'
              }`}
            >
              {searchPlus ? '+$5/mo · Active' : '+$5/mo Add-On'}
            </span>
          </div>

          {/* Monthly Search Quota Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[13px] font-semibold">
              <span>Monthly Searches</span>
              <span>
                {used} / {limit}
                {resetDate ? ` · resets ${resetDate}` : ''}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-black/15 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Toggle Add-On */}
          {status.canToggleSearchPlus && (
            confirmToggle ? (
              <div className="rounded-lg border border-black/20 bg-black/5 p-3 space-y-2">
                <div className="text-[13px] font-semibold leading-snug">
                  {searchPlus
                    ? 'Remove Omega Search Plus (−$5/mo)? Your monthly cap returns to 50 searches.'
                    : 'Add Omega Search Plus (+$5/mo, $10/mo total) to your Stripe subscription for 500 searches/mo?'}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant={searchPlus ? 'danger' : 'highlight'}
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() => void handleConfirmToggle()}
                  >
                    {busyAction === 'toggle'
                      ? 'Updating…'
                      : searchPlus
                        ? 'Confirm Remove'
                        : 'Confirm +$5/mo'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() => setConfirmToggle(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant={searchPlus ? 'secondary' : 'highlight'}
                size="default"
                className="w-full min-h-[44px] font-bold"
                disabled={busyAction !== null || loading}
                onClick={() => setConfirmToggle(true)}
              >
                {searchPlus
                  ? 'Remove Omega Search Plus (−$5/mo)'
                  : 'Upgrade to Omega Search Plus (+$5/mo · 500/mo)'}
              </Button>
            )
          )}
        </div>

        {/* Stripe Customer Portal */}
        {status.hasStripePortal && (
          <div className="border-t border-black/15 pt-3">
            <Button
              variant="secondary"
              size="default"
              className="w-full min-h-[44px] font-semibold"
              disabled={busyAction !== null}
              onClick={() => void handleOpenPortal()}
            >
              {busyAction === 'portal' ? 'Opening Stripe…' : 'Manage Billing & Invoices'}
            </Button>
          </div>
        )}

        {feedback && (
          <div className="text-[13px] font-semibold text-text leading-snug">
            {feedback}
          </div>
        )}
      </div>
    </div>
  )
}

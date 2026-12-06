import { getEffectiveCancelCooldownMs } from './hubConfig'

const isPublicBuild = import.meta.env.VITE_OM3GA_PUBLIC === 'true'

export const OM3GA_CONFIG = {
  edition: isPublicBuild ? 'public' : 'personal',
  version: '0.2.216',
  hubTitle: isPublicBuild ? 'OM3GA HUB' : 'OM3GA HUB',
  terminalLabel: isPublicBuild ? 'AI TERMINAL' : 'OM3GA TERMINAL',
  tickerProduct: (import.meta.env.VITE_TICKER_SYMBOL ?? (isPublicBuild ? '' : 'XRP-USD')).trim(),
  tickerRefreshMs: 20_000,
  contactsOnlyStrict: true,
  supportUrl: 'https://om3ga.ai',
  supportEmail: 'support@om3ga.ai',
  hostedReleaseStage: 'public' as 'beta' | 'public',
  betaContactEmail: 'chad@om3ga.ai',
} as const

let lastCancelAt = 0
export function markVoiceCanceled(): void {
  lastCancelAt = Date.now()
}
export function isWithinCancelCooldown(ms?: number): boolean {
  const windowMs = ms ?? getEffectiveCancelCooldownMs()
  return Date.now() - lastCancelAt < windowMs
}

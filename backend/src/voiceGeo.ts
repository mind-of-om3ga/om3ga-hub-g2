import type { Request } from 'express'
import { getCurrentTenant, getTenantById } from './tenants.ts'

// Regional gate for hosted Voice Profile ENROLLMENT only (biometric-statute states).
// Captions, translation, and every other feature are never gated by this module.
export const VP_BLOCKED_STATES: readonly string[] = ['IL', 'TX', 'CO', 'WA', 'CT', 'CA']
const BLOCKED = new Set(VP_BLOCKED_STATES)

export type VoiceRegionReason = 'allowed' | 'non_us' | 'restricted_state' | 'region_unknown'

export interface VoiceRegionDecision {
  allowed: boolean
  reason: VoiceRegionReason
  sources: {
    cfCountry: string | null
    cfState: string | null
    billingCountry: string | null
    billingState: string | null
  }
}

function clean(v: string | undefined | null): string | null {
  const t = (v ?? '').trim().toUpperCase()
  return t ? t : null
}

// Fail-closed, dual-source evaluation:
//  - any source claiming a non-US country blocks (non_us)
//  - any source claiming a blocked state blocks (restricted_state)
//  - unless at least one source positively establishes US + a state, block (region_unknown)
// Source A: Cloudflare geo headers (require the proxied DNS record plus the
// "Add visitor location headers" Managed Transform for region codes).
// Source B: Stripe billing country/state captured on the tenant record at provisioning.
export function evaluateVoiceEnrollmentRegion(req: Request): VoiceRegionDecision {
  const rawCountry = clean(req.header('cf-ipcountry'))
  const cfCountry = rawCountry && rawCountry !== 'XX' && rawCountry !== 'T1' ? rawCountry : null
  const cfState = clean(req.header('cf-region-code') ?? req.header('cf-ipregioncode'))

  const tenant = getCurrentTenant()
  const rec = tenant ? getTenantById(tenant.id) : null
  const billingCountry = clean(rec?.billingCountry)
  const billingState = clean(rec?.billingState)

  const sources = { cfCountry, cfState, billingCountry, billingState }

  for (const c of [cfCountry, billingCountry]) {
    if (c && c !== 'US') return { allowed: false, reason: 'non_us', sources }
  }
  for (const st of [cfState, billingState]) {
    if (st && BLOCKED.has(st)) return { allowed: false, reason: 'restricted_state', sources }
  }
  const cfComplete = cfCountry === 'US' && Boolean(cfState)
  const billingComplete = billingCountry === 'US' && Boolean(billingState)
  if (!cfComplete && !billingComplete) return { allowed: false, reason: 'region_unknown', sources }
  return { allowed: true, reason: 'allowed', sources }
}

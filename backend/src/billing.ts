import { createHmac, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Request, Response } from 'express'
import {
  getBaseDataDir,
  getCurrentTenant,
  getPaidTenantCount,
  getTenantById,
  isHostedMode,
  provisionPaidTenant,
  rotateTenantTokenById,
  setTenantActiveByStripe,
} from './tenants.ts'

interface WaitlistEntry {
  email: string
  createdAt: number
  source: string
}

interface CheckoutClaim {
  tenantId: string
  token: string
  email: string
  createdAt: number
  firstClaimedAt?: number
}

const CLAIM_MAX_AGE_MS = 30 * 60_000
const CLAIM_POST_READ_TTL_MS = 10 * 60_000
const PUBLIC_RATE_WINDOW_MS = 60_000
const PUBLIC_RATE_MAX = 15
const publicBuckets = new Map<string, number[]>()

function checkPublicIpLimit(req: Request): boolean {
  const fwd = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim()
  const ip = fwd || req.socket.remoteAddress || 'unknown'
  const now = Date.now()
  if (publicBuckets.size > 2000) {
    for (const [k, hits] of publicBuckets) {
      if (hits.every((ts) => now - ts > PUBLIC_RATE_WINDOW_MS)) publicBuckets.delete(k)
    }
  }
  const hits = (publicBuckets.get(ip) ?? []).filter((ts) => now - ts < PUBLIC_RATE_WINDOW_MS)
  if (hits.length >= PUBLIC_RATE_MAX) {
    publicBuckets.set(ip, hits)
    return false
  }
  hits.push(now)
  publicBuckets.set(ip, hits)
  return true
}

function envInt(name: string, fallback: number, min = 0, max = 100000): number {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number.parseInt(raw.trim(), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function getBillingConfig() {
  const stripeSecret = (process.env.STRIPE_SECRET_KEY ?? '').trim()
  const stripePriceId = (process.env.STRIPE_PRICE_ID ?? '').trim()
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET ?? '').trim()
  const publicUrl = (process.env.HUB_PUBLIC_URL ?? 'https://www.om3ga.ai/hub').trim().replace(/\/+$/, '')
  const apiPublicUrl = (process.env.HUB_API_PUBLIC_URL ?? 'https://api.om3ga.ai').trim().replace(/\/+$/, '')
  const maxPaidTenants = envInt('MAX_PAID_TENANTS', 50, 0, 100000)
  const trialDays = envInt('HUB_TRIAL_DAYS', 7, 0, 30)
  const forceWaitlist = process.env.HUB_WAITLIST_MODE === 'true'
  const stripeConfigured = Boolean(stripeSecret && stripePriceId)
  return {
    stripeSecret,
    stripePriceId,
    webhookSecret,
    publicUrl,
    apiPublicUrl,
    maxPaidTenants,
    trialDays,
    forceWaitlist,
    stripeConfigured,
  }
}

function ensureDataDir(): string {
  const dir = getBaseDataDir()
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 })
  return dir
}

function waitlistPath(): string {
  return join(ensureDataDir(), 'waitlist.json')
}

function claimsPath(): string {
  return join(ensureDataDir(), 'checkout-claims.json')
}

function loadWaitlist(): WaitlistEntry[] {
  const p = waitlistPath()
  if (!existsSync(p)) return []
  try {
    const parsed = JSON.parse(readFileSync(p, 'utf8'))
    return Array.isArray(parsed) ? (parsed as WaitlistEntry[]) : []
  } catch {
    return []
  }
}

function saveWaitlist(entries: WaitlistEntry[]): void {
  writeFileSync(waitlistPath(), JSON.stringify(entries, null, 2), { mode: 0o600 })
}

function loadPrunedClaims(): Record<string, CheckoutClaim> {
  const p = claimsPath()
  if (!existsSync(p)) return {}
  let raw: Record<string, CheckoutClaim> = {}
  try {
    const parsed = JSON.parse(readFileSync(p, 'utf8'))
    if (parsed && typeof parsed === 'object') raw = parsed as Record<string, CheckoutClaim>
  } catch {
    return {}
  }
  const now = Date.now()
  const out: Record<string, CheckoutClaim> = {}
  let changed = false
  for (const [k, v] of Object.entries(raw)) {
    if (!v || !v.token || now - v.createdAt > CLAIM_MAX_AGE_MS) {
      changed = true
      continue
    }
    if (v.firstClaimedAt && now - v.firstClaimedAt > CLAIM_POST_READ_TTL_MS) {
      changed = true
      continue
    }
    out[k] = v
  }
  if (changed) saveClaims(out)
  return out
}

function saveClaims(claims: Record<string, CheckoutClaim>): void {
  writeFileSync(claimsPath(), JSON.stringify(claims, null, 2), { mode: 0o600 })
}

function storeClaim(sessionId: string, claim: CheckoutClaim): void {
  const claims = loadPrunedClaims()
  claims[sessionId] = claim
  saveClaims(claims)
}

export function verifyStripeSignature(rawBody: Buffer, sigHeader: string, secret: string): boolean {
  if (!sigHeader || !secret) return false
  let timestamp = ''
  const v1Sigs: string[] = []
  for (const part of sigHeader.split(',')) {
    const [k, v] = part.trim().split('=', 2)
    if (k === 't' && v) timestamp = v
    else if (k === 'v1' && v) v1Sigs.push(v)
  }
  if (!timestamp || v1Sigs.length === 0) return false
  const tsNum = Number(timestamp)
  if (!Number.isFinite(tsNum)) return false
  const skewSec = Math.abs(Math.floor(Date.now() / 1000) - tsNum)
  if (skewSec > 300) return false

  const expectedHex = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody.toString('utf8')}`, 'utf8')
    .digest('hex')
  const expectedBuf = Buffer.from(expectedHex, 'hex')

  for (const sig of v1Sigs) {
    if (!/^[0-9a-f]{64}$/i.test(sig)) continue
    const gotBuf = Buffer.from(sig, 'hex')
    if (gotBuf.length === expectedBuf.length && timingSafeEqual(gotBuf, expectedBuf)) {
      return true
    }
  }
  return false
}

async function stripeRequest(
  path: string,
  method: 'GET' | 'POST',
  secret: string,
  form?: Record<string, string>
): Promise<{ ok: boolean; status: number; data: any }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
  }
  let body: string | undefined
  if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    body = new URLSearchParams(form).toString()
  }
  const res = await fetch(`https://api.stripe.com/v1${path}`, { method, headers, body })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw) && raw.length <= 160
}

export function hubStatusHandler(_req: Request, res: Response): void {
  const cfg = getBillingConfig()
  const paidCount = getPaidTenantCount()
  const spotsRemaining = Math.max(0, cfg.maxPaidTenants - paidCount)
  const capReached = spotsRemaining <= 0
  const signupOpen = isHostedMode() && cfg.stripeConfigured && !cfg.forceWaitlist && !capReached
  res.json({
    ok: true,
    hostedMode: isHostedMode(),
    signupOpen,
    waitlistOnly: !signupOpen,
    reason: !cfg.stripeConfigured
      ? 'launching_soon'
      : cfg.forceWaitlist
        ? 'waitlist_enabled'
        : capReached
          ? 'capacity_reached'
          : 'open',
    priceUsdMonthly: 5,
    trialDays: cfg.trialDays,
    paidCount,
    maxPaidTenants: cfg.maxPaidTenants,
    spotsRemaining,
    apiPublicUrl: cfg.apiPublicUrl,
  })
}

export function hubWaitlistHandler(req: Request, res: Response): void {
  if (!checkPublicIpLimit(req)) {
    res.status(429).json({ ok: false, error: 'Too many requests. Try again in a minute.' })
    return
  }
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  if (!isValidEmail(email)) {
    res.status(400).json({ ok: false, error: 'Enter a valid email address.' })
    return
  }
  const entries = loadWaitlist()
  const idx = entries.findIndex((e) => e.email === email)
  if (idx >= 0) {
    res.json({ ok: true, alreadyJoined: true, position: idx + 1 })
    return
  }
  entries.push({
    email,
    createdAt: Date.now(),
    source: String(req.body?.source ?? 'om3ga-hub').slice(0, 40),
  })
  saveWaitlist(entries)
  console.log(`[billing] waitlist signup #${entries.length}`)
  res.json({ ok: true, alreadyJoined: false, position: entries.length })
}

export async function hubCheckoutHandler(req: Request, res: Response): Promise<void> {
  if (!checkPublicIpLimit(req)) {
    res.status(429).json({ ok: false, error: 'Too many requests. Try again in a minute.' })
    return
  }
  const cfg = getBillingConfig()
  if (!isHostedMode() || !cfg.stripeConfigured) {
    res.status(503).json({ ok: false, error: 'Managed signup is not open yet. Join the waitlist below.' })
    return
  }
  if (cfg.forceWaitlist || getPaidTenantCount() >= cfg.maxPaidTenants) {
    res.status(409).json({ ok: false, error: 'Initial capacity is full. Join the waitlist for the next batch.' })
    return
  }

  const email = String(req.body?.email ?? '').trim().toLowerCase()
  if (email && !isValidEmail(email)) {
    res.status(400).json({ ok: false, error: 'Enter a valid email address.' })
    return
  }

  const form: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][price]': cfg.stripePriceId,
    'line_items[0][quantity]': '1',
    allow_promotion_codes: 'true',
    success_url: `${cfg.publicUrl}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${cfg.publicUrl}?canceled=1`,
    'metadata[product]': 'om3ga-hub-hosted',
    'subscription_data[metadata][product]': 'om3ga-hub-hosted',
  }
  if (cfg.trialDays > 0) {
    form['subscription_data[trial_period_days]'] = String(cfg.trialDays)
  }
  if (email) {
    form.customer_email = email
  }

  const r = await stripeRequest('/checkout/sessions', 'POST', cfg.stripeSecret, form)
  if (!r.ok || !r.data?.url) {
    console.error('[billing] stripe checkout error:', r.status, r.data?.error?.message ?? '')
    res.status(502).json({ ok: false, error: 'Could not start Stripe Checkout. Please try again.' })
    return
  }
  res.json({ ok: true, url: String(r.data.url) })
}

export async function hubClaimHandler(req: Request, res: Response): Promise<void> {
  if (!checkPublicIpLimit(req)) {
    res.status(429).json({ ok: false, error: 'Too many requests. Try again in a minute.' })
    return
  }
  const sessionId = String(req.query.session_id ?? '').trim()
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
    res.status(400).json({ ok: false, error: 'Invalid checkout session ID.' })
    return
  }

  const cfg = getBillingConfig()
  const claims = loadPrunedClaims()
  let claim = claims[sessionId]

  if (!claim && cfg.stripeSecret) {
    const r = await stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}`, 'GET', cfg.stripeSecret)
    const s = r.data
    const paidOrTrial = s?.payment_status === 'paid' || s?.payment_status === 'no_payment_required'
    if (r.ok && s?.status === 'complete' && paidOrTrial) {
      const email = String(s?.customer_details?.email ?? s?.customer_email ?? '').trim().toLowerCase()
      const custId = typeof s?.customer === 'string' ? s.customer : ''
      const subId = typeof s?.subscription === 'string' ? s.subscription : ''
      const claimAddr = s?.customer_details?.address
      const prov = provisionPaidTenant({
        email,
        stripeCustomerId: custId,
        stripeSubscriptionId: subId,
        billingCountry: typeof claimAddr?.country === 'string' ? claimAddr.country : undefined,
        billingState: typeof claimAddr?.state === 'string' ? claimAddr.state : undefined,
      })
      if (prov.token) {
        claim = {
          tenantId: prov.tenant.id,
          token: prov.token,
          email: email || prov.tenant.label,
          createdAt: Date.now(),
        }
        storeClaim(sessionId, claim)
      } else {
        res.json({
          ok: true,
          alreadyProvisioned: true,
          backendUrl: cfg.apiPublicUrl,
          message: 'Your subscription is active. If you did not save your token, rotate it below or contact support@om3ga.ai.',
        })
        return
      }
    }
  }

  if (!claim) {
    res.status(404).json({
      ok: false,
      error: 'Checkout token expired or not yet ready. Wait a few seconds and retry, or contact support@om3ga.ai.',
    })
    return
  }

  if (!claim.firstClaimedAt) {
    claim.firstClaimedAt = Date.now()
    storeClaim(sessionId, claim)
  }

  res.json({
    ok: true,
    backendUrl: cfg.apiPublicUrl,
    token: claim.token,
    tenantId: claim.tenantId,
    email: claim.email,
  })
}

export function stripeWebhookHandler(req: Request, res: Response): void {
  const cfg = getBillingConfig()
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body ?? ''), 'utf8')
  const sig = String(req.headers['stripe-signature'] ?? '')

  if (!cfg.webhookSecret || !verifyStripeSignature(rawBody, sig, cfg.webhookSecret)) {
    res.status(400).json({ ok: false, error: 'invalid_stripe_signature' })
    return
  }

  let event: { type?: string; data?: { object?: any } }
  try {
    event = JSON.parse(rawBody.toString('utf8'))
  } catch {
    res.status(400).json({ ok: false, error: 'invalid_json' })
    return
  }

  const obj = event.data?.object
  if (event.type === 'checkout.session.completed' && obj) {
    const sessionId = String(obj.id ?? '').trim()
    const email = String(obj.customer_details?.email ?? obj.customer_email ?? '').trim().toLowerCase()
    const custId = typeof obj.customer === 'string' ? obj.customer : ''
    const subId = typeof obj.subscription === 'string' ? obj.subscription : ''
    const whAddr = obj.customer_details?.address
    const prov = provisionPaidTenant({
      email,
      stripeCustomerId: custId,
      stripeSubscriptionId: subId,
      billingCountry: typeof whAddr?.country === 'string' ? whAddr.country : undefined,
      billingState: typeof whAddr?.state === 'string' ? whAddr.state : undefined,
    })
    if (prov.token && sessionId) {
      storeClaim(sessionId, {
        tenantId: prov.tenant.id,
        token: prov.token,
        email: email || prov.tenant.label,
        createdAt: Date.now(),
      })
    }
    console.log(`[billing] provisioned tenant=${prov.tenant.id} created=${prov.created}`)
  } else if (event.type === 'customer.subscription.updated' && obj) {
    const status = String(obj.status ?? '')
    const active = status === 'active' || status === 'trialing'
    const updated = setTenantActiveByStripe({
      stripeSubscriptionId: typeof obj.id === 'string' ? obj.id : undefined,
      stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : undefined,
      active,
    })
    if (updated) console.log(`[billing] subscription.updated tenant=${updated.id} status=${status} active=${active}`)
  } else if (event.type === 'customer.subscription.deleted' && obj) {
    const updated = setTenantActiveByStripe({
      stripeSubscriptionId: typeof obj.id === 'string' ? obj.id : undefined,
      stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : undefined,
      active: false,
    })
    if (updated) console.log(`[billing] subscription.deleted tenant=${updated.id} active=false`)
  }

  res.json({ received: true })
}

export async function billingPortalHandler(_req: Request, res: Response): Promise<void> {
  const cfg = getBillingConfig()
  const cur = getCurrentTenant()
  if (!cur || !cfg.stripeSecret) {
    res.status(400).json({ ok: false, error: 'Billing portal unavailable for this token.' })
    return
  }
  const rec = getTenantById(cur.id)
  if (!rec?.stripeCustomerId) {
    res.status(400).json({ ok: false, error: 'This token is not linked to a Stripe subscription.' })
    return
  }
  const r = await stripeRequest('/billing_portal/sessions', 'POST', cfg.stripeSecret, {
    customer: rec.stripeCustomerId,
    return_url: cfg.publicUrl,
  })
  if (!r.ok || !r.data?.url) {
    res.status(502).json({ ok: false, error: 'Could not open Stripe Billing Portal.' })
    return
  }
  res.json({ ok: true, url: String(r.data.url) })
}

export function billingRotateTokenHandler(_req: Request, res: Response): void {
  const cur = getCurrentTenant()
  if (!cur) {
    res.status(401).json({ ok: false, error: 'Unauthorized' })
    return
  }
  const rotated = rotateTenantTokenById(cur.id)
  if (!rotated) {
    res.status(404).json({ ok: false, error: 'Tenant not found or inactive.' })
    return
  }
  console.log(`[billing] self-rotated token for tenant=${rotated.tenant.id}`)
  res.json({ ok: true, token: rotated.token, tenantId: rotated.tenant.id })
}

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { Request, Response, NextFunction } from 'express'
import type { WebSocket } from 'ws'
import { getCurrentTenant, getTenantFile, isHostedMode, type TenantInfo, type TenantTier } from './tenants.ts'

export type QuotaBucket = 'stt' | 'grok' | 'translate' | 'tts'

interface DailyUsage {
  date: string
  stt: number
  grok: number
  translate: number
  tts: number
  sonioxSec: number
}

interface TierLimits {
  burstPerMin: number
  stt: number
  grok: number
  translate: number
  tts: number
  sonioxSec: number
  maxConcurrentSoniox: number
}

function envInt(name: string, fallback: number): number {
  const raw = (process.env[name] ?? '').trim()
  if (!raw) return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

function getTierLimits(tier: TenantTier): TierLimits {
  if (tier === 'paid') {
    return {
      burstPerMin: envInt('RATE_LIMIT_BURST_PER_MIN', 45),
      stt: envInt('RATE_LIMIT_PAID_STT_DAILY', 400),
      grok: envInt('RATE_LIMIT_PAID_GROK_DAILY', 150),
      translate: envInt('RATE_LIMIT_PAID_TRANSLATE_DAILY', 400),
      tts: envInt('RATE_LIMIT_PAID_TTS_DAILY', 500),
      sonioxSec: envInt('RATE_LIMIT_PAID_SONIOX_DAILY_SEC', 5400),
      maxConcurrentSoniox: envInt('RATE_LIMIT_MAX_CONCURRENT_SONIOX', 2),
    }
  }
  return {
    burstPerMin: envInt('RATE_LIMIT_BURST_PER_MIN', 45),
    stt: envInt('RATE_LIMIT_BETA_STT_DAILY', 250),
    grok: envInt('RATE_LIMIT_BETA_GROK_DAILY', 80),
    translate: envInt('RATE_LIMIT_BETA_TRANSLATE_DAILY', 200),
    tts: envInt('RATE_LIMIT_BETA_TTS_DAILY', 250),
    sonioxSec: envInt('RATE_LIMIT_BETA_SONIOX_DAILY_SEC', 3600),
    maxConcurrentSoniox: envInt('RATE_LIMIT_MAX_CONCURRENT_SONIOX', 2),
  }
}

function utcDay(): string {
  return new Date().toISOString().slice(0, 10)
}

function nextUtcMidnightIso(): string {
  const now = new Date()
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)
  return new Date(next).toISOString()
}

function secondsUntilUtcMidnight(): number {
  const now = Date.now()
  const d = new Date(now)
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0)
  return Math.max(1, Math.ceil((next - now) / 1000))
}

const usageCache = new Map<string, DailyUsage>()
const burstBuckets = new Map<string, number[]>()
const activeSonioxSockets = new Map<string, number>()

function emptyUsage(date: string): DailyUsage {
  return { date, stt: 0, grok: 0, translate: 0, tts: 0, sonioxSec: 0 }
}

function loadUsage(tenantId: string): DailyUsage {
  const today = utcDay()
  const cached = usageCache.get(tenantId)
  if (cached && cached.date === today) return cached

  const file = getTenantFile('usage.json', tenantId)
  let record = emptyUsage(today)
  if (existsSync(file)) {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<DailyUsage>
      if (parsed && parsed.date === today) {
        record = {
          date: today,
          stt: Number(parsed.stt) || 0,
          grok: Number(parsed.grok) || 0,
          translate: Number(parsed.translate) || 0,
          tts: Number(parsed.tts) || 0,
          sonioxSec: Number(parsed.sonioxSec) || 0,
        }
      }
    } catch {}
  }
  usageCache.set(tenantId, record)
  return record
}

function saveUsage(tenantId: string, usage: DailyUsage): void {
  try {
    writeFileSync(getTenantFile('usage.json', tenantId), JSON.stringify(usage, null, 2), { mode: 0o600 })
  } catch {}
}

function checkBurst(tenantId: string, maxPerMin: number): { ok: boolean; retryAfterSec: number } {
  const now = Date.now()
  const cutoff = now - 60_000
  const arr = (burstBuckets.get(tenantId) ?? []).filter((ts) => ts > cutoff)
  if (arr.length >= maxPerMin) {
    const oldest = arr[0] ?? now
    burstBuckets.set(tenantId, arr)
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - now) / 1000)) }
  }
  arr.push(now)
  burstBuckets.set(tenantId, arr)
  return { ok: true, retryAfterSec: 0 }
}

const ROUTE_BUCKETS: Record<string, QuotaBucket> = {
  '/transcribe': 'stt',
  '/copilot/converse-audio': 'stt',
  '/grok/ask': 'grok',
  '/spanish/translate': 'translate',
  '/tts': 'tts',
}

export function hostedRateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!isHostedMode() || req.method !== 'POST') {
    next()
    return
  }
  const bucket = ROUTE_BUCKETS[req.path]
  if (!bucket) {
    next()
    return
  }
  const tenant = getCurrentTenant()
  if (!tenant) {
    next()
    return
  }

  const usage = loadUsage(tenant.id)
  if (tenant.tier === 'admin') {
    usage[bucket] += 1
    saveUsage(tenant.id, usage)
    next()
    return
  }

  const limits = getTierLimits(tenant.tier)
  const burst = checkBurst(tenant.id, limits.burstPerMin)
  if (!burst.ok) {
    res.setHeader('Retry-After', String(burst.retryAfterSec))
    res.status(429).json({
      error: 'rate_limit_exceeded',
      bucket: 'burst',
      limit: limits.burstPerMin,
      retryAfterSec: burst.retryAfterSec,
    })
    return
  }

  if (usage[bucket] >= limits[bucket]) {
    const retryAfterSec = secondsUntilUtcMidnight()
    res.setHeader('Retry-After', String(retryAfterSec))
    res.status(429).json({
      error: 'daily_quota_exceeded',
      bucket,
      limit: limits[bucket],
      used: usage[bucket],
      resetAt: nextUtcMidnightIso(),
      retryAfterSec,
    })
    return
  }

  usage[bucket] += 1
  saveUsage(tenant.id, usage)
  next()
}

export function checkSonioxUpgrade(tenant: TenantInfo | undefined): {
  ok: boolean
  error?: string
  limit?: number
  used?: number
  resetAt?: string
  retryAfterSec?: number
} {
  if (!isHostedMode() || !tenant || tenant.tier === 'admin') return { ok: true }
  const limits = getTierLimits(tenant.tier)
  const active = activeSonioxSockets.get(tenant.id) ?? 0
  if (active >= limits.maxConcurrentSoniox) {
    return {
      ok: false,
      error: 'too_many_concurrent_streams',
      limit: limits.maxConcurrentSoniox,
      used: active,
      retryAfterSec: 15,
    }
  }
  const usage = loadUsage(tenant.id)
  if (usage.sonioxSec >= limits.sonioxSec) {
    return {
      ok: false,
      error: 'daily_quota_exceeded',
      limit: limits.sonioxSec,
      used: usage.sonioxSec,
      resetAt: nextUtcMidnightIso(),
      retryAfterSec: secondsUntilUtcMidnight(),
    }
  }
  return { ok: true }
}

export function attachSonioxUsageTracker(ws: WebSocket, tenant: TenantInfo | undefined): void {
  if (!isHostedMode() || !tenant) return
  const tenantId = tenant.id
  const limits = getTierLimits(tenant.tier)
  activeSonioxSockets.set(tenantId, (activeSonioxSockets.get(tenantId) ?? 0) + 1)

  let lastTick = Date.now()
  let released = false

  const flushElapsed = (): DailyUsage => {
    const now = Date.now()
    const elapsedSec = Math.max(0, Math.round((now - lastTick) / 1000))
    lastTick = now
    const usage = loadUsage(tenantId)
    if (elapsedSec > 0) {
      usage.sonioxSec += elapsedSec
      saveUsage(tenantId, usage)
    }
    return usage
  }

  const timer = setInterval(() => {
    const usage = flushElapsed()
    if (tenant.tier !== 'admin' && usage.sonioxSec >= limits.sonioxSec) {
      try {
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({ type: 'error', message: 'Daily live caption limit reached. Resets at 00:00 UTC.' }))
        }
      } catch {}
      try { ws.close(4429, 'daily_quota_exceeded') } catch {}
    }
  }, 10_000)

  const release = () => {
    if (released) return
    released = true
    clearInterval(timer)
    flushElapsed()
    const nextCount = Math.max(0, (activeSonioxSockets.get(tenantId) ?? 1) - 1)
    if (nextCount === 0) activeSonioxSockets.delete(tenantId)
    else activeSonioxSockets.set(tenantId, nextCount)
  }

  ws.once('close', release)
  ws.once('error', release)
}

export function getTenantUsageSnapshot() {
  if (!isHostedMode()) return { hostedMode: false }
  const tenant = getCurrentTenant()
  if (!tenant) return { hostedMode: true, tenant: null }
  const usage = loadUsage(tenant.id)
  const limits = getTierLimits(tenant.tier)
  return {
    hostedMode: true,
    tenant: { id: tenant.id, tier: tenant.tier },
    unlimited: tenant.tier === 'admin',
    date: usage.date,
    resetAt: nextUtcMidnightIso(),
    used: {
      stt: usage.stt,
      grok: usage.grok,
      translate: usage.translate,
      tts: usage.tts,
      sonioxSec: usage.sonioxSec,
      activeSonioxStreams: activeSonioxSockets.get(tenant.id) ?? 0,
    },
    limits: tenant.tier === 'admin' ? null : limits,
  }
}

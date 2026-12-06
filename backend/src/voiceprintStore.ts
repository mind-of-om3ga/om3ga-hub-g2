import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getBaseDataDir, getCurrentTenantId, getTenantFile, isHostedMode } from './tenants.ts'
import { VP_BLOCKED_STATES } from './voiceGeo.ts'

// Version of the biometric disclosure the user signs. Bump this whenever the
// consent/policy language changes materially — enrollment then requires re-consent.
export const VP_POLICY_VERSION = 'vp-2026-12-06'

const VP_FILE = 'voiceprint.enc.json'
const CONSENT_FILE = 'voiceprint_consent.json'
const AUDIT_FILE = 'voiceprint_audit.log'
const MAX_VP_SAMPLES = 5
const RETENTION_MS = 365 * 24 * 60 * 60 * 1000
const SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000

export const isHostedVpEnabled = (): boolean => process.env.HOSTED_VP_ENABLED === 'true'

export interface ConsentRecord { agreedAt: number; policyVersion: string }
export interface VoiceprintRecord {
  embeddings: number[][]
  enrolledAt: number
  updatedAt: number
  policyVersion: string
}

function masterKey(): Buffer | null {
  const raw = (process.env.OM3GA_VP_KEY ?? '').trim()
  if (raw.length < 32) return null
  return Buffer.from(raw, 'utf8')
}

export const vpStorageReady = (): boolean => masterKey() !== null

// Per-tenant subkey via HKDF so one tenant's file can never be decrypted with
// another tenant's derived key, and the master key never touches disk.
function tenantKey(tenantId: string): Buffer {
  const mk = masterKey()
  if (!mk) throw new Error('vp_key_unset')
  return Buffer.from(hkdfSync('sha256', mk, Buffer.from('om3ga-vp-salt-v1'), Buffer.from(tenantId, 'utf8'), 32))
}

function encryptJson(obj: unknown, tenantId: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', tenantKey(tenantId), iv)
  const data = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(obj), 'utf8')), cipher.final()])
  const tag = cipher.getAuthTag()
  return JSON.stringify({
    v: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: data.toString('base64'),
  })
}

function decryptJson<T>(raw: string, tenantId: string): T | null {
  try {
    const p = JSON.parse(raw) as { v?: number; iv?: string; tag?: string; data?: string }
    if (p.v !== 1 || !p.iv || !p.tag || !p.data) return null
    const d = createDecipheriv('aes-256-gcm', tenantKey(tenantId), Buffer.from(p.iv, 'base64'))
    d.setAuthTag(Buffer.from(p.tag, 'base64'))
    const out = Buffer.concat([d.update(Buffer.from(p.data, 'base64')), d.final()])
    return JSON.parse(out.toString('utf8')) as T
  } catch {
    return null
  }
}

// Append-only destruction/consent audit. Deliberately contains NO biometric data.
export function vpAudit(entry: Record<string, unknown>): void {
  try {
    appendFileSync(
      join(getBaseDataDir(), AUDIT_FILE),
      JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n',
      { mode: 0o600 },
    )
  } catch {}
}

export function readConsent(tenantId = getCurrentTenantId()): ConsentRecord | null {
  try {
    const p = getTenantFile(CONSENT_FILE, tenantId)
    if (!existsSync(p)) return null
    const parsed = JSON.parse(readFileSync(p, 'utf8')) as Partial<ConsentRecord>
    if (typeof parsed.agreedAt !== 'number' || typeof parsed.policyVersion !== 'string') return null
    return { agreedAt: parsed.agreedAt, policyVersion: parsed.policyVersion }
  } catch {
    return null
  }
}

export function hasCurrentConsent(tenantId = getCurrentTenantId()): boolean {
  const c = readConsent(tenantId)
  return Boolean(c && c.policyVersion === VP_POLICY_VERSION)
}

export function writeConsent(tenantId = getCurrentTenantId()): ConsentRecord {
  const rec: ConsentRecord = { agreedAt: Date.now(), policyVersion: VP_POLICY_VERSION }
  writeFileSync(getTenantFile(CONSENT_FILE, tenantId), JSON.stringify(rec, null, 2), { mode: 0o600 })
  vpAudit({ tenantId, event: 'consent_signed', policyVersion: rec.policyVersion })
  return rec
}

// Clears the ACTIVE consent flag (file) so re-enrollment requires signing again.
// The append-only audit log keeps the historical consent_signed/consent_revoked trail.
export function revokeConsent(tenantId = getCurrentTenantId()): boolean {
  const p = getTenantFile(CONSENT_FILE, tenantId)
  if (!existsSync(p)) return false
  unlinkSync(p)
  vpAudit({ tenantId, event: 'consent_revoked' })
  return true
}

export function loadVoiceprint(tenantId = getCurrentTenantId()): VoiceprintRecord | null {
  try {
    const p = getTenantFile(VP_FILE, tenantId)
    if (!existsSync(p)) return null
    return decryptJson<VoiceprintRecord>(readFileSync(p, 'utf8'), tenantId)
  } catch {
    return null
  }
}

export function saveVoiceprint(embeddings: number[][], tenantId = getCurrentTenantId()): VoiceprintRecord {
  const prev = loadVoiceprint(tenantId)
  const rec: VoiceprintRecord = {
    embeddings: embeddings.slice(-MAX_VP_SAMPLES),
    enrolledAt: prev?.enrolledAt ?? Date.now(),
    updatedAt: Date.now(),
    policyVersion: VP_POLICY_VERSION,
  }
  writeFileSync(getTenantFile(VP_FILE, tenantId), encryptJson(rec, tenantId), { mode: 0o600 })
  return rec
}

export function deleteVoiceprint(
  reason: 'user_request' | 'retention_365d' | 'account_closed' | 'region_restricted',
  tenantId = getCurrentTenantId(),
): boolean {
  const p = getTenantFile(VP_FILE, tenantId)
  if (!existsSync(p)) return false
  unlinkSync(p)
  vpAudit({ tenantId, event: 'voiceprint_destroyed', reason })
  return true
}

// Last activity = newest mtime of any tenant file other than the voiceprint itself.
// The rate limiter rewrites the tenant usage ledger on every counted request, so
// any active user has a fresh file here. (Caveat: restoring tenant dirs from a
// backup refreshes mtimes and resets the clock — acceptable for a daily sweep.)
function lastActivityMs(userDir: string): number {
  let latest = 0
  try {
    for (const f of readdirSync(userDir)) {
      if (f === VP_FILE) continue
      try {
        const m = statSync(join(userDir, f)).mtimeMs
        if (m > latest) latest = m
      } catch {}
    }
  } catch {}
  return latest
}

export function purgeStaleVoiceprints(now = Date.now()): { checked: number; deleted: number } {
  if (!isHostedMode()) return { checked: 0, deleted: 0 }
  const usersRoot = join(getBaseDataDir(), 'users')
  let checked = 0
  let deleted = 0
  let activeIds: Set<string> | null = null
  const regionBlockedIds = new Set<string>()
  const blockedStates = new Set(VP_BLOCKED_STATES)
  try {
    const reg = JSON.parse(readFileSync(join(getBaseDataDir(), 'tenants.json'), 'utf8')) as {
      id?: string
      active?: boolean
      billingCountry?: string
      billingState?: string
    }[]
    activeIds = new Set(
      reg.filter((t) => t && t.active !== false && typeof t.id === 'string').map((t) => t.id as string),
    )
    for (const t of reg) {
      if (!t || typeof t.id !== 'string') continue
      const bc = (t.billingCountry ?? '').trim().toUpperCase()
      const bs = (t.billingState ?? '').trim().toUpperCase()
      if ((bc && bc !== 'US') || (bs && blockedStates.has(bs))) regionBlockedIds.add(t.id)
    }
  } catch {
    activeIds = null
  }
  let dirs: string[] = []
  try {
    dirs = readdirSync(usersRoot)
  } catch {
    return { checked, deleted }
  }
  for (const id of dirs) {
    const dir = join(usersRoot, id)
    const vpPath = join(dir, VP_FILE)
    if (!existsSync(vpPath)) continue
    checked++
    const inactiveAccount = activeIds !== null && !activeIds.has(id)
    const regionBlocked = regionBlockedIds.has(id)
    const idle = now - lastActivityMs(dir) > RETENTION_MS
    if (inactiveAccount || regionBlocked || idle) {
      const reason = inactiveAccount ? 'account_closed' : regionBlocked ? 'region_restricted' : 'retention_365d'
      try {
        unlinkSync(vpPath)
        deleted++
        vpAudit({ tenantId: id, event: 'voiceprint_destroyed', reason })
      } catch {}
      // Any automated purge also revokes the ACTIVE consent flag, so a returning
      // user must sign the biometric release again before re-enrolling.
      try {
        const consentPath = join(dir, CONSENT_FILE)
        if (existsSync(consentPath)) {
          unlinkSync(consentPath)
          vpAudit({ tenantId: id, event: 'consent_revoked', reason })
        }
      } catch {}
    }
  }
  return { checked, deleted }
}

export function startVoiceprintRetentionSweep(): void {
  if (!isHostedMode()) return
  const run = () => {
    try {
      const r = purgeStaleVoiceprints()
      if (r.checked > 0) console.log(`[voiceprint] retention sweep: checked=${r.checked} deleted=${r.deleted}`)
    } catch (err) {
      console.warn('[voiceprint] retention sweep failed:', err)
    }
  }
  setTimeout(run, 30_000)
  setInterval(run, SWEEP_INTERVAL_MS)
}

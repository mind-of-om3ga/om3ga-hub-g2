import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export type TenantTier = 'beta' | 'paid' | 'admin'
export interface TenantInfo {
  id: string
  label: string
  tier: TenantTier
  searchPlus?: boolean
}
export interface TenantRecord extends TenantInfo {
  tokenHash: string
  active: boolean
  createdAt: number
  email?: string
  stripeCustomerId?: string
  stripeSubscriptionId?: string
  stripeSearchPlusItemId?: string
  searchPlus?: boolean
  billingCountry?: string
  billingState?: string
}

const als = new AsyncLocalStorage<TenantInfo>()
let cachedMtime = -1
let cachedTenants: TenantRecord[] = []

export const isHostedMode = (): boolean => process.env.HOSTED_MODE === 'true'
export const getBaseDataDir = (): string => (process.env.OM3GA_DATA_DIR ?? '').trim() || join(homedir(), '.cc-g2')
export const getCurrentTenant = (): TenantInfo | null => als.getStore() ?? null
export const getCurrentTenantId = (): string => als.getStore()?.id ?? 'default'
export const runWithTenant = <T>(tenant: TenantInfo, fn: () => T): T => als.run(tenant, fn)
export const hashToken = (raw: string): string => createHash('sha256').update(raw, 'utf8').digest('hex')

export function getTenantDataDir(tenantId?: string): string {
  const base = getBaseDataDir()
  const dir = isHostedMode() ? join(base, 'users', (tenantId ?? getCurrentTenantId()).replace(/[^a-zA-Z0-9_-]/g, '_')) : base
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 })
  return dir
}
export const getTenantFile = (filename: string, tenantId?: string): string => join(getTenantDataDir(tenantId), filename)

function registryPath(): string { return join(getBaseDataDir(), 'tenants.json') }
function loadRegistry(force = false): TenantRecord[] {
  const p = registryPath()
  if (!existsSync(p)) { cachedMtime = -1; cachedTenants = []; return [] }
  const mt = statSync(p).mtimeMs
  if (!force && mt === cachedMtime) return cachedTenants
  try {
    const parsed = JSON.parse(readFileSync(p, 'utf8'))
    cachedTenants = Array.isArray(parsed) ? parsed : []
    cachedMtime = mt
  } catch { cachedTenants = [] }
  return cachedTenants
}
function saveRegistry(list: TenantRecord[]): void {
  const base = getBaseDataDir()
  if (!existsSync(base)) mkdirSync(base, { recursive: true, mode: 0o700 })
  writeFileSync(registryPath(), JSON.stringify(list, null, 2), { mode: 0o600 })
  cachedTenants = list; cachedMtime = statSync(registryPath()).mtimeMs
}

export const getTenantCount = (): number => loadRegistry().filter((t) => t.active).length
export const getPaidTenantCount = (): number => loadRegistry(true).filter((t) => t.active && t.tier === 'paid').length

export function getTenantById(id: string): TenantRecord | null {
  return loadRegistry(true).find((t) => t.id === id) ?? null
}

export function provisionPaidTenant(opts: {
  email?: string
  stripeCustomerId?: string
  stripeSubscriptionId?: string
  stripeSearchPlusItemId?: string
  searchPlus?: boolean
  billingCountry?: string
  billingState?: string
  label?: string
}): { tenant: TenantRecord; token: string | null; created: boolean } {
  const list = loadRegistry(true)
  const emailNorm = (opts.email ?? '').trim().toLowerCase()
  const custId = (opts.stripeCustomerId ?? '').trim()
  const subId = (opts.stripeSubscriptionId ?? '').trim()
  const searchItemId = (opts.stripeSearchPlusItemId ?? '').trim()
  const billCountry = (opts.billingCountry ?? '').trim().toUpperCase()
  const billState = (opts.billingState ?? '').trim().toUpperCase()

  const existing = list.find(
    (t) =>
      (subId && t.stripeSubscriptionId === subId) ||
      (custId && t.stripeCustomerId === custId)
  )
  if (existing) {
    existing.active = true
    existing.tier = 'paid'
    if (emailNorm) existing.email = emailNorm
    if (custId) existing.stripeCustomerId = custId
    if (subId) existing.stripeSubscriptionId = subId
    if (typeof opts.searchPlus === 'boolean') {
      existing.searchPlus = opts.searchPlus
      if (opts.searchPlus && searchItemId) existing.stripeSearchPlusItemId = searchItemId
      else if (!opts.searchPlus) delete existing.stripeSearchPlusItemId
    }
    if (billCountry) existing.billingCountry = billCountry
    if (billState) existing.billingState = billState
    saveRegistry(list)
    getTenantDataDir(existing.id)
    return { tenant: existing, token: null, created: false }
  }

  const label = (opts.label ?? emailNorm ?? 'paid-user').trim() || 'paid-user'
  const slugBase = label.split('@')[0] || label
  const slug = slugBase.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'user'
  const id = `${slug}-${randomBytes(3).toString('hex')}`
  const token = `om3ga_${randomBytes(24).toString('base64url')}`
  const rec: TenantRecord = {
    id,
    label,
    tier: 'paid',
    tokenHash: hashToken(token),
    active: true,
    createdAt: Date.now(),
    ...(emailNorm ? { email: emailNorm } : {}),
    ...(custId ? { stripeCustomerId: custId } : {}),
    ...(subId ? { stripeSubscriptionId: subId } : {}),
    ...(opts.searchPlus ? { searchPlus: true } : {}),
    ...(opts.searchPlus && searchItemId ? { stripeSearchPlusItemId: searchItemId } : {}),
    ...(billCountry ? { billingCountry: billCountry } : {}),
    ...(billState ? { billingState: billState } : {}),
  }
  list.push(rec)
  saveRegistry(list)
  getTenantDataDir(id)
  return { tenant: rec, token, created: true }
}

export function setTenantActiveByStripe(opts: {
  stripeSubscriptionId?: string
  stripeCustomerId?: string
  active: boolean
  searchPlus?: boolean
  stripeSearchPlusItemId?: string
}): TenantRecord | null {
  const list = loadRegistry(true)
  const subId = (opts.stripeSubscriptionId ?? '').trim()
  const custId = (opts.stripeCustomerId ?? '').trim()
  const target = list.find(
    (t) =>
      (subId && t.stripeSubscriptionId === subId) ||
      (custId && t.stripeCustomerId === custId)
  )
  if (!target) return null
  target.active = opts.active
  if (subId) target.stripeSubscriptionId = subId
  if (custId) target.stripeCustomerId = custId
  if (typeof opts.searchPlus === 'boolean') {
    target.searchPlus = opts.searchPlus
    if (opts.searchPlus && opts.stripeSearchPlusItemId) {
      target.stripeSearchPlusItemId = opts.stripeSearchPlusItemId
    } else if (!opts.searchPlus) {
      delete target.stripeSearchPlusItemId
    }
  } else if (!opts.active) {
    target.searchPlus = false
    delete target.stripeSearchPlusItemId
  }
  saveRegistry(list)
  return target
}

export function setTenantSearchPlusById(
  id: string,
  searchPlus: boolean,
  stripeSearchPlusItemId?: string,
): TenantRecord | null {
  const list = loadRegistry(true)
  const target = list.find((t) => t.id === id)
  if (!target) return null
  target.searchPlus = searchPlus
  if (searchPlus && stripeSearchPlusItemId) {
    target.stripeSearchPlusItemId = stripeSearchPlusItemId
  } else if (!searchPlus) {
    delete target.stripeSearchPlusItemId
  }
  saveRegistry(list)
  return target
}

export function provisionInvitedTenant(opts: {
  label: string
  tier?: TenantTier
}): { tenant: TenantRecord; token: string } {
  const list = loadRegistry(true)
  const label = (opts.label || 'beta-tester').trim() || 'beta-tester'
  const tier: TenantTier = opts.tier === 'paid' || opts.tier === 'admin' ? opts.tier : 'beta'
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'tester'
  const id = `${slug}-${randomBytes(3).toString('hex')}`
  const token = `om3ga_${randomBytes(24).toString('base64url')}`
  const rec: TenantRecord = {
    id,
    label,
    tier,
    tokenHash: hashToken(token),
    active: true,
    createdAt: Date.now(),
  }
  list.push(rec)
  saveRegistry(list)
  getTenantDataDir(id)
  return { tenant: rec, token }
}

export function setTenantActiveById(id: string, active: boolean): TenantRecord | null {
  const list = loadRegistry(true)
  const target = list.find((t) => t.id === id)
  if (!target) return null
  target.active = active
  saveRegistry(list)
  return target
}

export function rotateTenantTokenById(id: string): { tenant: TenantRecord; token: string } | null {
  const list = loadRegistry(true)
  const target = list.find((t) => t.id === id && t.active)
  if (!target) return null
  const token = `om3ga_${randomBytes(24).toString('base64url')}`
  target.tokenHash = hashToken(token)
  saveRegistry(list)
  return { tenant: target, token }
}

export function verifyTenantToken(presented: string | null | undefined): TenantInfo | null {
  if (!presented) return null
  const ph = Buffer.from(hashToken(presented), 'hex')
  for (const t of loadRegistry()) {
    if (!t.active || !t.tokenHash || t.tokenHash.length !== 64) continue
    const th = Buffer.from(t.tokenHash, 'hex')
    if (th.length === ph.length && timingSafeEqual(ph, th)) {
      return { id: t.id, label: t.label, tier: t.tier, searchPlus: Boolean(t.searchPlus) }
    }
  }
  return null
}

if (import.meta.main) {
  const [cmd, arg1, arg2] = process.argv.slice(2)
  const list = loadRegistry(true)
  if (cmd === 'add' && arg1) {
    const slug = arg1.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'user'
    const id = `${slug}-${randomBytes(3).toString('hex')}`
    const tier: TenantTier = arg2 === 'paid' || arg2 === 'admin' ? arg2 : 'beta'
    const token = `om3ga_${randomBytes(24).toString('base64url')}`
    list.push({ id, label: arg1, tier, tokenHash: hashToken(token), active: true, createdAt: Date.now() })
    saveRegistry(list); getTenantDataDir(id)
    console.log(JSON.stringify({ id, label: arg1, tier, token }, null, 2))
  } else if (cmd === 'list') {
    console.table(list.map(({ id, label, tier, searchPlus, active, createdAt }) => ({
      id, label, tier, searchPlus: Boolean(searchPlus), active, created: new Date(createdAt).toISOString().slice(0, 10),
    })))
  } else if ((cmd === 'revoke' || cmd === 'enable' || cmd === 'rotate') && arg1) {
    const t = list.find((x) => x.id === arg1 || x.label === arg1)
    if (!t) { console.error('Tenant not found:', arg1); process.exit(1) }
    if (cmd === 'rotate') {
      const token = `om3ga_${randomBytes(24).toString('base64url')}`
      t.tokenHash = hashToken(token); t.active = true; saveRegistry(list)
      console.log(JSON.stringify({ id: t.id, label: t.label, token }, null, 2))
    } else {
      t.active = cmd === 'enable'; saveRegistry(list); console.log(`${t.id} (${t.label}) active=${t.active}`)
    }
  } else {
    console.log('Usage: bun run src/tenants.ts <add LABEL [beta|paid|admin] | list | revoke ID | enable ID | rotate ID>')
  }
}

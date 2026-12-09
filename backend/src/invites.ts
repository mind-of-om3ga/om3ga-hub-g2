import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Request, Response } from 'express'
import {
  getBaseDataDir,
  getTenantById,
  isHostedMode,
  provisionInvitedTenant,
  rotateTenantTokenById,
  setTenantActiveById,
  type TenantTier,
} from './tenants.ts'

export interface InviteRecord {
  code: string
  label: string
  tier: TenantTier
  includeAi: boolean
  createdAt: number
  expiresAt: number | null
  revoked: boolean
  tenantId: string | null
  boundEvenUid: string | null
  boundEvenName?: string
  redeemedAt: number | null
  redeemCount: number
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const REDEEM_WINDOW_MS = 60_000
const REDEEM_MAX_PER_IP = 10
const redeemBuckets = new Map<string, number[]>()

function checkRedeemIpLimit(req: Request): boolean {
  const fwd = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim()
  const ip = fwd || req.socket.remoteAddress || 'unknown'
  const now = Date.now()
  if (redeemBuckets.size > 2000) {
    for (const [k, hits] of redeemBuckets) {
      if (hits.every((ts) => now - ts > REDEEM_WINDOW_MS)) redeemBuckets.delete(k)
    }
  }
  const hits = (redeemBuckets.get(ip) ?? []).filter((ts) => now - ts < REDEEM_WINDOW_MS)
  if (hits.length >= REDEEM_MAX_PER_IP) {
    redeemBuckets.set(ip, hits)
    return false
  }
  hits.push(now)
  redeemBuckets.set(ip, hits)
  return true
}

function invitesPath(): string {
  const base = getBaseDataDir()
  if (!existsSync(base)) mkdirSync(base, { recursive: true, mode: 0o700 })
  return join(base, 'invites.json')
}

function loadInvites(): InviteRecord[] {
  const p = invitesPath()
  if (!existsSync(p)) return []
  try {
    const parsed = JSON.parse(readFileSync(p, 'utf8'))
    return Array.isArray(parsed) ? (parsed as InviteRecord[]) : []
  } catch {
    return []
  }
}

function saveInvites(list: InviteRecord[]): void {
  writeFileSync(invitesPath(), JSON.stringify(list, null, 2), { mode: 0o600 })
}

export function normalizeInviteCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]+/g, '')
  if (!cleaned) return ''
  if (cleaned.startsWith('OM3GA-')) return cleaned
  if (cleaned.startsWith('OM3GA') && cleaned.length > 5) {
    return `OM3GA-${cleaned.slice(5).replace(/^-+/, '')}`
  }
  return `OM3GA-${cleaned.replace(/^-+/, '')}`
}

function generateShortCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    const bytes = randomBytes(6)
    let suffix = ''
    for (let i = 0; i < 6; i++) {
      suffix += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length]
    }
    const code = `OM3GA-${suffix}`
    if (!existing.has(code)) return code
  }
  return `OM3GA-${randomBytes(4).toString('hex').toUpperCase()}`
}

export function mintInvite(opts: {
  label: string
  tier?: TenantTier
  includeAi?: boolean
  customCode?: string
  expiresInDays?: number | null
}): InviteRecord {
  const list = loadInvites()
  const existingCodes = new Set(list.map((i) => i.code))
  const code = opts.customCode
    ? normalizeInviteCode(opts.customCode)
    : generateShortCode(existingCodes)
  if (!code || code === 'OM3GA-') throw new Error('Invalid invite code')
  if (existingCodes.has(code)) throw new Error(`Invite code already exists: ${code}`)

  const tier: TenantTier = opts.tier === 'paid' || opts.tier === 'admin' ? opts.tier : 'beta'
  const now = Date.now()
  const expiresAt =
    opts.expiresInDays && opts.expiresInDays > 0
      ? now + Math.round(opts.expiresInDays * 86_400_000)
      : null

  const rec: InviteRecord = {
    code,
    label: (opts.label || 'Beta Tester').trim() || 'Beta Tester',
    tier,
    includeAi: opts.includeAi !== false,
    createdAt: now,
    expiresAt,
    revoked: false,
    tenantId: null,
    boundEvenUid: null,
    redeemedAt: null,
    redeemCount: 0,
  }
  list.push(rec)
  saveInvites(list)
  return rec
}

export function revokeInvite(codeOrLabel: string): InviteRecord | null {
  const list = loadInvites()
  const norm = normalizeInviteCode(codeOrLabel)
  const target = list.find(
    (i) => i.code === norm || i.code === codeOrLabel.trim().toUpperCase() || i.label.toLowerCase() === codeOrLabel.trim().toLowerCase()
  )
  if (!target) return null
  target.revoked = true
  saveInvites(list)
  if (target.tenantId) {
    setTenantActiveById(target.tenantId, false)
  }
  return target
}

export function redeemInviteHandler(req: Request, res: Response): void {
  if (!isHostedMode()) {
    res.status(404).json({ ok: false, error: 'Invite codes are only enabled on the hosted server.' })
    return
  }
  if (!checkRedeemIpLimit(req)) {
    res.status(429).json({ ok: false, error: 'Too many attempts. Wait a minute and try again.' })
    return
  }

  const rawCode = String(req.body?.code ?? '').trim()
  const evenUid = String(req.body?.evenUid ?? '').trim().slice(0, 120)
  const evenName = String(req.body?.evenName ?? '').trim().slice(0, 120)

  const norm = normalizeInviteCode(rawCode)
  if (!norm || norm.length < 9) {
    res.status(400).json({ ok: false, error: 'Enter a valid invite code (e.g. OM3GA-XXXXXX).' })
    return
  }

  const list = loadInvites()
  const invite = list.find((i) => i.code === norm)
  if (!invite) {
    res.status(404).json({ ok: false, error: 'Invite code not found. Double-check the letters and numbers.' })
    return
  }
  if (invite.revoked) {
    res.status(403).json({ ok: false, error: 'This invite code has been revoked.' })
    return
  }
  if (invite.expiresAt && Date.now() > invite.expiresAt) {
    res.status(410).json({ ok: false, error: 'This invite code has expired.' })
    return
  }

  const backendUrl = (process.env.HUB_API_PUBLIC_URL ?? 'https://api.om3ga.ai').trim().replace(/\/+$/, '')

  // First-time redemption: create dedicated tenant & bind Even uid
  if (!invite.tenantId) {
    const { tenant, token } = provisionInvitedTenant({
      label: invite.label,
      tier: invite.tier,
    })
    invite.tenantId = tenant.id
    invite.boundEvenUid = evenUid || null
    if (evenName) invite.boundEvenName = evenName
    invite.redeemedAt = Date.now()
    invite.redeemCount = 1
    saveInvites(list)
    console.log(`[invites] redeemed ${invite.code} -> tenant=${tenant.id} (${invite.label}) uid=${evenUid ? 'bound' : 'none'}`)
    res.json({
      ok: true,
      backendUrl,
      token,
      label: invite.label,
      tier: invite.tier,
      includeAi: invite.includeAi,
      reclaimed: false,
    })
    return
  }

  // Already redeemed: allow seamless reinstall recovery ONLY for the same Even uid
  const existingTenant = getTenantById(invite.tenantId)
  if (!existingTenant || !existingTenant.active) {
    res.status(403).json({ ok: false, error: 'This invite account is no longer active.' })
    return
  }

  if (invite.boundEvenUid && evenUid && invite.boundEvenUid === evenUid) {
    const rotated = rotateTenantTokenById(existingTenant.id)
    if (!rotated) {
      res.status(500).json({ ok: false, error: 'Could not restore account token.' })
      return
    }
    invite.redeemCount += 1
    if (evenName) invite.boundEvenName = evenName
    saveInvites(list)
    console.log(`[invites] restored ${invite.code} for same Even uid -> tenant=${existingTenant.id}`)
    res.json({
      ok: true,
      backendUrl,
      token: rotated.token,
      label: invite.label,
      tier: invite.tier,
      includeAi: invite.includeAi,
      reclaimed: true,
    })
    return
  }

  res.status(409).json({
    ok: false,
    error: 'This invite code has already been activated on another device. Ask Chad for a fresh code.',
  })
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const cmd = args[0]
  if (cmd === 'mint' && args[1]) {
    const label = args[1]
    let tier: TenantTier = 'beta'
    let includeAi = true
    let customCode: string | undefined
    let expiresInDays: number | null = null
    for (let i = 2; i < args.length; i++) {
      if (args[i] === '--code' && args[i + 1]) customCode = args[++i]
      else if (args[i] === '--tier' && args[i + 1]) tier = args[++i] as TenantTier
      else if (args[i] === '--days' && args[i + 1]) expiresInDays = Number(args[++i])
      else if (args[i] === '--no-ai') includeAi = false
    }
    const rec = mintInvite({ label, tier, includeAi, customCode, expiresInDays })
    console.log(JSON.stringify(rec, null, 2))
    console.log('\n--- Ready to text ---')
    console.log(`Install OM3GA HUB in the Even Realities app, open it, and enter your invite code: ${rec.code}`)
  } else if (cmd === 'list') {
    const list = loadInvites()
    console.table(
      list.map((i) => ({
        code: i.code,
        label: i.label,
        tier: i.tier,
        ai: i.includeAi ? 'yes' : 'no',
        status: i.revoked ? 'REVOKED' : i.tenantId ? 'ACTIVE' : 'UNUSED',
        tenantId: i.tenantId ?? '-',
        evenUser: i.boundEvenName || (i.boundEvenUid ? `uid:${i.boundEvenUid.slice(0, 8)}` : '-'),
        redeems: i.redeemCount,
      }))
    )
  } else if (cmd === 'revoke' && args[1]) {
    const rec = revokeInvite(args[1])
    if (!rec) {
      console.error('Invite not found:', args[1])
      process.exit(1)
    }
    console.log(`Revoked ${rec.code} (${rec.label})${rec.tenantId ? ` + disabled tenant ${rec.tenantId}` : ''}`)
  } else {
    console.log('Usage:')
    console.log('  bun run src/invites.ts mint "Name" [--code OM3GA-CUSTOM] [--days 30] [--tier beta|paid|admin] [--no-ai]')
    console.log('  bun run src/invites.ts list')
    console.log('  bun run src/invites.ts revoke <CODE_OR_LABEL>')
  }
}

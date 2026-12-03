import * as crypto from 'node:crypto'
import type { Request, Response, NextFunction } from 'express'
import { isHostedMode, runWithTenant, verifyTenantToken, type TenantInfo } from './tenants.ts'

export function checkToken(expected: string, presented: string | undefined | null): boolean {
  if (!presented) return false
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(presented, 'utf8')
  if (a.length !== b.length) return false
  try { return crypto.timingSafeEqual(a, b) } catch { return false }
}

export function extractHeaderToken(req: Request): string | null {
  const h = req.header('authorization') ?? req.header('Authorization')
  if (!h) return null
  const m = /^Bearer\s+(.+)$/i.exec(h.trim())
  return m ? m[1]!.trim() : null
}

export function extractToken(req: Request): string | null {
  const headerTok = extractHeaderToken(req)
  if (headerTok) return headerTok
  const q = req.query.token
  return typeof q === 'string' && q.length > 0 ? q : null
}

export function verifyAnyToken(singleToken: string, presented: string | null | undefined): { ok: boolean; tenant?: TenantInfo } {
  if (isHostedMode()) {
    const tenant = verifyTenantToken(presented)
    return tenant ? { ok: true, tenant } : { ok: false }
  }
  return checkToken(singleToken, presented) ? { ok: true } : { ok: false }
}

export function bearerAuth(expectedToken: string) {
  return function (req: Request, res: Response, next: NextFunction) {
    const auth = verifyAnyToken(expectedToken, extractToken(req))
    if (!auth.ok) { res.status(401).json({ error: 'unauthorized' }); return }
    if (auth.tenant) { runWithTenant(auth.tenant, () => next()); return }
    next()
  }
}

export function blockInHostedMode(feature: string) {
  return function (_req: Request, res: Response, next: NextFunction) {
    if (isHostedMode()) { res.status(403).json({ error: 'disabled_in_hosted_mode', feature }); return }
    next()
  }
}

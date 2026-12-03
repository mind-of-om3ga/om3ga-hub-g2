import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { getTenantDataDir, getTenantFile } from './tenants.ts'
import type { Request, Response } from 'express'

const prefsPath = () => getTenantFile('ui-prefs.json')

function readMap(): Record<string, string> {
  try {
    const p = prefsPath()
    if (!existsSync(p)) return {}
    const parsed = JSON.parse(readFileSync(p, 'utf8'))
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeMap(data: Record<string, string>): void {
  getTenantDataDir()
  const p = prefsPath()
  writeFileSync(p, JSON.stringify(data, null, 2), { mode: 0o600 })
  try {
    chmodSync(p, 0o600)
  } catch {}
}

export function uiPrefsGetHandler(_req: Request, res: Response): void {
  res.json({ prefs: readMap() })
}

export function uiPrefsSaveHandler(req: Request, res: Response): void {
  const incoming = req.body?.prefs
  if (!incoming || typeof incoming !== 'object') {
    res.status(400).json({ error: 'prefs object required' })
    return
  }
  const cur = readMap()
  for (const [k, v] of Object.entries(incoming as Record<string, unknown>)) {
    if (typeof k === 'string' && typeof v === 'string') {
      cur[k] = v
    }
  }
  writeMap(cur)
  res.json({ ok: true })
}

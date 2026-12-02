import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Request, Response } from 'express'

const DATA_DIR = join(homedir(), '.cc-g2')
const PREFS_PATH = join(DATA_DIR, 'ui-prefs.json')

function readMap(): Record<string, string> {
  try {
    if (!existsSync(PREFS_PATH)) return {}
    const parsed = JSON.parse(readFileSync(PREFS_PATH, 'utf8'))
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeMap(data: Record<string, string>): void {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 })
  writeFileSync(PREFS_PATH, JSON.stringify(data, null, 2), { mode: 0o600 })
  try {
    chmodSync(PREFS_PATH, 0o600)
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

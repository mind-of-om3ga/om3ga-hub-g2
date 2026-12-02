import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { resolveContact, SELF_NAMES } from './sms.ts'

export interface CallAlert {
  id: string
  caller: string
  address?: string
  status: string
  ts: number
  isContact?: boolean
}

const DATA_DIR = join(homedir(), '.cc-g2')
const CALLS_FILE = join(DATA_DIR, 'calls.json')

function loadCalls(): CallAlert[] {
  try {
    if (!existsSync(CALLS_FILE)) return []
    const raw = JSON.parse(readFileSync(CALLS_FILE, 'utf8'))
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

function saveCalls(items: CallAlert[]): void {
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(CALLS_FILE, JSON.stringify(items.slice(-100), null, 2))
  } catch {}
}

let calls: CallAlert[] = loadCalls()

export function listCalls(): CallAlert[] {
  return calls
}

export function addIncomingCall(
  caller: string,
  opts?: { id?: string; address?: string; status?: string; ts?: number; isContact?: boolean }
): CallAlert | null {
  if (opts?.id && calls.some((c) => c.id === opts.id)) {
    return calls.find((c) => c.id === opts.id) ?? null
  }
  const resolved = resolveContact(caller, opts?.address)
  const cleanCaller = (caller || '').trim()
  const verifiedFallback =
    !resolved &&
    opts?.isContact === true &&
    /[a-zA-Z]/.test(cleanCaller) &&
    !cleanCaller.includes('@') &&
    !/rbm\.google/i.test(cleanCaller) &&
    !SELF_NAMES.has(cleanCaller.toLowerCase())
  const isContact = Boolean(resolved || verifiedFallback)
  const cleanAddr = (opts?.address || cleanCaller).trim()
  if (!isContact) {
    if (
      !cleanCaller ||
      cleanCaller.includes('@') ||
      cleanAddr.includes('@') ||
      /rbm\.google/i.test(cleanCaller) ||
      /rbm\.google/i.test(cleanAddr) ||
      SELF_NAMES.has(cleanCaller.toLowerCase())
    ) {
      console.log('[calls] ignored invalid caller:', caller)
      return null
    }
  }

  const item: CallAlert = {
    id: opts?.id || `call-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    caller: resolved ? resolved.name : cleanCaller,
    address: resolved ? resolved.address : cleanAddr,
    status: opts?.status || 'Missed',
    ts: opts?.ts ?? Date.now(),
    isContact,
  }
  calls = [...calls, item].sort((a, b) => a.ts - b.ts).slice(-100)
  saveCalls(calls)
  return item
}

export function dismissCall(id: string): boolean {
  const target = calls.find((c) => c.id === id)
  if (!target) return false
  target.status = 'dismissed'
  saveCalls(calls)
  return true
}

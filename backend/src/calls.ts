import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { getCurrentTenantId, getTenantDataDir, getTenantFile } from './tenants.ts'
import { resolveContact, SELF_NAMES } from './sms.ts'

export interface CallAlert {
  id: string
  caller: string
  address?: string
  status: string
  ts: number
  isContact?: boolean
}

const callsFile = () => getTenantFile('calls.json')

function loadCalls(): CallAlert[] {
  try {
    const cf = callsFile()
    if (!existsSync(cf)) return []
    const raw = JSON.parse(readFileSync(cf, 'utf8'))
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

function saveCalls(items: CallAlert[]): void {
  try {
    getTenantDataDir()
    writeFileSync(callsFile(), JSON.stringify(items.slice(-100), null, 2))
  } catch {}
}

const callsByTenant = new Map<string, CallAlert[]>()
function getCalls(): CallAlert[] {
  const tid = getCurrentTenantId()
  let list = callsByTenant.get(tid)
  if (!list) { list = loadCalls(); callsByTenant.set(tid, list) }
  return list
}
function setCalls(list: CallAlert[]): void { callsByTenant.set(getCurrentTenantId(), list) }

export function listCalls(): CallAlert[] {
  return getCalls()
}

export function addIncomingCall(
  caller: string,
  opts?: { id?: string; address?: string; status?: string; ts?: number; isContact?: boolean }
): CallAlert | null {
  const calls = getCalls()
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
  const nextCalls = [...calls, item].sort((a, b) => a.ts - b.ts).slice(-100)
  setCalls(nextCalls)
  saveCalls(nextCalls)
  return item
}

export function dismissCall(id: string): boolean {
  const calls = getCalls()
  const target = calls.find((c) => c.id === id)
  if (!target) return false
  target.status = 'dismissed'
  saveCalls(calls)
  return true
}

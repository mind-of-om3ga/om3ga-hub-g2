import { store } from './store'
import { getHubPrefs } from './hubConfig'

export interface SmsItem {
  id: string
  sender: string
  address?: string
  chatGuid?: string
  isGroup?: boolean
  fromName?: string
  body: string
  ts: number
  direction?: 'in' | 'out'
  isContact?: boolean
}

export interface CallItem {
  id: string
  caller: string
  address?: string
  status: string
  ts: number
  isContact?: boolean
}

const SELF_NUMBERS = new Set(
  String(import.meta.env.VITE_SELF_PHONE_NUMBERS ?? '')
    .split(',')
    .map((s) => s.replace(/\D/g, '').slice(-10))
    .filter((s) => s.length === 10)
)
const SELF_NAMES = new Set(
  String(import.meta.env.VITE_SELF_CONTACT_NAMES ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
)

let cachedSms: SmsItem[] = []
let cachedCalls: CallItem[] = []
let activeSmsRecipient: { name: string; address: string } | null = null
export interface LiveCallAlertState {
  call: CallItem
  selectedOption: 0 | 1
  expiresAt: number
}

const LIVE_CALL_BANNER_MS = 25_000
const seenCallAlertIds = new Set<string>()
let callsSeeded = false
let liveCallAlert: LiveCallAlertState | null = null
let liveCallExpireTimer: ReturnType<typeof setTimeout> | null = null

let pollingStarted = false
const listeners = new Set<() => void>()

function emitSmsAndCalls(): void {
  listeners.forEach((fn) => fn())
}

export function triggerLiveCallAlert(call: CallItem): boolean {
  if (!call?.id || seenCallAlertIds.has(call.id)) return false
  if (!isVerifiedContactRecord(call.caller, call.address, call.isContact)) return false
  const st = (call.status || '').toLowerCase()
  if (st === 'outgoing' || st === 'answered' || st === 'dismissed') {
    seenCallAlertIds.add(call.id)
    return false
  }
  if (st !== 'ringing' && st !== 'incoming' && Date.now() - call.ts > 120_000) {
    seenCallAlertIds.add(call.id)
    return false
  }
  seenCallAlertIds.add(call.id)
  if (!cachedCalls.some((c) => c.id === call.id)) {
    cachedCalls = [...cachedCalls, call].slice(-25)
  }
  liveCallAlert = {
    call,
    selectedOption: 0,
    expiresAt: Date.now() + LIVE_CALL_BANNER_MS,
  }
  if (liveCallExpireTimer) clearTimeout(liveCallExpireTimer)
  liveCallExpireTimer = setTimeout(() => {
    liveCallAlert = null
    liveCallExpireTimer = null
    emitSmsAndCalls()
  }, LIVE_CALL_BANNER_MS)
  emitSmsAndCalls()
  return true
}

export function getLiveCallAlert(): LiveCallAlertState | null {
  if (liveCallAlert && Date.now() >= liveCallAlert.expiresAt) {
    liveCallAlert = null
    if (liveCallExpireTimer) {
      clearTimeout(liveCallExpireTimer)
      liveCallExpireTimer = null
    }
  }
  return liveCallAlert
}

export function moveLiveCallOption(delta: number): void {
  if (!liveCallAlert) return
  liveCallAlert = {
    ...liveCallAlert,
    selectedOption: delta === 0 ? liveCallAlert.selectedOption : (liveCallAlert.selectedOption === 0 ? 1 : 0),
  }
  emitSmsAndCalls()
}

export function dismissLiveCallAlert(): void {
  if (liveCallExpireTimer) {
    clearTimeout(liveCallExpireTimer)
    liveCallExpireTimer = null
  }
  if (!liveCallAlert) return
  liveCallAlert = null
  emitSmsAndCalls()
}

export async function performLiveCallAction(action: 'answer' | 'decline'): Promise<string | null> {
  const active = getLiveCallAlert()
  if (!active) return null
  const { call } = active
  dismissLiveCallAlert()
  const { baseUrl } = getBackendConfig()
  if (baseUrl) {
    try {
      await fetch(`${baseUrl.replace(/\/$/, '')}/api/calls/action`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action,
          callId: call.id,
          address: call.address,
          caller: call.caller,
        }),
      })
    } catch (err) {
      console.warn('[sms] call action post failed:', err)
    }
  }
  return call.caller || call.address || 'Caller'
}

function getBackendConfig(): { baseUrl: string; token: string } {
  const c = store.getCompanionCreds()
  return {
    baseUrl: c?.url || '',
    token: c?.token || '',
  }
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const { token } = getBackendConfig()
  const h: Record<string, string> = { ...extra }
  if (token) h['Authorization'] = `Bearer ${token}`
  return h
}

export function isGroupChatAddress(raw?: string): boolean {
  const v = (raw || '').trim()
  return Boolean(v && (v.includes(';+;') || /^chat\d+/i.test(v)))
}

export function normPhoneClient(raw?: string): string {
  if (!raw || raw.includes('@') || raw.includes(';') || isGroupChatAddress(raw) || /rbm\.google/i.test(raw)) return ''
  const d = raw.replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : ''
}

export function isVerifiedContactRecord(nameOrSender: string, address?: string, isContactFlag?: boolean): boolean {
  const s = (nameOrSender || '').trim()
  const addr = (address || '').trim()
  if (!s || s.toLowerCase() === 'unknown') return false
  if (isGroupChatAddress(addr)) {
    const contactsOnly = getHubPrefs().contactsOnlyAlerts !== false
    if (!contactsOnly) return true
    return isContactFlag !== false
  }
  if (s.includes('@') || addr.includes('@') || /rbm\.google/i.test(s) || /rbm\.google/i.test(addr)) return false

  const norm = normPhoneClient(addr) || normPhoneClient(s)
  if (norm && SELF_NUMBERS.has(norm)) return false
  if (SELF_NAMES.has(s.toLowerCase())) return false

  const contactsOnly = getHubPrefs().contactsOnlyAlerts !== false
  if (!contactsOnly) return true

  if (isContactFlag === false) return false
  // Must contain letters (a saved Contact Name, never a raw phone number like "(934) 647-8797")
  if (!/[a-zA-Z]/.test(s)) return false
  return true
}

export function getCachedSms(): SmsItem[] {
  return cachedSms
}

export function getCachedCalls(): CallItem[] {
  return cachedCalls
}

export function setActiveSmsRecipient(target: string | { name: string; address: string } | null): void {
  if (!target) {
    activeSmsRecipient = null
  } else if (typeof target === 'string') {
    activeSmsRecipient = { name: target, address: target }
  } else {
    activeSmsRecipient = { name: target.name, address: target.address || target.name }
  }
}

export function getActiveSmsRecipient(): string | null {
  return activeSmsRecipient ? activeSmsRecipient.address : null
}

export function getActiveSmsDisplayName(): string | null {
  return activeSmsRecipient ? activeSmsRecipient.name : null
}

async function pollOnce(): Promise<void> {
  const { baseUrl } = getBackendConfig()
  if (!baseUrl) return
  try {
    const res = await fetch(`${baseUrl}/api/sms`, { headers: authHeaders() })
    if (res.ok) {
      const data = await res.json()
      const list = Array.isArray(data) ? data : (data?.messages ?? [])
      cachedSms = list
      listeners.forEach((fn) => fn())
    }
  } catch {}
  try {
    const cres = await fetch(`${baseUrl}/api/calls`, { headers: authHeaders() })
    if (cres.ok) {
      const cdata = await cres.json()
      const clist = Array.isArray(cdata) ? cdata : (cdata?.calls ?? [])
      cachedCalls = clist.slice(-25)
      if (!callsSeeded) {
        callsSeeded = true
        for (const c of cachedCalls) {
          if (c?.id) seenCallAlertIds.add(c.id)
        }
      } else {
        for (const c of cachedCalls) {
          if (c?.id && !seenCallAlertIds.has(c.id)) {
            triggerLiveCallAlert(c)
          }
        }
      }
      listeners.forEach((fn) => fn())
    }
  } catch {}
  await pollContactsIfNeeded(baseUrl)
}

export function startSmsPolling(onUpdate?: () => void): () => void {
  if (onUpdate) listeners.add(onUpdate)
  if (!pollingStarted) {
    pollingStarted = true
    void pollOnce()
    setInterval(() => { void pollOnce() }, 5_000)
  }
  return () => {
    if (onUpdate) listeners.delete(onUpdate)
  }
}

export async function sendSmsReply(to: string, body: string, displayName?: string): Promise<boolean> {
  const { baseUrl } = getBackendConfig()
  const targetName = displayName || activeSmsRecipient?.name || to
  const targetAddr = to || activeSmsRecipient?.address || ''
  if (!baseUrl || !targetAddr || !body.trim()) return false
  try {
    const res = await fetch(`${baseUrl}/api/sms/reply`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        to: targetAddr,
        recipient: targetAddr,
        sender: targetName,
        address: targetAddr,
        body: body.trim(),
      }),
    })
    if (res.ok) {
      const grp = isGroupChatAddress(targetAddr)
      cachedSms = [
        ...cachedSms,
        {
          id: 'local-' + Date.now(),
          sender: targetName,
          address: targetAddr,
          ...(grp ? { isGroup: true, chatGuid: targetAddr, fromName: 'You' } : {}),
          body: body.trim(),
          ts: Date.now(),
          direction: 'out' as const,
          isContact: true,
        },
      ]
      listeners.forEach((fn) => fn())
      return true
    }
  } catch {}
  return false
}

export async function refreshSms(): Promise<void> {
  await pollOnce()
}


export interface ContactEntry {
  name: string
  address: string
}

export interface PendingDialInfo {
  name: string
  address: string
  telHref: string
  ts: number
}

const CONTACTS_LS_KEY = 'om3ga_contacts_dir_v1'
let cachedContacts: ContactEntry[] = (() => {
  try {
    const raw = window.localStorage.getItem(CONTACTS_LS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as ContactEntry[]
    }
  } catch {}
  return []
})()
let lastContactsPollAt = 0
let pendingDial: PendingDialInfo | null = null

async function pollContactsIfNeeded(baseUrl: string): Promise<void> {
  if (Date.now() - lastContactsPollAt < 60_000 && cachedContacts.length > 0) return
  lastContactsPollAt = Date.now()
  try {
    const res = await fetch(`${baseUrl}/api/contacts`, { headers: authHeaders() })
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data?.contacts)) {
        cachedContacts = data.contacts as ContactEntry[]
        try { window.localStorage.setItem(CONTACTS_LS_KEY, JSON.stringify(cachedContacts)) } catch {}
        listeners.forEach((fn) => fn())
      }
    }
  } catch {}
}

export function subscribeSmsClient(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function getCachedContacts(): ContactEntry[] {
  return cachedContacts
}

export function findContactByVoiceQuery(rawQuery: string): ContactEntry | null {
  const cleaned = (rawQuery || '')
    .trim()
    .replace(/^(call|dial|phone|ring)\s+/i, '')
    .replace(/[.!?,;:]+$/g, '')
    .trim()
    .toLowerCase()
  if (!cleaned) return null

  const pool: ContactEntry[] = [...cachedContacts]
  for (const c of cachedCalls) {
    if (c.caller && c.address && !pool.some((p) => p.name.toLowerCase() === c.caller.toLowerCase())) {
      pool.push({ name: c.caller, address: c.address })
    }
  }
  for (const m of cachedSms) {
    if (m.isGroup || isGroupChatAddress(m.chatGuid) || isGroupChatAddress(m.address)) continue
    if (m.sender && m.address && !pool.some((p) => p.name.toLowerCase() === m.sender.toLowerCase())) {
      pool.push({ name: m.sender, address: m.address })
    }
  }

  const exact = pool.find((c) => c.name.toLowerCase() === cleaned)
  if (exact) return exact
  const starts = pool.find((c) => c.name.toLowerCase().startsWith(cleaned + ' ') || c.name.toLowerCase().startsWith(cleaned))
  if (starts) return starts
  const wordMatch = pool.find((c) => c.name.toLowerCase().split(/\s+/).includes(cleaned))
  if (wordMatch) return wordMatch
  const sub = pool.find((c) => c.name.toLowerCase().includes(cleaned))
  return sub ?? null
}

export function formatDialableTel(rawAddress?: string): string {
  const raw = (rawAddress || '').trim()
  if (!raw) return ''
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10) return `tel:+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `tel:+${digits}`
  if (digits.length >= 7) return `tel:+${digits}`
  return ''
}

export function getPendingDial(): PendingDialInfo | null {
  if (pendingDial && Date.now() - pendingDial.ts > 120_000) {
    pendingDial = null
  }
  return pendingDial
}

export function clearPendingDial(): void {
  pendingDial = null
  listeners.forEach((fn) => fn())
}

export function triggerOutgoingCall(address?: string, displayName?: string): boolean {
  const telHref = formatDialableTel(address)
  if (!telHref) return false
  pendingDial = {
    name: (displayName || address || 'Contact').trim(),
    address: (address || '').trim(),
    telHref,
    ts: Date.now(),
  }
  listeners.forEach((fn) => fn())
  try {
    const a = document.createElement('a')
    a.href = telHref
    a.target = '_top'
    a.rel = 'noopener'
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    setTimeout(() => {
      try { document.body.removeChild(a) } catch {}
    }, 300)
  } catch {
    try { window.location.href = telHref } catch {}
  }
  return true
}

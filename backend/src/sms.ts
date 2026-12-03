import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { getCurrentTenantId, getTenantDataDir, getTenantFile } from './tenants.ts'

export interface SmsItem {
  id: string
  sender: string
  address?: string
  body: string
  ts: number
  direction: 'in' | 'out'
  sent?: boolean
  isContact?: boolean
}

const smsFile = () => getTenantFile('sms.json')
const contactsFile = () => getTenantFile('contacts.json')
const SELF_NUMBERS = new Set(
  (process.env.SELF_PHONE_NUMBERS ?? '')
    .split(',')
    .map((s) => s.replace(/\D/g, '').slice(-10))
    .filter((s) => s.length === 10)
)
export const SELF_NAMES = new Set(
  (process.env.SELF_CONTACT_NAMES ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
)

export function normPhone(raw: string): string {
  if (!raw || raw.includes('@') || /rbm\.google/i.test(raw)) return ''
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 10) return ''
  return digits.slice(-10)
}

function loadContacts(): Record<string, string> {
  try {
    const cf = contactsFile()
    if (!existsSync(cf)) return {}
    const raw = JSON.parse(readFileSync(cf, 'utf8'))
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

const contactsByTenant = new Map<string, Record<string, string>>()
function getContactsMap(): Record<string, string> {
  const tid = getCurrentTenantId()
  let m = contactsByTenant.get(tid)
  if (!m) { m = loadContacts(); contactsByTenant.set(tid, m) }
  return m
}
function setContactsMap(m: Record<string, string>): void { contactsByTenant.set(getCurrentTenantId(), m) }

function capPerThread(items: SmsItem[]): SmsItem[] {
  const byPeer = new Map<string, SmsItem[]>()
  for (const m of items) {
    const key = normPhone(m.address || m.sender) || m.sender.toLowerCase()
    const list = byPeer.get(key) ?? []
    list.push(m)
    byPeer.set(key, list)
  }
  const kept: SmsItem[] = []
  for (const list of byPeer.values()) {
    list.sort((a, b) => a.ts - b.ts)
    kept.push(...list.slice(-50))
  }
  kept.sort((a, b) => a.ts - b.ts)
  return kept
}

export function resolveContact(rawSender: string, rawAddress?: string): { name: string; address: string } | null {
  const s = (rawSender || '').trim()
  const a = (rawAddress || s).trim()
  if (!s || s.includes('@') || a.includes('@') || /rbm\.google/i.test(s) || /rbm\.google/i.test(a)) {
    return null
  }

  const norm = normPhone(a) || normPhone(s)
  if (norm && SELF_NUMBERS.has(norm)) return null

  const contactsMap = getContactsMap()
  if (norm && contactsMap[norm]) {
    return { name: contactsMap[norm]!, address: `+1${norm}` }
  }

  const nameMatch = Object.entries(contactsMap).find(([, nm]) => nm.toLowerCase() === s.toLowerCase())
  if (nameMatch && !SELF_NUMBERS.has(nameMatch[0])) {
    return { name: nameMatch[1], address: `+1${norm || nameMatch[0]}` }
  }

  return null
}

const RU_TAPBACKS: Array<[RegExp, string]> = [
  [/^Понравилось\s+/u, 'Liked '],
  [/^Нравится\s+/u, 'Liked '],
  [/^Не\s+понравилось\s+/u, 'Disliked '],
  [/^Сме[её]тся\s+над\s+/u, 'Laughed at '],
  [/^В\s+восторге\s+от\s+/u, 'Loved '],
  [/^Подчеркнул[аои]?\s+/u, 'Emphasized '],
  [/^Выделил[аои]?\s+/u, 'Emphasized '],
  [/^Удивил(?:ся|ась)\s+/u, 'Questioned '],
  [/^Под\s+вопросом\s+/u, 'Questioned '],
  [/^Удалена\s+реакция\s+/u, 'Removed reaction from '],
]

function normalizeSmsBody(raw: string): string {
  let text = (raw || '').trim()
  for (const [re, rep] of RU_TAPBACKS) {
    if (re.test(text)) {
      text = text.replace(re, rep).replace(/«/g, '"').replace(/»/g, '"')
      text = text.replace(/"\s+([^"]*?)\s+"/g, '"$1"').replace(/\s+"/g, '"')
      break
    }
  }
  return text.trim()
}

function loadSms(): SmsItem[] {
  try {
    const sf = smsFile()
    if (!existsSync(sf)) return []
    const raw = JSON.parse(readFileSync(sf, 'utf8'))
    if (!Array.isArray(raw)) return []
    return capPerThread(
      raw.filter((m) => {
        const res = resolveContact(m.sender || '', m.address)
        if (res) {
          m.sender = res.name
          m.address = res.address
          m.isContact = true
          return true
        }
        const rawS = String(m.sender || '').trim()
        const rawA = String(m.address || rawS).trim()
        if (!rawS || /rbm\.google/i.test(rawS) || /rbm\.google/i.test(rawA)) return false
        const norm = normPhone(rawA) || normPhone(rawS)
        if (norm && SELF_NUMBERS.has(norm)) return false
        m.sender = rawS
        m.address = norm ? `+1${norm}` : rawA
        m.isContact = false
        return true
      })
    )
  } catch {
    return []
  }
}

function saveSms(items: SmsItem[]): void {
  try {
    getTenantDataDir()
    writeFileSync(smsFile(), JSON.stringify(capPerThread(items), null, 2))
  } catch {}
}

const messagesByTenant = new Map<string, SmsItem[]>()
function getMessages(): SmsItem[] {
  const tid = getCurrentTenantId()
  let list = messagesByTenant.get(tid)
  if (!list) {
    list = loadSms().map((m) => ({ ...m, body: normalizeSmsBody(m.body) }))
    messagesByTenant.set(tid, list)
  }
  return list
}
function setMessages(list: SmsItem[]): void { messagesByTenant.set(getCurrentTenantId(), list) }

export function saveContactsMap(incoming: Record<string, string>): number {
  const merged: Record<string, string> = { ...getContactsMap() }
  for (const [k, v] of Object.entries(incoming || {})) {
    const nk = normPhone(k)
    if (nk && !SELF_NUMBERS.has(nk) && typeof v === 'string' && v.trim()) {
      merged[nk] = v.trim()
    }
  }
  setContactsMap(merged)
  try {
    getTenantDataDir()
    writeFileSync(contactsFile(), JSON.stringify(merged, null, 2))
  } catch {}

  const reloaded = loadSms()
  setMessages(reloaded)
  saveSms(reloaded)
  return Object.keys(merged).length
}

export function listSms(): SmsItem[] {
  return getMessages()
}

export function addIncomingSms(
  sender: string,
  body: string,
  opts?: { id?: string; address?: string; ts?: number; direction?: 'in' | 'out'; isContact?: boolean }
): SmsItem | null {
  const messages = getMessages()
  if (opts?.id && messages.some((m) => m.id === opts.id)) {
    return messages.find((m) => m.id === opts.id) ?? null
  }
  const resolved = resolveContact(sender, opts?.address)
  const cleanSender = (sender || '').trim()
  const cleanAddr = (opts?.address || cleanSender).trim()
  let finalSender: string
  let finalAddr: string
  let isContact: boolean
  if (resolved) {
    finalSender = resolved.name
    finalAddr = resolved.address
    isContact = true
  } else {
    if (!cleanSender || /rbm\.google/i.test(cleanSender) || /rbm\.google/i.test(cleanAddr)) {
      return null
    }
    const norm = normPhone(cleanAddr) || normPhone(cleanSender)
    if (norm && SELF_NUMBERS.has(norm)) return null
    finalSender = cleanSender
    finalAddr = norm ? `+1${norm}` : cleanAddr
    isContact = false
  }

  const cleanBody = normalizeSmsBody(body)
  const ts = opts?.ts ?? Date.now()
  const dup = messages.find(
    (m) =>
      (m.address === finalAddr || m.sender === finalSender) &&
      m.body === cleanBody &&
      Math.abs(m.ts - ts) < 90_000
  )
  if (dup) return dup

  const item: SmsItem = {
    id: opts?.id || `sms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sender: finalSender,
    address: finalAddr,
    body: cleanBody,
    ts,
    direction: opts?.direction ?? 'in',
    sent: opts?.direction === 'out' ? true : undefined,
    isContact,
  }
  const nextMsgs = capPerThread([...messages, item])
  setMessages(nextMsgs)
  saveSms(nextMsgs)
  return item
}

export function addOutgoingSms(recipient: string, body: string, displayName?: string): SmsItem {
  const resolved = resolveContact(displayName || recipient, recipient)
  const norm = normPhone(recipient)
  const addr = resolved?.address || (norm ? `+1${norm}` : recipient.trim())
  const disp =
    resolved?.name ||
    (norm && getContactsMap()[norm]) ||
    (displayName && /[a-zA-Z]/.test(displayName) ? displayName.trim() : '') ||
    recipient.trim()

  const item: SmsItem = {
    id: `sms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sender: disp,
    address: addr,
    body: body.trim(),
    ts: Date.now(),
    direction: 'out',
    sent: false,
    isContact: true,
  }
  const nextOut = capPerThread([...getMessages(), item])
  setMessages(nextOut)
  saveSms(nextOut)
  return item
}

export function popPendingOutgoingSms(): SmsItem | null {
  const messages = getMessages()
  const next = messages.find((m) => m.direction === 'out' && m.sent === false)
  if (!next) return null
  next.sent = true
  saveSms(messages)
  return next
}

export interface ContactDirectoryItem {
  name: string
  address: string
}

export function listContactsDirectory(): ContactDirectoryItem[] {
  const cur = getContactsMap()
  const map = Object.keys(cur).length > 0 ? cur : loadContacts()
  const out: ContactDirectoryItem[] = []
  for (const [digits, name] of Object.entries(map)) {
    const norm = normPhone(digits)
    if (!norm || SELF_NUMBERS.has(norm)) continue
    const cleanName = String(name || '').trim()
    if (!cleanName || !/[a-zA-Z]/.test(cleanName)) continue
    if (SELF_NAMES.has(cleanName.toLowerCase())) continue
    out.push({ name: cleanName, address: `+1${norm}` })
  }
  out.sort((a, b) => a.name.localeCompare(b.name))
  return out
}

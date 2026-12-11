import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

export interface SmsItem {
  id: string
  sender: string
  address?: string
  chatGuid?: string
  isGroup?: boolean
  fromName?: string
  body: string
  ts: number
  direction: 'in' | 'out'
  sent?: boolean
  isContact?: boolean
}

const DATA_DIR = join(homedir(), '.cc-g2')
const SMS_FILE = join(DATA_DIR, 'sms.json')
const CONTACTS_FILE = join(DATA_DIR, 'contacts.json')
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

export function isGroupChatAddress(raw?: string): boolean {
  const v = (raw || '').trim()
  return Boolean(v && (v.includes(';+;') || /^chat\d+/i.test(v)))
}

export function normPhone(raw: string): string {
  if (!raw || raw.includes('@') || raw.includes(';') || isGroupChatAddress(raw) || /rbm\.google/i.test(raw)) return ''
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 10) return ''
  return digits.slice(-10)
}

function loadContacts(): Record<string, string> {
  try {
    if (!existsSync(CONTACTS_FILE)) return {}
    const raw = JSON.parse(readFileSync(CONTACTS_FILE, 'utf8'))
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

let contactsMap: Record<string, string> = loadContacts()

function capPerThread(items: SmsItem[]): SmsItem[] {
  const byPeer = new Map<string, SmsItem[]>()
  for (const m of items) {
    const isGrp = Boolean(m.isGroup || isGroupChatAddress(m.chatGuid) || isGroupChatAddress(m.address))
    const key = isGrp
      ? `grp:${(m.chatGuid || m.address || m.sender).trim()}`
      : (normPhone(m.address || m.sender) || m.sender.toLowerCase())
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
    if (!existsSync(SMS_FILE)) return []
    const raw = JSON.parse(readFileSync(SMS_FILE, 'utf8'))
    if (!Array.isArray(raw)) return []
    return capPerThread(
      raw.filter((m) => {
        if (m.isGroup || isGroupChatAddress(m.chatGuid) || isGroupChatAddress(m.address)) {
          const guid = String(m.chatGuid || m.address || '').trim()
          const rawS = String(m.sender || '').trim()
          if (!guid || !rawS) return false
          m.isGroup = true
          m.chatGuid = guid
          m.address = guid
          m.sender = rawS
          return true
        }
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
    mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(SMS_FILE, JSON.stringify(capPerThread(items), null, 2))
  } catch {}
}

let messages: SmsItem[] = loadSms()
messages = messages.map((m) => ({ ...m, body: normalizeSmsBody(m.body) }))
saveSms(messages)

export function saveContactsMap(incoming: Record<string, string>): number {
  const merged: Record<string, string> = { ...contactsMap }
  for (const [k, v] of Object.entries(incoming || {})) {
    const nk = normPhone(k)
    if (nk && !SELF_NUMBERS.has(nk) && typeof v === 'string' && v.trim()) {
      merged[nk] = v.trim()
    }
  }
  contactsMap = merged
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(CONTACTS_FILE, JSON.stringify(contactsMap, null, 2))
  } catch {}

  messages = loadSms()
  saveSms(messages)
  return Object.keys(contactsMap).length
}

export function listSms(): SmsItem[] {
  return messages
}

export function addIncomingSms(
  sender: string,
  body: string,
  opts?: {
    id?: string
    address?: string
    chatGuid?: string
    isGroup?: boolean
    fromName?: string
    ts?: number
    direction?: 'in' | 'out'
    isContact?: boolean
  }
): SmsItem | null {
  if (opts?.id && messages.some((m) => m.id === opts.id)) {
    return messages.find((m) => m.id === opts.id) ?? null
  }
  const cleanSender = (sender || '').trim()
  const cleanAddr = (opts?.address || cleanSender).trim()
  const cleanGuid = (opts?.chatGuid || '').trim()
  const isGroup = Boolean(opts?.isGroup || isGroupChatAddress(cleanGuid) || isGroupChatAddress(cleanAddr))
  const fromName = opts?.fromName ? opts.fromName.trim() : undefined
  let finalSender: string
  let finalAddr: string
  let isContact: boolean
  if (isGroup) {
    if (!cleanSender || !(cleanGuid || cleanAddr)) return null
    finalSender = cleanSender
    finalAddr = cleanGuid || cleanAddr
    isContact = opts?.isContact !== false
  } else {
    const resolved = resolveContact(sender, opts?.address)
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
  }

  const cleanBody = normalizeSmsBody(body)
  const ts = opts?.ts ?? Date.now()
  const dup = messages.find((m) => {
    const sameThread = isGroup
      ? Boolean(m.isGroup && (m.chatGuid || m.address) === finalAddr)
      : (!m.isGroup && (m.address === finalAddr || m.sender === finalSender))
    return sameThread && m.body === cleanBody && Math.abs(m.ts - ts) < 90_000
  })
  if (dup) return dup

  const item: SmsItem = {
    id: opts?.id || `sms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sender: finalSender,
    address: finalAddr,
    ...(isGroup ? { isGroup: true, chatGuid: finalAddr } : cleanGuid ? { chatGuid: cleanGuid } : {}),
    ...(fromName ? { fromName } : {}),
    body: cleanBody,
    ts,
    direction: opts?.direction ?? 'in',
    sent: opts?.direction === 'out' ? true : undefined,
    isContact,
  }
  messages = capPerThread([...messages, item])
  saveSms(messages)
  return item
}

export function addOutgoingSms(recipient: string, body: string, displayName?: string): SmsItem {
  const isGroup = isGroupChatAddress(recipient)
  const resolved = isGroup ? null : resolveContact(displayName || recipient, recipient)
  const norm = isGroup ? '' : normPhone(recipient)
  const addr = isGroup
    ? recipient.trim()
    : (resolved?.address || (norm ? `+1${norm}` : recipient.trim()))
  const disp = isGroup
    ? (displayName?.trim() || recipient.trim())
    : (
        resolved?.name ||
        (norm && contactsMap[norm]) ||
        (displayName && /[a-zA-Z]/.test(displayName) ? displayName.trim() : '') ||
        recipient.trim()
      )

  const item: SmsItem = {
    id: `sms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sender: disp,
    address: addr,
    ...(isGroup ? { isGroup: true, chatGuid: addr, fromName: 'You' } : {}),
    body: body.trim(),
    ts: Date.now(),
    direction: 'out',
    sent: false,
    isContact: true,
  }
  messages = capPerThread([...messages, item])
  saveSms(messages)
  return item
}

export function popPendingOutgoingSms(): SmsItem | null {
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
  const map = Object.keys(contactsMap).length > 0 ? contactsMap : loadContacts()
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

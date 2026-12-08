import { readPersistedSync, writePersisted, registerPersistedKey } from './persistStorage'
import { store } from './store'
import { shouldUsePhoneAi, markPcReachable } from './offlineEngine'

export type CalendarRange = 'day' | 'week' | 'month'

export interface CalendarEvent {
  id: string
  title: string
  startTs: number
  endTs: number
  allDay: boolean
  location: string
  description: string
  sourceId: string
  sourceLabel: string
  canDelete: boolean
}

export interface CalendarSourceStatus {
  id: string
  label: string
  kind: string
  enabled: boolean
  status: string
  detail?: string
  isAutoEmail?: boolean
}

export interface CustomCalendarSourceSummary {
  id: string
  label: string
  kind: 'ics' | 'caldav'
  url: string
  enabled: boolean
}

interface PendingCalOp {
  op: 'create' | 'delete'
  event?: CalendarEvent
  id?: string
}

const LS_CAL_CACHE_KEY = 'om3ga_calendar_cache_v1'
const LS_CAL_LOCAL_KEY = 'om3ga_calendar_local_v1'
const LS_CAL_OUTBOX_KEY = 'om3ga_calendar_outbox_v1'

function loadJsonArray<T>(key: string): T[] {
  try {
    const raw = readPersistedSync(key)
    if (!raw) return []
    const p = JSON.parse(raw)
    return Array.isArray(p) ? (p as T[]) : []
  } catch {
    return []
  }
}

let serverEvents: CalendarEvent[] = loadJsonArray<CalendarEvent>(LS_CAL_CACHE_KEY)
let phoneLocalEvents: CalendarEvent[] = loadJsonArray<CalendarEvent>(LS_CAL_LOCAL_KEY)
let sourceStatuses: CalendarSourceStatus[] = []
let customSources: CustomCalendarSourceSummary[] = []
let calBusy = false
let calError: string | null = null
let activeEventId: string | null = null
let activeRange: CalendarRange = 'day'
let pollingStarted = false
let flushingOutbox = false

const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((fn) => fn())
}

registerPersistedKey(LS_CAL_CACHE_KEY, () => {
  serverEvents = loadJsonArray<CalendarEvent>(LS_CAL_CACHE_KEY)
  emit()
})

registerPersistedKey(LS_CAL_LOCAL_KEY, () => {
  phoneLocalEvents = loadJsonArray<CalendarEvent>(LS_CAL_LOCAL_KEY)
  emit()
})

export function subscribeCalendar(fn: () => void): () => void {
  listeners.add(fn)
  if (!pollingStarted) {
    pollingStarted = true
    void refreshCalendarAgenda()
    setInterval(() => {
      void refreshCalendarAgenda()
    }, 60_000)
  }
  return () => {
    listeners.delete(fn)
  }
}

export function isCalendarBusy(): boolean {
  return calBusy
}

export function getCalendarError(): string | null {
  return calError
}

export function getCalendarSourceStatuses(): CalendarSourceStatus[] {
  return sourceStatuses
}

export function getCustomCalendarSources(): CustomCalendarSourceSummary[] {
  return customSources
}

export function getConnectedCalendarNames(): string[] {
  const names: string[] = []
  const seen = new Set<string>()
  for (const src of customSources) {
    const lbl = (src.label || '').trim()
    if (lbl && !seen.has(lbl.toLowerCase())) {
      seen.add(lbl.toLowerCase())
      names.push(lbl)
    }
  }
  for (const st of sourceStatuses) {
    if (st.status !== 'ok') continue
    const lbl = (st.label || '').trim()
    if (!lbl || /^(?:local|om3ga|manual)/i.test(lbl)) continue
    if (!seen.has(lbl.toLowerCase())) {
      seen.add(lbl.toLowerCase())
      names.push(lbl)
    }
  }
  return names
}

export function getActiveCalendarEventId(): string | null {
  return activeEventId
}

export function setActiveCalendarEventId(id: string | null): void {
  activeEventId = id
  emit()
}

export function getCalendarRange(): CalendarRange {
  return activeRange
}

export function setCalendarRange(r: CalendarRange): void {
  activeRange = r
  emit()
}

export function cycleCalendarRange(): CalendarRange {
  activeRange = activeRange === 'day' ? 'week' : activeRange === 'week' ? 'month' : 'day'
  emit()
  return activeRange
}

export function getEventsForRange(range: CalendarRange = activeRange): CalendarEvent[] {
  const now = new Date()
  const cutoffPast = now.getTime() - 15 * 60_000
  let maxEnd: number
  if (range === 'day') {
    maxEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime()
  } else if (range === 'week') {
    maxEnd = now.getTime() + 7 * 86_400_000
  } else {
    maxEnd = now.getTime() + 45 * 86_400_000
  }

  const merged = [...serverEvents, ...phoneLocalEvents]
  const seen = new Set<string>()
  const out: CalendarEvent[] = []
  merged.sort((a, b) => a.startTs - b.startTs)

  for (const ev of merged) {
    if (ev.endTs < now.getTime() && ev.startTs < cutoffPast) continue
    if (ev.startTs > maxEnd) continue
    const key = `${ev.title.trim().toLowerCase()}|${Math.round(ev.startTs / 60_000)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(ev)
  }
  return out
}

export function getUpcomingEvents(days = 60): CalendarEvent[] {
  const now = Date.now()
  const cutoffPast = now - 15 * 60_000 // keep events that started within the last 15m or haven't ended
  const maxEnd = now + days * 86_400_000

  const merged = [...serverEvents, ...phoneLocalEvents]
  const seen = new Set<string>()
  const out: CalendarEvent[] = []

  merged.sort((a, b) => a.startTs - b.startTs)
  for (const ev of merged) {
    if (ev.endTs < now && ev.startTs < cutoffPast) continue
    if (ev.startTs > maxEnd) continue
    const key = `${ev.title.trim().toLowerCase()}|${Math.round(ev.startTs / 60_000)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(ev)
  }
  return out
}

export function getActiveCalendarEvent(): CalendarEvent | null {
  if (!activeEventId) return null
  return getUpcomingEvents(65).find((e) => e.id === activeEventId) ?? null
}

function backendConfig(): { baseUrl: string; headers: Record<string, string> } | null {
  const { backendUrl, token } = store.getState()
  const baseUrl = (backendUrl || '').replace(/\/+$/, '')
  if (!baseUrl) return null
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`
  return { baseUrl, headers }
}

async function fetchTimeout(url: string, init: RequestInit, ms = 8500): Promise<Response> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: ctl.signal })
  } finally {
    clearTimeout(t)
  }
}

async function flushCalOutbox(): Promise<void> {
  if (flushingOutbox || shouldUsePhoneAi()) return
  const cfg = backendConfig()
  if (!cfg) return
  const queue = loadJsonArray<PendingCalOp>(LS_CAL_OUTBOX_KEY)
  if (queue.length === 0) return

  flushingOutbox = true
  try {
    const remaining: PendingCalOp[] = []
    for (let i = 0; i < queue.length; i++) {
      const op = queue[i]!
      try {
        if (op.op === 'create' && op.event) {
          const res = await fetchTimeout(
            `${cfg.baseUrl}/api/calendar/events`,
            {
              method: 'POST',
              headers: cfg.headers,
              body: JSON.stringify(op.event),
            },
            6000
          )
          if (res.ok) {
            // Remove from phoneLocalEvents once persisted on server
            phoneLocalEvents = phoneLocalEvents.filter((x) => x.id !== op.event!.id)
            writePersisted(LS_CAL_LOCAL_KEY, JSON.stringify(phoneLocalEvents))
          } else {
            remaining.push(...queue.slice(i))
            break
          }
        } else if (op.op === 'delete' && op.id) {
          await fetchTimeout(
            `${cfg.baseUrl}/api/calendar/events/${encodeURIComponent(op.id)}`,
            { method: 'DELETE', headers: cfg.headers },
            5000
          )
        }
      } catch {
        remaining.push(...queue.slice(i))
        break
      }
    }
    writePersisted(LS_CAL_OUTBOX_KEY, JSON.stringify(remaining))
  } finally {
    flushingOutbox = false
  }
}

export async function refreshCalendarAgenda(force = false): Promise<void> {
  if (shouldUsePhoneAi()) return
  const cfg = backendConfig()
  if (!cfg) return

  if (force) {
    calBusy = true
    calError = null
    emit()
  }

  try {
    await flushCalOutbox()
    const url = `${cfg.baseUrl}/api/calendar/agenda?days=60${force ? '&refresh=1' : ''}`
    const res = await fetchTimeout(url, { method: 'GET', headers: cfg.headers }, 9500)
    if (res.ok) {
      markPcReachable(true)
      const data = await res.json()
      if (Array.isArray(data?.events)) {
        serverEvents = data.events as CalendarEvent[]
        writePersisted(LS_CAL_CACHE_KEY, JSON.stringify(serverEvents))
      }
      if (Array.isArray(data?.sources)) {
        sourceStatuses = data.sources as CalendarSourceStatus[]
      }
      if (Array.isArray(data?.customSources)) {
        customSources = data.customSources as CustomCalendarSourceSummary[]
      }
      calError = null
    }
  } catch (err) {
    if (force) {
      calError = (err as Error).message || 'Calendar sync failed'
    }
  } finally {
    calBusy = false
    emit()
  }
}

export async function createCalendarEvent(input: {
  title: string
  startTs: number
  endTs?: number
  allDay?: boolean
  location?: string
  description?: string
}): Promise<{ ok: boolean; event?: CalendarEvent; error?: string }> {
  const title = input.title.trim()
  if (!title || !Number.isFinite(input.startTs)) {
    return { ok: false, error: 'Enter an event title and date/time.' }
  }
  const endTs = input.endTs && input.endTs > input.startTs ? input.endTs : input.startTs + 3_600_000
  const localEv: CalendarEvent = {
    id: `local-cal-${Date.now().toString(36)}`,
    title,
    startTs: input.startTs,
    endTs,
    allDay: Boolean(input.allDay),
    location: (input.location ?? '').trim(),
    description: (input.description ?? '').trim(),
    sourceId: 'local-phone',
    sourceLabel: 'OM3GA Calendar',
    canDelete: true,
  }

  const cfg = backendConfig()
  if (!shouldUsePhoneAi() && cfg) {
    try {
      calBusy = true
      emit()
      const res = await fetchTimeout(
        `${cfg.baseUrl}/api/calendar/events`,
        {
          method: 'POST',
          headers: cfg.headers,
          body: JSON.stringify(localEv),
        },
        7000
      )
      if (res.ok) {
        const data = await res.json()
        const saved = (data?.event ?? localEv) as CalendarEvent
        serverEvents = [...serverEvents, saved].sort((a, b) => a.startTs - b.startTs)
        writePersisted(LS_CAL_CACHE_KEY, JSON.stringify(serverEvents))
        calBusy = false
        emit()
        return { ok: true, event: saved }
      }
    } catch {}
    calBusy = false
  }

  // Offline / standalone phone save + outbox queue
  phoneLocalEvents = [...phoneLocalEvents, localEv]
  writePersisted(LS_CAL_LOCAL_KEY, JSON.stringify(phoneLocalEvents))
  const outbox = loadJsonArray<PendingCalOp>(LS_CAL_OUTBOX_KEY)
  writePersisted(LS_CAL_OUTBOX_KEY, JSON.stringify([...outbox, { op: 'create', event: localEv }]))
  emit()
  return { ok: true, event: localEv }
}

export async function deleteCalendarEvent(id: string): Promise<void> {
  serverEvents = serverEvents.filter((e) => e.id !== id)
  phoneLocalEvents = phoneLocalEvents.filter((e) => e.id !== id)
  writePersisted(LS_CAL_CACHE_KEY, JSON.stringify(serverEvents))
  writePersisted(LS_CAL_LOCAL_KEY, JSON.stringify(phoneLocalEvents))
  if (activeEventId === id) activeEventId = null
  emit()

  const cfg = backendConfig()
  if (!shouldUsePhoneAi() && cfg && !id.startsWith('local-cal-')) {
    try {
      await fetchTimeout(
        `${cfg.baseUrl}/api/calendar/events/${encodeURIComponent(id)}`,
        { method: 'DELETE', headers: cfg.headers },
        5000
      )
      return
    } catch {}
  }

  const outbox = loadJsonArray<PendingCalOp>(LS_CAL_OUTBOX_KEY)
  writePersisted(LS_CAL_OUTBOX_KEY, JSON.stringify([...outbox, { op: 'delete', id }]))
}

export async function addCalendarFeedSource(payload: {
  label: string
  kind: 'ics' | 'caldav'
  url: string
  username?: string
  password?: string
}): Promise<{ ok: boolean; error?: string }> {
  const cfg = backendConfig()
  if (!cfg) {
    return { ok: false, error: 'Connect your OM3GA server in Settings to sync external .ics / Google feeds.' }
  }
  try {
    calBusy = true
    emit()
    const res = await fetchTimeout(
      `${cfg.baseUrl}/api/calendar/sources`,
      {
        method: 'POST',
        headers: cfg.headers,
        body: JSON.stringify(payload),
      },
      7000
    )
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}))
      calBusy = false
      emit()
      return { ok: false, error: errJson?.error || `HTTP ${res.status}` }
    }
    await refreshCalendarAgenda(true)
    return { ok: true }
  } catch (err) {
    calBusy = false
    emit()
    return { ok: false, error: (err as Error).message || 'Could not save calendar feed' }
  }
}

export async function removeCalendarFeedSource(id: string): Promise<void> {
  const cfg = backendConfig()
  if (!cfg) return
  try {
    await fetchTimeout(
      `${cfg.baseUrl}/api/calendar/sources/${encodeURIComponent(id)}`,
      { method: 'DELETE', headers: cfg.headers },
      5000
    )
    await refreshCalendarAgenda(true)
  } catch {}
}

// -------- Natural-Language Voice Event Parser (Zero API Keys) --------
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
}

export function parseSpokenCalendarEvent(rawSpeech: string): {
  title: string
  startTs: number
  endTs: number
  allDay: boolean
  location: string
} {
  let working = rawSpeech
    .trim()
    .replace(/^(schedule|add event|create event|new event|calendar|remind me to|set appointment)\s+/i, '')
    .trim()

  const now = new Date()
  const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0)
  let hasExplicitDate = false
  let hasExplicitTime = false
  let isAllDay = false
  if (/\ball[- ]day\b/i.test(working)) {
    isAllDay = true
    working = working.replace(/\s*\ball[- ]day\b/gi, ' ')
  }

  // Extract optional location after " at <street/place>" when preceded by a time, or " in / @ "
  let location = ''
  const locMatch = working.match(/\s+(?:located at|location|@)\s+(.+)$/i)
  if (locMatch && locMatch[1]) {
    location = locMatch[1].trim().replace(/[.!?]+$/, '')
    working = working.slice(0, locMatch.index).trim()
  }

  // Relative day keywords
  if (/\btoday\b/i.test(working)) {
    hasExplicitDate = true
    working = working.replace(/\s*\bon\s+today\b|\s*\btoday\b/gi, ' ')
  } else if (/\btomorrow\b/i.test(working)) {
    targetDate.setDate(targetDate.getDate() + 1)
    hasExplicitDate = true
    working = working.replace(/\s*\bon\s+tomorrow\b|\s*\btomorrow\b/gi, ' ')
  } else {
    // Weekday match ("Monday", "next Friday")
    const wdRegex = new RegExp(`\\b(next\\s+)?(${WEEKDAYS.join('|')})\\b`, 'i')
    const wm = working.match(wdRegex)
    if (wm && wm[2]) {
      const targetDow = WEEKDAYS.indexOf(wm[2].toLowerCase())
      let diff = (targetDow - now.getDay() + 7) % 7
      if (diff === 0 || wm[1]) diff = diff === 0 ? 7 : diff + (wm[1] ? 7 : 0)
      targetDate.setDate(now.getDate() + diff)
      hasExplicitDate = true
      working = working.replace(wdRegex, ' ').replace(/\s*\bon\s*$/i, ' ')
    }
  }

  // Explicit Month + Day (e.g. "November 25" or "11/25")
  if (!hasExplicitDate) {
    const mdSlash = working.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)
    if (mdSlash) {
      const mo = Number(mdSlash[1]) - 1
      const da = Number(mdSlash[2])
      const yr = mdSlash[3] ? (mdSlash[3].length === 2 ? 2000 + Number(mdSlash[3]) : Number(mdSlash[3])) : now.getFullYear()
      targetDate.setFullYear(yr, mo, da)
      hasExplicitDate = true
      working = working.replace(mdSlash[0], ' ')
    } else {
      const mNames = Object.keys(MONTHS).join('|')
      const mMatch = working.match(new RegExp(`\\b(${mNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'))
      if (mMatch && mMatch[1] && mMatch[2]) {
        const mo = MONTHS[mMatch[1].toLowerCase()] ?? now.getMonth()
        const da = Number(mMatch[2])
        targetDate.setMonth(mo, da)
        if (targetDate.getTime() < now.getTime() - 86_400_000) {
          targetDate.setFullYear(now.getFullYear() + 1)
        }
        hasExplicitDate = true
        working = working.replace(mMatch[0], ' ')
      }
    }
  }

  // Time match (e.g. "at 2:30 pm", "at 14:00", "3pm", "noon")
  if (/\bnoon\b/i.test(working)) {
    targetDate.setHours(12, 0, 0, 0)
    hasExplicitTime = true
    working = working.replace(/\b(?:at\s+)?noon\b/gi, ' ')
  } else {
    const tm = working.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i)
      || working.match(/\bat\s+(\d{1,2})(?::(\d{2}))\b/i)
    if (tm && tm[1]) {
      let hr = Number(tm[1])
      const mn = Number(tm[2] || '0')
      const mer = (tm[3] || '').toLowerCase().replace(/\./g, '')
      if (mer === 'pm' && hr < 12) hr += 12
      else if (mer === 'am' && hr === 12) hr = 0
      else if (!mer && hr >= 1 && hr <= 7) hr += 12 // e.g. "at 2:30" defaults afternoon
      targetDate.setHours(hr, mn, 0, 0)
      hasExplicitTime = true

      // Check if trailing "at <place>" follows the time!
      const afterIdx = (tm.index ?? 0) + tm[0].length
      const tail = working.slice(afterIdx)
      const tailAt = tail.match(/^\s+at\s+(.+)$/i)
      if (tailAt && tailAt[1] && !location) {
        location = tailAt[1].trim().replace(/[.!?]+$/, '')
        working = working.slice(0, tm.index)
      } else {
        working = working.slice(0, tm.index) + ' ' + tail
      }
    }
  }

  if (!hasExplicitDate && hasExplicitTime && targetDate.getTime() < now.getTime() - 5 * 60_000) {
    // If user said "Call Bob at 9am" and 9am already passed today, schedule for tomorrow
    targetDate.setDate(targetDate.getDate() + 1)
  } else if (!hasExplicitDate && !hasExplicitTime) {
    // Default to next top-of-hour today
    targetDate.setTime(now.getTime() + 3_600_000)
    targetDate.setMinutes(0, 0, 0)
  }

  const cleanTitle = working
    .replace(/\b(on|at|for)\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,-]+|[\s,.!?-]+$/g, '')
    .trim()

  const finalTitle = cleanTitle
    ? cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1)
    : 'Scheduled Event'

  const startTs = targetDate.getTime()
  if (isAllDay) {
    targetDate.setHours(0, 0, 0, 0)
    const sTs = targetDate.getTime()
    return {
      title: finalTitle,
      startTs: sTs,
      endTs: sTs + 86_400_000,
      allDay: true,
      location,
    }
  }
  return {
    title: finalTitle,
    startTs,
    endTs: startTs + 3_600_000,
    allDay: false,
    location,
  }
}

export async function createCalendarEventFromVoice(rawSpeech: string): Promise<CalendarEvent | null> {
  const parsed = parseSpokenCalendarEvent(rawSpeech)
  const res = await createCalendarEvent(parsed)
  return res.event ?? null
}

// -------- Glasses Formatting Helpers --------
export function formatEventTimeShort(ts: number, allDay: boolean): string {
  if (allDay) return 'ALL DAY'
  const d = new Date(ts)
  let h = d.getHours()
  const m = d.getMinutes()
  const ampm = h >= 12 ? 'P' : 'A'
  h = h % 12 || 12
  return m === 0 ? `${h}${ampm}` : `${h}:${String(m).padStart(2, '0')}${ampm}`
}

export function formatEventDayPrefix(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.round((targetStart - todayStart) / 86_400_000)

  if (diffDays <= 0) return 'TODAY'
  if (diffDays === 1) return 'TMRW'
  if (diffDays < 7) {
    return ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][d.getDay()]!
  }
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function formatEventWindowFull(ev: CalendarEvent): string {
  const day = formatEventDayPrefix(ev.startTs)
  if (ev.allDay) return `${day} · ALL DAY`
  return `${day} ${formatEventTimeShort(ev.startTs, false)} - ${formatEventTimeShort(ev.endTs, false)}`
}

export function getCalendarHubMenuLabel(): string {
  return 'CALENDAR'
}

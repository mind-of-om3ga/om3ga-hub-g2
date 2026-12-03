import type { Request, Response as ExpressResponse } from 'express'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { getCurrentTenantId, getTenantDataDir, getTenantFile } from './tenants.ts'

const emailAccountsFile = () => getTenantFile('email-accounts.json')
const calSourcesFile = () => getTenantFile('calendar-sources.json')
const calEventsFile = () => getTenantFile('calendar-events.json')

export interface CalendarSource {
  id: string
  label: string
  kind: 'ics' | 'caldav'
  url: string
  username?: string
  password?: string
  enabled: boolean
}

export interface CalendarEventItem {
  id: string
  uid?: string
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

interface EmailAccountDisk {
  id: string
  label: string
  email: string
  appPassword: string
}

interface CachedFeed {
  fetchedAt: number
  events: CalendarEventItem[]
  status: 'ok' | 'auth_blocked' | 'error'
  detail?: string
}

const feedCachesByTenant = new Map<string, Map<string, CachedFeed>>()
function getFeedCache(): Map<string, CachedFeed> {
  const tid = getCurrentTenantId()
  let m = feedCachesByTenant.get(tid)
  if (!m) { m = new Map(); feedCachesByTenant.set(tid, m) }
  return m
}
const CACHE_TTL_MS = 90_000

function ensureVault(): void {
  getTenantDataDir()
}

function loadEmailAccounts(): EmailAccountDisk[] {
  try {
    if (!existsSync(emailAccountsFile())) return []
    const raw = JSON.parse(readFileSync(emailAccountsFile(), 'utf8'))
    if (!Array.isArray(raw)) return []
    return raw.filter((x) => x && x.id && x.email && x.appPassword)
  } catch {
    return []
  }
}

function loadCustomSources(): CalendarSource[] {
  try {
    if (!existsSync(calSourcesFile())) return []
    const raw = JSON.parse(readFileSync(calSourcesFile(), 'utf8'))
    return Array.isArray(raw) ? (raw as CalendarSource[]) : []
  } catch {
    return []
  }
}

function saveCustomSources(list: CalendarSource[]): void {
  ensureVault()
  writeFileSync(calSourcesFile(), JSON.stringify(list, null, 2), { mode: 0o600 })
}

function loadLocalEvents(): CalendarEventItem[] {
  try {
    if (!existsSync(calEventsFile())) return []
    const raw = JSON.parse(readFileSync(calEventsFile(), 'utf8'))
    return Array.isArray(raw) ? (raw as CalendarEventItem[]) : []
  } catch {
    return []
  }
}

function saveLocalEvents(list: CalendarEventItem[]): void {
  ensureVault()
  writeFileSync(calEventsFile(), JSON.stringify(list, null, 2), { mode: 0o600 })
}

function unfoldIcsLines(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim()
}

function parseIcsDate(rawVal: string, params: string): { ts: number; allDay: boolean } | null {
  const v = rawVal.trim()
  if (!v) return null

  // All-day YYYYMMDD
  if (/^\d{8}$/.test(v) || /VALUE=DATE/i.test(params)) {
    const y = Number(v.slice(0, 4))
    const m = Number(v.slice(4, 6)) - 1
    const d = Number(v.slice(6, 8))
    const dt = new Date(y, m, d, 0, 0, 0, 0)
    return { ts: dt.getTime(), allDay: true }
  }

  // DateTime YYYYMMDDTHHMMSS(Z)
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/)
  if (m) {
    const yr = Number(m[1])
    const mo = Number(m[2]) - 1
    const da = Number(m[3])
    const hr = Number(m[4])
    const mi = Number(m[5])
    const se = Number(m[6] || '0')
    if (m[7] === 'Z') {
      return { ts: Date.UTC(yr, mo, da, hr, mi, se), allDay: false }
    }
    // Check TZID param if present
    const tzMatch = params.match(/TZID=([^;:]+)/i)
    if (tzMatch && tzMatch[1]) {
      const tz = tzMatch[1].trim()
      try {
        const approxUtc = Date.UTC(yr, mo, da, hr, mi, se)
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: tz,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).formatToParts(new Date(approxUtc))
        const map: Record<string, number> = {}
        for (const p of parts) {
          if (p.type !== 'literal') map[p.type] = Number(p.value)
        }
        const h24 = map.hour === 24 ? 0 : (map.hour ?? hr)
        const tzAsUtc = Date.UTC(
          map.year ?? yr,
          (map.month ?? mo + 1) - 1,
          map.day ?? da,
          h24,
          map.minute ?? mi,
          map.second ?? se
        )
        const offsetMs = tzAsUtc - approxUtc
        return { ts: approxUtc - offsetMs, allDay: false }
      } catch {}
    }
    return { ts: new Date(yr, mo, da, hr, mi, se).getTime(), allDay: false }
  }

  const parsed = Date.parse(v)
  return Number.isFinite(parsed) ? { ts: parsed, allDay: false } : null
}

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

function expandSimpleRrule(
  baseStart: number,
  durationMs: number,
  allDay: boolean,
  rruleRaw: string,
  exdates: Set<string>,
  winStart: number,
  winEnd: number
): Array<{ startTs: number; endTs: number }> {
  const parts: Record<string, string> = {}
  for (const seg of rruleRaw.split(';')) {
    const [k, v] = seg.split('=')
    if (k && v) parts[k.toUpperCase()] = v.toUpperCase()
  }
  const freq = parts.FREQ
  if (!freq) return []

  const interval = Math.max(1, Number(parts.INTERVAL || '1'))
  const countMax = parts.COUNT ? Number(parts.COUNT) : 400
  let untilTs = Infinity
  if (parts.UNTIL) {
    const u = parseIcsDate(parts.UNTIL, '')
    if (u) untilTs = u.ts + (u.allDay ? 86_400_000 : 0)
  }

  const byDay = parts.BYDAY ? parts.BYDAY.split(',').map((d) => d.slice(-2)) : null
  const out: Array<{ startTs: number; endTs: number }> = []
  const baseDate = new Date(baseStart)

  let emitted = 0
  for (let step = 0; step < 800 && emitted < countMax; step++) {
    if (freq === 'WEEKLY' && byDay && byDay.length > 0) {
      const weekStart = new Date(baseDate.getTime())
      weekStart.setDate(baseDate.getDate() - baseDate.getDay() + step * 7 * interval)
      for (const dc of byDay) {
        const dow = DAY_CODES.indexOf(dc)
        if (dow < 0) continue
        const cand = new Date(weekStart.getTime())
        cand.setDate(weekStart.getDate() + dow)
        cand.setHours(baseDate.getHours(), baseDate.getMinutes(), baseDate.getSeconds(), 0)
        const st = cand.getTime()
        if (st < baseStart) continue
        if (st > untilTs || st > winEnd) continue
        emitted++
        if (emitted > countMax) break
        const dayKey = `${cand.getFullYear()}${String(cand.getMonth() + 1).padStart(2, '0')}${String(cand.getDate()).padStart(2, '0')}`
        if (exdates.has(dayKey)) continue
        if (st + durationMs >= winStart && st <= winEnd) {
          out.push({ startTs: st, endTs: st + durationMs })
        }
      }
      if (weekStart.getTime() > winEnd || weekStart.getTime() > untilTs) break
      continue
    }

    const cand = new Date(baseDate.getTime())
    if (freq === 'DAILY') cand.setDate(baseDate.getDate() + step * interval)
    else if (freq === 'WEEKLY') cand.setDate(baseDate.getDate() + step * 7 * interval)
    else if (freq === 'MONTHLY') cand.setMonth(baseDate.getMonth() + step * interval)
    else if (freq === 'YEARLY') cand.setFullYear(baseDate.getFullYear() + step * interval)
    else break

    const st = cand.getTime()
    if (st > untilTs || st > winEnd) break
    emitted++
    const dayKey = `${cand.getFullYear()}${String(cand.getMonth() + 1).padStart(2, '0')}${String(cand.getDate()).padStart(2, '0')}`
    if (exdates.has(dayKey)) continue
    if (st + durationMs >= winStart && st <= winEnd) {
      out.push({ startTs: st, endTs: st + durationMs })
    }
  }
  void allDay
  return out
}

export function parseIcsCalendar(
  icsRaw: string,
  sourceId: string,
  sourceLabel: string,
  winStart: number,
  winEnd: number
): CalendarEventItem[] {
  const lines = unfoldIcsLines(icsRaw)
  const out: CalendarEventItem[] = []

  let inEvent = false
  let uid = ''
  let summary = ''
  let location = ''
  let description = ''
  let status = ''
  let rrule = ''
  let dtStart: { ts: number; allDay: boolean } | null = null
  let dtEnd: { ts: number; allDay: boolean } | null = null
  let exdates = new Set<string>()

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (line === 'BEGIN:VEVENT') {
      inEvent = true
      uid = ''
      summary = ''
      location = ''
      description = ''
      status = ''
      rrule = ''
      dtStart = null
      dtEnd = null
      exdates = new Set<string>()
      continue
    }
    if (line === 'END:VEVENT') {
      if (inEvent && dtStart && status.toUpperCase() !== 'CANCELLED') {
        const defaultDur = dtStart.allDay ? 86_400_000 : 3_600_000
        const endTs = dtEnd && dtEnd.ts > dtStart.ts ? dtEnd.ts : dtStart.ts + defaultDur
        const dur = Math.max(900_000, endTs - dtStart.ts)
        const cleanTitle = summary || '(Busy / Untitled)'

        if (rrule) {
          const instances = expandSimpleRrule(
            dtStart.ts,
            dur,
            dtStart.allDay,
            rrule,
            exdates,
            winStart,
            winEnd
          )
          for (const inst of instances) {
            out.push({
              id: `${sourceId}:${uid || cleanTitle}:${inst.startTs}`,
              uid: uid || undefined,
              title: cleanTitle,
              startTs: inst.startTs,
              endTs: inst.endTs,
              allDay: dtStart.allDay,
              location,
              description,
              sourceId,
              sourceLabel,
              canDelete: false,
            })
          }
        } else if (endTs >= winStart && dtStart.ts <= winEnd) {
          out.push({
            id: `${sourceId}:${uid || cleanTitle}:${dtStart.ts}`,
            uid: uid || undefined,
            title: cleanTitle,
            startTs: dtStart.ts,
            endTs,
            allDay: dtStart.allDay,
            location,
            description,
            sourceId,
            sourceLabel,
            canDelete: false,
          })
        }
      }
      inEvent = false
      continue
    }
    if (!inEvent) continue

    const colonIdx = line.indexOf(':')
    if (colonIdx <= 0) continue
    const left = line.slice(0, colonIdx)
    const val = line.slice(colonIdx + 1)
    const semiIdx = left.indexOf(';')
    const key = (semiIdx >= 0 ? left.slice(0, semiIdx) : left).toUpperCase()
    const params = semiIdx >= 0 ? left.slice(semiIdx + 1) : ''

    if (key === 'UID') uid = unescapeIcsText(val)
    else if (key === 'SUMMARY') summary = unescapeIcsText(val)
    else if (key === 'LOCATION') location = unescapeIcsText(val).replace(/\n+/g, ', ')
    else if (key === 'DESCRIPTION') description = unescapeIcsText(val)
    else if (key === 'STATUS') status = val.trim()
    else if (key === 'RRULE') rrule = val.trim()
    else if (key === 'DTSTART') dtStart = parseIcsDate(val, params)
    else if (key === 'DTEND') dtEnd = parseIcsDate(val, params)
    else if (key === 'EXDATE') {
      for (const chunk of val.split(',')) {
        const d8 = chunk.trim().slice(0, 8)
        if (/^\d{8}$/.test(d8)) exdates.add(d8)
      }
    }
  }

  return out
}

function toCalDavUtcStamp(ts: number): string {
  return new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function unescapeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

async function fetchWithTimeout(url: string, init: RequestInit, ms = 7000): Promise<globalThis.Response> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: ctl.signal })
  } finally {
    clearTimeout(t)
  }
}

async function fetchIcsFeed(
  source: CalendarSource,
  winStart: number,
  winEnd: number,
  force = false
): Promise<CachedFeed> {
  const key = `ics:${source.id}`
  const prev = getFeedCache().get(key)
  if (!force && prev && Date.now() - prev.fetchedAt < CACHE_TTL_MS) return prev

  try {
    const cleanUrl = source.url.trim().replace(/^webcal:\/\//i, 'https://')
    const headers: Record<string, string> = { Accept: 'text/calendar, text/plain, */*' }
    if (source.username && source.password) {
      const b64 = Buffer.from(`${source.username}:${source.password.replace(/\s+/g, '')}`).toString('base64')
      headers['Authorization'] = `Basic ${b64}`
    }
    const res = await fetchWithTimeout(cleanUrl, { method: 'GET', headers }, 8000)
    if (!res.ok) {
      const entry: CachedFeed = {
        fetchedAt: Date.now(),
        events: prev?.events ?? [],
        status: res.status === 401 || res.status === 403 ? 'auth_blocked' : 'error',
        detail: `HTTP ${res.status}`,
      }
      getFeedCache().set(key, entry)
      return entry
    }
    const text = await res.text()
    const events = parseIcsCalendar(text, source.id, source.label, winStart, winEnd)
    const entry: CachedFeed = { fetchedAt: Date.now(), events, status: 'ok' }
    getFeedCache().set(key, entry)
    return entry
  } catch (err) {
    const entry: CachedFeed = {
      fetchedAt: Date.now(),
      events: prev?.events ?? [],
      status: 'error',
      detail: (err as Error).message,
    }
    getFeedCache().set(key, entry)
    return entry
  }
}

async function fetchCalDavEvents(
  sourceId: string,
  sourceLabel: string,
  urlsToTry: string[],
  username: string,
  password: string,
  winStart: number,
  winEnd: number,
  force = false
): Promise<CachedFeed> {
  const key = `caldav:${sourceId}`
  const prev = getFeedCache().get(key)
  if (!force && prev && Date.now() - prev.fetchedAt < CACHE_TTL_MS) return prev

  const b64 = Buffer.from(`${username}:${password.replace(/\s+/g, '')}`).toString('base64')
  const reportXml = `<?xml version="1.0" encoding="utf-8" ?>
<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop>
    <D:getetag/>
    <C:calendar-data/>
  </D:prop>
  <C:filter>
    <C:comp-filter name="VCALENDAR">
      <C:comp-filter name="VEVENT">
        <C:time-range start="${toCalDavUtcStamp(winStart)}" end="${toCalDavUtcStamp(winEnd)}"/>
      </C:comp-filter>
    </C:comp-filter>
  </C:filter>
</C:calendar-query>`

  let lastStatus = 0
  let lastErr = ''

  for (const url of urlsToTry) {
    try {
      const res = await fetchWithTimeout(
        url,
        {
          method: 'REPORT',
          headers: {
            Authorization: `Basic ${b64}`,
            Depth: '1',
            'Content-Type': 'application/xml; charset=utf-8',
          },
          body: reportXml,
        },
        7500
      )
      lastStatus = res.status
      if (res.status === 207 || res.status === 200) {
        const xml = await res.text()
        const blocks = [...xml.matchAll(/<(?:[A-Za-z0-9_-]+:)?calendar-data[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?calendar-data>/gi)]
        const events: CalendarEventItem[] = []
        if (blocks.length > 0) {
          for (const b of blocks) {
            const icsChunk = unescapeXml(b[1] ?? '')
            events.push(...parseIcsCalendar(icsChunk, sourceId, sourceLabel, winStart, winEnd))
          }
        } else if (xml.includes('BEGIN:VCALENDAR')) {
          events.push(...parseIcsCalendar(xml, sourceId, sourceLabel, winStart, winEnd))
        }
        const entry: CachedFeed = { fetchedAt: Date.now(), events, status: 'ok' }
        getFeedCache().set(key, entry)
        return entry
      }
    } catch (err) {
      lastErr = (err as Error).message
    }
  }

  // Fallback GET .ics attempt on legacy Google private URL if REPORT wasn't accepted
  const entry: CachedFeed = {
    fetchedAt: Date.now(),
    events: prev?.events ?? [],
    status: lastStatus === 401 || lastStatus === 403 ? 'auth_blocked' : 'error',
    detail:
      lastStatus === 401 || lastStatus === 403
        ? 'Google requires Secret .ics URL (paste in Calendar tab)'
        : lastErr || `HTTP ${lastStatus}`,
  }
  getFeedCache().set(key, entry)
  return entry
}

async function tryPutCalDavEvent(ev: CalendarEventItem): Promise<string | null> {
  // Attempt to push voice/new event to first active CalDAV source if accepted
  const customCalDav = loadCustomSources().filter((s) => s.enabled && s.kind === 'caldav' && s.username && s.password)
  const emailAccts = loadEmailAccounts()

  const targets: Array<{ label: string; urls: string[]; user: string; pass: string }> = [
    ...customCalDav.map((c) => ({
      label: c.label,
      urls: [c.url.replace(/\/+$/, '')],
      user: c.username!,
      pass: c.password!,
    })),
    ...emailAccts.map((a) => ({
      label: a.label || a.email,
      urls: [
        `https://apidata.googleusercontent.com/caldav/v2/${encodeURIComponent(a.email)}/events`,
        `https://www.google.com/calendar/dav/${encodeURIComponent(a.email)}/events`,
      ],
      user: a.email,
      pass: a.appPassword,
    })),
  ]

  if (targets.length === 0) return null

  const uid = ev.uid || `${ev.id}@om3ga.ai`
  const dtStamp = toCalDavUtcStamp(Date.now())
  const dtStartLine = ev.allDay
    ? `DTSTART;VALUE=DATE:${new Date(ev.startTs).toISOString().slice(0, 10).replace(/-/g, '')}`
    : `DTSTART:${toCalDavUtcStamp(ev.startTs)}`
  const dtEndLine = ev.allDay
    ? `DTEND;VALUE=DATE:${new Date(ev.endTs).toISOString().slice(0, 10).replace(/-/g, '')}`
    : `DTEND:${toCalDavUtcStamp(ev.endTs)}`

  const icsBody = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Om3ga Hub//G2 Calendar//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    dtStartLine,
    dtEndLine,
    `SUMMARY:${ev.title.replace(/\n/g, ' ')}`,
    ev.location ? `LOCATION:${ev.location.replace(/\n/g, ', ')}` : '',
    ev.description ? `DESCRIPTION:${ev.description.replace(/\n/g, '\\n')}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n')

  for (const tgt of targets) {
    const b64 = Buffer.from(`${tgt.user}:${tgt.pass.replace(/\s+/g, '')}`).toString('base64')
    for (const base of tgt.urls) {
      try {
        const putUrl = `${base}/${encodeURIComponent(uid)}.ics`
        const res = await fetchWithTimeout(
          putUrl,
          {
            method: 'PUT',
            headers: {
              Authorization: `Basic ${b64}`,
              'Content-Type': 'text/calendar; charset=utf-8',
            },
            body: icsBody,
          },
          5500
        )
        if (res.status === 201 || res.status === 204 || res.status === 200) {
          getFeedCache().clear()
          return tgt.label
        }
      } catch {}
    }
  }
  return null
}

export async function calendarAgendaHandler(req: Request, res: ExpressResponse): Promise<void> {
  const force = req.query.refresh === '1'
  const days = Math.min(90, Math.max(1, Number(req.query.days ?? 60)))
  const now = Date.now()
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const winStart = startOfToday.getTime()
  const winEnd = now + days * 86_400_000

  const customSources = loadCustomSources()
  const emailAccts = loadEmailAccounts()

  const sourceStatuses: Array<{
    id: string
    label: string
    kind: string
    enabled: boolean
    status: string
    detail?: string
    isAutoEmail?: boolean
  }> = []

  const allEvents: CalendarEventItem[] = []

  // 1) Local / Voice Om3ga Vault events (always reliable)
  const localEvents = loadLocalEvents().filter((e) => e.endTs >= winStart && e.startTs <= winEnd)
  allEvents.push(...localEvents)

  // 2) Custom .ics & CalDAV feeds configured by user
  await Promise.all(
    customSources.map(async (src) => {
      if (!src.enabled) {
        sourceStatuses.push({ id: src.id, label: src.label, kind: src.kind, enabled: false, status: 'paused' })
        return
      }
      if (src.kind === 'ics') {
        const r = await fetchIcsFeed(src, winStart, winEnd, force)
        allEvents.push(...r.events)
        sourceStatuses.push({
          id: src.id,
          label: src.label,
          kind: 'ics',
          enabled: true,
          status: r.status,
          detail: r.detail,
        })
      } else {
        const r = await fetchCalDavEvents(
          src.id,
          src.label,
          [src.url],
          src.username ?? '',
          src.password ?? '',
          winStart,
          winEnd,
          force
        )
        allEvents.push(...r.events)
        sourceStatuses.push({
          id: src.id,
          label: src.label,
          kind: 'caldav',
          enabled: true,
          status: r.status,
          detail: r.detail,
        })
      }
    })
  )

  // 3) Auto-check existing email-accounts.json Google/Workspace accounts via CalDAV
  // (Skip if user already added a custom .ics feed with the same label/email)
  const hasWorkingCustom = sourceStatuses.some((s) => s.status === 'ok')
  await Promise.all(
    emailAccts.map(async (acct) => {
      const urls = [
        `https://apidata.googleusercontent.com/caldav/v2/${encodeURIComponent(acct.email)}/events/`,
        `https://www.google.com/calendar/dav/${encodeURIComponent(acct.email)}/events/`,
      ]
      const r = await fetchCalDavEvents(
        `email-${acct.id}`,
        acct.label || acct.email,
        urls,
        acct.email,
        acct.appPassword,
        winStart,
        winEnd,
        force
      )
      if (r.status === 'ok') {
        allEvents.push(...r.events)
      }
      // Only surface auth_blocked hint if no custom .ics feed is connected yet
      if (r.status === 'ok' || !hasWorkingCustom) {
        sourceStatuses.push({
          id: `email-${acct.id}`,
          label: `${acct.label || acct.email} (Auto)`,
          kind: 'caldav',
          enabled: true,
          status: r.status,
          detail: r.detail,
          isAutoEmail: true,
        })
      }
    })
  )

  // Deduplicate by title + startTs and sort chronologically
  const deduped: CalendarEventItem[] = []
  const seen = new Set<string>()
  allEvents.sort((a, b) => a.startTs - b.startTs)
  for (const ev of allEvents) {
    const key = `${ev.title.trim().toLowerCase()}|${Math.round(ev.startTs / 60_000)}`
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(ev)
  }

  res.json({
    ok: true,
    events: deduped,
    sources: sourceStatuses,
    customSources: customSources.map((s) => ({
      id: s.id,
      label: s.label,
      kind: s.kind,
      url: s.kind === 'ics' ? s.url.slice(0, 42) + (s.url.length > 42 ? '…' : '') : s.url,
      enabled: s.enabled,
    })),
  })
}

export async function calendarAddEventHandler(req: Request, res: ExpressResponse): Promise<void> {
  const title = String(req.body?.title ?? '').trim()
  const startTs = Number(req.body?.startTs)
  const endTs = Number(req.body?.endTs || startTs + 3_600_000)
  const allDay = Boolean(req.body?.allDay)
  const location = String(req.body?.location ?? '').trim()
  const description = String(req.body?.description ?? '').trim()

  if (!title || !Number.isFinite(startTs)) {
    res.status(400).json({ error: 'title and valid startTs required' })
    return
  }

  const newEv: CalendarEventItem = {
    id: `ev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    uid: `om3ga-${Date.now()}@om3ga.ai`,
    title,
    startTs,
    endTs: endTs > startTs ? endTs : startTs + 3_600_000,
    allDay,
    location,
    description,
    sourceId: 'local-vault',
    sourceLabel: 'Om3ga Calendar',
    canDelete: true,
  }

  const pushedRemote = await tryPutCalDavEvent(newEv)
  if (pushedRemote) {
    newEv.sourceLabel = `${pushedRemote} (Synced)`
  }

  const existing = loadLocalEvents()
  saveLocalEvents([...existing, newEv])
  res.json({ ok: true, event: newEv, syncedRemote: pushedRemote })
}

export function calendarDeleteEventHandler(req: Request, res: ExpressResponse): void {
  const id = String(req.params.id ?? '').trim()
  const existing = loadLocalEvents()
  const next = existing.filter((e) => e.id !== id)
  saveLocalEvents(next)
  res.json({ ok: true, deleted: existing.length !== next.length })
}

export async function calendarSaveSourceHandler(req: Request, res: ExpressResponse): Promise<void> {
  const label = String(req.body?.label ?? '').trim() || 'Google Calendar'
  const rawUrl = String(req.body?.url ?? '').trim()
  const kind: 'ics' | 'caldav' = req.body?.kind === 'caldav' ? 'caldav' : 'ics'
  const username = req.body?.username ? String(req.body.username).trim() : undefined
  const password = req.body?.password ? String(req.body.password).trim() : undefined

  if (!rawUrl) {
    res.status(400).json({ error: 'Calendar URL (.ics or CalDAV) is required.' })
    return
  }

  const entry: CalendarSource = {
    id: `cal-${Date.now().toString(36)}`,
    label,
    kind,
    url: rawUrl.replace(/^webcal:\/\//i, 'https://'),
    username,
    password,
    enabled: true,
  }

  const list = loadCustomSources()
  saveCustomSources([...list, entry])
  getFeedCache().clear()
  res.json({ ok: true, source: { id: entry.id, label: entry.label, kind: entry.kind, enabled: true } })
}

export function calendarDeleteSourceHandler(req: Request, res: ExpressResponse): void {
  const id = String(req.params.id ?? '').trim()
  const list = loadCustomSources().filter((s) => s.id !== id)
  saveCustomSources(list)
  getFeedCache().clear()
  res.json({ ok: true })
}

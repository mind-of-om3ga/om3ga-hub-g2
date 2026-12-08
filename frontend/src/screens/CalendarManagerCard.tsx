import { useEffect, useState } from 'react'
import { Badge, Button } from 'even-toolkit/web'
import {
  subscribeCalendar,
  getEventsForRange,
  getCalendarRange,
  setCalendarRange,
  type CalendarRange,
  isCalendarBusy,
  getCalendarError,
  getCalendarSourceStatuses,
  getCustomCalendarSources,
  getConnectedCalendarNames,
  refreshCalendarAgenda,
  createCalendarEvent,
  deleteCalendarEvent,
  addCalendarFeedSource,
  removeCalendarFeedSource,
  formatEventWindowFull,
} from '../calendarClient'
import { searchNavSuggestions, startDriveNavigation, type NavSuggestion } from '../driveNavClient'

function defaultDateTimeLocal(): { dateStr: string; timeStr: string } {
  const d = new Date(Date.now() + 3_600_000)
  d.setMinutes(0, 0, 0)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  return { dateStr: `${yyyy}-${mm}-${dd}`, timeStr: `${hh}:00` }
}

export function CalendarManagerCard() {
  const [, setTick] = useState(0)

  // Top-pinned Add Event Modal
  const [showAddEvent, setShowAddEvent] = useState(false)
  const [evTitle, setEvTitle] = useState('')
  const [evDate, setEvDate] = useState(() => defaultDateTimeLocal().dateStr)
  const [evTime, setEvTime] = useState(() => defaultDateTimeLocal().timeStr)
  const [evDurationMin, setEvDurationMin] = useState('60')
  const [evAllDay, setEvAllDay] = useState(false)
  const [evLocation, setEvLocation] = useState('')
  const [locSuggestions, setLocSuggestions] = useState<NavSuggestion[]>([])
  const [evNotes, setEvNotes] = useState('')
  const [modalErr, setModalErr] = useState<string | null>(null)

  // Top-pinned Connect Feed (.ics / CalDAV) Modal
  const [showAddSource, setShowAddSource] = useState(false)
  const [srcLabel, setSrcLabel] = useState('Google Calendar')
  const [srcKind, setSrcKind] = useState<'ics' | 'caldav'>('ics')
  const [srcUrl, setSrcUrl] = useState('')
  const [srcUser, setSrcUser] = useState('')
  const [srcPass, setSrcPass] = useState('')
  const [srcErr, setSrcErr] = useState<string | null>(null)

  const [banner, setBanner] = useState<string | null>(null)

  useEffect(() => {
    return subscribeCalendar(() => setTick((n) => n + 1))
  }, [])

  // Live location autocomplete inside Add Event Modal (powers 1-tap Navigation!)
  useEffect(() => {
    if (!showAddEvent) return
    const q = evLocation.trim()
    if (q.length < 3) {
      setLocSuggestions([])
      return
    }
    let cancelled = false
    const t = setTimeout(() => {
      void searchNavSuggestions(q).then((res) => {
        if (!cancelled) setLocSuggestions(res)
      })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [evLocation, showAddEvent])

  const range = getCalendarRange()
  const events = getEventsForRange(range)
  const busy = isCalendarBusy()
  const err = getCalendarError()
  const statuses = getCalendarSourceStatuses()
  const customFeeds = getCustomCalendarSources()

  function openNewEventModal() {
    const def = defaultDateTimeLocal()
    setEvTitle('')
    setEvDate(def.dateStr)
    setEvTime(def.timeStr)
    setEvDurationMin('60')
    setEvAllDay(false)
    setEvLocation('')
    setLocSuggestions([])
    setEvNotes('')
    setModalErr(null)
    setShowAddEvent(true)
  }

  async function handleSaveEvent() {
    if (!evTitle.trim()) {
      setModalErr('Enter an event title.')
      return
    }
    const [y, m, d] = evDate.split('-').map(Number)
    if (!y || !m || !d) {
      setModalErr('Pick a valid date.')
      return
    }
    let startTs = new Date(y, m - 1, d, 0, 0, 0, 0).getTime()
    let endTs = startTs + 86_400_000
    if (!evAllDay) {
      const [hh, mm] = evTime.split(':').map(Number)
      startTs = new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0).getTime()
      endTs = startTs + Math.max(15, Number(evDurationMin) || 60) * 60_000
    }

    const res = await createCalendarEvent({
      title: evTitle,
      startTs,
      endTs,
      allDay: evAllDay,
      location: evLocation,
      description: evNotes,
    })
    if (!res.ok) {
      setModalErr(res.error ?? 'Could not create event.')
      return
    }
    setShowAddEvent(false)
    setBanner(`Added "${evTitle.trim()}" to your agenda.`)
  }

  async function handleSaveSource() {
    setSrcErr(null)
    const res = await addCalendarFeedSource({
      label: srcLabel,
      kind: srcKind,
      url: srcUrl,
      username: srcKind === 'caldav' ? srcUser : undefined,
      password: srcKind === 'caldav' ? srcPass : undefined,
    })
    if (!res.ok) {
      setSrcErr(res.error ?? 'Failed to add calendar feed')
      return
    }
    setSrcUrl('')
    setSrcPass('')
    setShowAddSource(false)
    setBanner(`Connected "${srcLabel.trim()}" feed.`)
  }

  return (
    <div className="space-y-3">
      {/* TOP-PINNED MODAL 1: ADD CALENDAR EVENT (Stays Above iOS Keyboard) */}
      {showAddEvent && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 px-3 pt-4 pb-6 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddEvent(false)
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-white/25 bg-neutral-900 text-white p-3.5 shadow-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">New Calendar Event</div>
                <div className="text-[11px] text-white/65">
                  Syncs to your G2 HUD &amp; companion vault.
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowAddEvent(false)}>
                Close
              </Button>
            </div>

            <input
              type="text"
              autoFocus
              placeholder="Event Title (e.g. Client Call, Dentist)"
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              className="w-full rounded border border-white/25 bg-black/70 px-3 py-2 text-base text-white placeholder:text-white/40"
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-white/70">Date</label>
                <input
                  type="date"
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="w-full rounded border border-white/25 bg-black/70 px-2.5 py-1.5 text-base text-white"
                />
              </div>
              {!evAllDay ? (
                <div>
                  <label className="text-[11px] text-white/70">Start Time</label>
                  <input
                    type="time"
                    value={evTime}
                    onChange={(e) => setEvTime(e.target.value)}
                    className="w-full rounded border border-white/25 bg-black/70 px-2.5 py-1.5 text-base text-white"
                  />
                </div>
              ) : (
                <div className="flex items-end pb-1.5 text-xs text-white/75">All-Day Event</div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs text-white/80">
                <input
                  type="checkbox"
                  checked={evAllDay}
                  onChange={(e) => setEvAllDay(e.target.checked)}
                />
                All-day
              </label>
              {!evAllDay && (
                <div className="flex items-center gap-1">
                  {['30', '60', '90', '120'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEvDurationMin(m)}
                      className={`rounded px-2 py-0.5 text-[11px] border ${
                        evDurationMin === m
                          ? 'border-white/60 bg-white/20 text-white'
                          : 'border-white/15 bg-black/40 text-white/70'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <input
                type="text"
                placeholder="Location / Address (optional — unlocks 1-Tap Nav on G2!)"
                value={evLocation}
                onChange={(e) => setEvLocation(e.target.value)}
                className="w-full rounded border border-white/25 bg-black/70 px-3 py-2 text-base text-white placeholder:text-white/40"
              />
              {locSuggestions.length > 0 && (
                <div className="max-h-32 overflow-y-auto rounded border border-white/20 bg-black/90 divide-y divide-white/10">
                  {locSuggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setEvLocation(s.fullAddress)
                        setLocSuggestions([])
                      }}
                      className="w-full text-left px-2.5 py-1.5 hover:bg-white/10"
                    >
                      <div className="text-xs font-medium text-white truncate">{s.label}</div>
                      <div className="text-[11px] text-white/60 truncate">{s.sublabel}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <input
              type="text"
              placeholder="Notes (optional)"
              value={evNotes}
              onChange={(e) => setEvNotes(e.target.value)}
              className="w-full rounded border border-white/20 bg-black/60 px-3 py-1.5 text-base text-white placeholder:text-white/40"
            />

            {modalErr && <div className="text-xs text-red-400">{modalErr}</div>}

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={() => setShowAddEvent(false)}>
                Cancel
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void handleSaveEvent()}>
                Save Event
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TOP-PINNED MODAL 2: CONNECT GOOGLE / ICLOUD / OUTLOOK .ICS OR CALDAV */}
      {showAddSource && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 px-3 pt-4 pb-6 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddSource(false)
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-white/25 bg-neutral-900 text-white p-3.5 shadow-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">Connect Google / iCloud Calendar</div>
                <div className="text-[11px] text-white/65">
                  Zero OAuth required — paste your Secret .ics URL or CalDAV endpoint.
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowAddSource(false)}>
                Close
              </Button>
            </div>

            <div className="flex gap-1.5">
              <Button
                variant={srcKind === 'ics' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setSrcKind('ics')}
              >
                Secret .ics Link (Easiest)
              </Button>
              <Button
                variant={srcKind === 'caldav' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setSrcKind('caldav')}
              >
                CalDAV (Read/Write)
              </Button>
            </div>

            {srcKind === 'ics' && (
              <div className="rounded border border-white/15 bg-black/50 p-2 text-[11px] text-white/75 leading-relaxed">
                <strong>Google Calendar (30 sec):</strong> On desktop Google Calendar &rarr; Settings &rarr; click your calendar on the left &rarr; scroll to <em>&ldquo;Secret address in iCal format&rdquo;</em> &rarr; Copy &amp; paste below. (Also works with iCloud &amp; Outlook .ics links!)
              </div>
            )}

            <input
              type="text"
              placeholder="Label (e.g. Personal, Work, Practice)"
              value={srcLabel}
              onChange={(e) => setSrcLabel(e.target.value)}
              className="w-full rounded border border-white/25 bg-black/70 px-3 py-2 text-base text-white"
            />

            <input
              type="url"
              autoFocus
              placeholder={
                srcKind === 'ics'
                  ? 'Paste your Google, iCloud, or Outlook secret .ics URL'
                  : 'Paste your iCloud, Nextcloud, or Fastmail CalDAV URL'
              }
              value={srcUrl}
              onChange={(e) => setSrcUrl(e.target.value)}
              className="w-full rounded border border-white/25 bg-black/70 px-3 py-2 text-base text-white placeholder:text-white/40"
            />

            {srcKind === 'caldav' && (
              <div className="space-y-2">
                <input
                  type="text"
                  placeholder="Username / Email"
                  value={srcUser}
                  onChange={(e) => setSrcUser(e.target.value)}
                  className="w-full rounded border border-white/25 bg-black/70 px-3 py-2 text-base text-white"
                />
                <input
                  type="password"
                  placeholder="App Password"
                  value={srcPass}
                  onChange={(e) => setSrcPass(e.target.value)}
                  className="w-full rounded border border-white/25 bg-black/70 px-3 py-2 text-base text-white"
                />
              </div>
            )}

            {srcErr && <div className="text-xs text-red-400">{srcErr}</div>}

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={() => setShowAddSource(false)}>
                Cancel
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void handleSaveSource()}>
                Connect Calendar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main Agenda Header & Controls */}
      <div className="rounded border border-white/15 bg-black/25 p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-normal-subtitle">Calendar &amp; Daily Agenda</div>
            <div className="text-[11px] text-text-dim leading-snug">
              Live agenda glance on G2, voice event creation &amp; 1-Tap Navigation handoff.
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void refreshCalendarAgenda(true)}
            >
              {busy ? 'Syncing…' : '↻ Sync'}
            </Button>
            <Button variant="secondary" size="sm" onClick={openNewEventModal}>
              + Event
            </Button>
          </div>
        </div>

        {(err || banner) && (
          <div className={`text-[11px] ${err ? 'text-red-400' : 'text-emerald-400'}`}>
            {err || banner}
          </div>
        )}

        {/* Day / Week / Month Filter Bar (Syncs Live with Glasses) */}
        <div className="grid grid-cols-3 gap-1.5">
          {(['day', 'week', 'month'] as CalendarRange[]).map((r) => (
            <Button
              key={r}
              variant={range === r ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setCalendarRange(r)}
            >
              {r === 'day' ? 'Day (Today)' : r === 'week' ? 'Week (7d)' : 'Month (45d)'}
            </Button>
          ))}
        </div>

        {/* Calendar Source Indicator */}
        {(() => {
          const connectedNames = getConnectedCalendarNames()
          return connectedNames.length === 0 ? (
            <div className="rounded border border-amber-600/30 bg-amber-500/10 px-2.5 py-2 text-xs leading-snug">
              <strong>○ No calendar connected.</strong> Tap <strong>+ Connect Feed</strong> below to link Google, iCloud, or Outlook. Events added with <strong>+ Event</strong> are saved locally in OM3GA Hub only.
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-dim">
              <Badge>● Connected</Badge>
              <span className="font-medium">Source: {connectedNames.join(', ')}</span>
            </div>
          )
        })()}

        {/* Upcoming Agenda List */}
        {events.length === 0 ? (
          <div className="rounded border border-white/10 bg-black/20 p-3 text-xs text-text-dim">
            {getConnectedCalendarNames().length === 0
              ? 'No calendar connected — nothing synced yet. Connect a feed below, or tap + Event to save a local OM3GA reminder.'
              : 'No scheduled events in this view.'}
          </div>
        ) : (
          <div className="space-y-1.5">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="rounded border border-white/15 bg-neutral-900 text-white px-2.5 py-2 space-y-1"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono text-emerald-400">
                      {formatEventWindowFull(ev)} &middot; {ev.sourceLabel}
                    </div>
                    <div className="text-xs font-semibold text-white truncate">
                      {ev.title}
                    </div>
                    {ev.location && (
                      <div className="text-[11px] text-white/70 truncate">
                        @ {ev.location}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {ev.location && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void startDriveNavigation(ev.location)}
                      >
                        Nav &rarr;
                      </Button>
                    )}
                    {ev.canDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void deleteCalendarEvent(ev.id)}
                      >
                        X
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Connected Calendar Feeds */}
      <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-normal-subtitle">Connected Calendars</div>
            <div className="text-[11px] text-text-dim">
              Google Workspace, Gmail, iCloud &amp; Outlook (.ics or CalDAV)
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setShowAddSource(true)}>
            + Connect Feed
          </Button>
        </div>

        {customFeeds.length === 0 && statuses.filter((st) => st.status === 'ok').length === 0 && (
          <div className="text-xs text-text-dim">
            No calendar connected yet. Tap <strong>+ Connect Feed</strong> to link a Google, iCloud, or Outlook calendar.
          </div>
        )}

        {customFeeds.length > 0 && (
          <div className="space-y-1.5">
            {customFeeds.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between gap-2 rounded border border-white/10 px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">
                    ● {f.label} ({f.kind.toUpperCase()})
                  </div>
                  <div className="text-[11px] text-text-dim font-mono truncate">{f.url}</div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void removeCalendarFeedSource(f.id)}
                >
                  X
                </Button>
              </div>
            ))}
          </div>
        )}

        {statuses.length > 0 && (
          <div className="space-y-1 pt-1 border-t border-white/10">
            {statuses.map((s) => (
              <div key={s.id} className="flex items-center justify-between text-[11px] text-text-dim">
                <span className="truncate pr-2">{s.label}</span>
                <Badge>
                  {s.status === 'ok'
                    ? '● Synced'
                    : s.status === 'auth_blocked'
                      ? 'Paste .ics URL'
                      : s.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

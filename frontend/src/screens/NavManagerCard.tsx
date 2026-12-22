import { useEffect, useRef, useState } from 'react'
import { Badge, Button } from 'even-toolkit/web'
import {
  subscribeDriveNav,
  getActiveNavRoute,
  isNavBusy,
  getNavError,
  searchNavSuggestions,
  startDriveNavigation,
  startDriveNavigationResolved,
  stopDriveNavigation,
  recalculateActiveRoute,
  toggleNavSimulation,
  skipNavStep,
  getSavedNavPlaces,
  addSavedNavPlace,
  removeSavedNavPlace,
  getRecentNavDests,
  getNavUnit,
  setNavUnit,
  isNavVoiceGuidanceEnabled,
  setNavVoiceGuidanceEnabled,
  unlockNavSpeech,
  speakNavTestPhrase,
  getNavStartOverride,
  setNavStartOverride,
  formatNavDistance,
  formatNavRemainingShort,
  formatNavSpeed,
  formatNavEta,
  type NavSuggestion,
} from '../driveNavClient'
import { getHubPrefs, subscribeHubConfig, updateHubPrefs } from '../hubConfig'
import { NavPhoneMap } from './NavPhoneMap'

function liftInputAboveKeyboard(el: HTMLElement | null) {
  if (!el) return
  setTimeout(() => {
    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    } catch {}
  }, 260)
}

export function NavManagerCard() {
  const [, setTick] = useState(0)
  const [destInput, setDestInput] = useState('')
  const [suggestions, setSuggestions] = useState<NavSuggestion[]>([])
  const [searching, setSearching] = useState(false)

  const [startFrom, setStartFrom] = useState(getNavStartOverride)
  const [showOriginOverride, setShowOriginOverride] = useState(() => Boolean(getNavStartOverride()))

  // Top-anchored modal state for adding/editing Saved Places above iPhone keyboard
  const [showAddPlace, setShowAddPlace] = useState(false)
  const [placeLabel, setPlaceLabel] = useState('Home')
  const [placeQuery, setPlaceQuery] = useState('')
  const [placeSuggestions, setPlaceSuggestions] = useState<NavSuggestion[]>([])
  const [placeSearching, setPlaceSearching] = useState(false)
  const [modalErr, setModalErr] = useState<string | null>(null)

  const [localMsg, setLocalMsg] = useState<string | null>(null)
  const [fullScreenMap, setFullScreenMap] = useState(() => Boolean(getActiveNavRoute()))
  const hadRouteRef = useRef(Boolean(getActiveNavRoute()))

  useEffect(() => {
    const u1 = subscribeDriveNav(() => {
      const hasNow = Boolean(getActiveNavRoute())
      if (hasNow && !hadRouteRef.current) setFullScreenMap(true)
      if (!hasNow) setFullScreenMap(false)
      hadRouteRef.current = hasNow
      setTick((n) => n + 1)
    })
    const u2 = subscribeHubConfig(() => setTick((n) => n + 1))
    return () => { u1(); u2() }
  }, [])

  // Debounced live address & POI autocomplete for main destination bar (300ms)
  useEffect(() => {
    const q = destInput.trim()
    if (q.length < 3) {
      setSuggestions([])
      setSearching(false)
      return
    }
    let cancelled = false
    setSearching(true)
    const timer = setTimeout(() => {
      void searchNavSuggestions(q).then((res) => {
        if (!cancelled) {
          setSuggestions(res)
          setSearching(false)
        }
      })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [destInput])

  // Debounced live address autocomplete inside the Top-Pinned "Save Place" Modal
  useEffect(() => {
    if (!showAddPlace) return
    const q = placeQuery.trim()
    if (q.length < 3) {
      setPlaceSuggestions([])
      setPlaceSearching(false)
      return
    }
    let cancelled = false
    setPlaceSearching(true)
    const timer = setTimeout(() => {
      void searchNavSuggestions(q).then((res) => {
        if (!cancelled) {
          setPlaceSuggestions(res)
          setPlaceSearching(false)
        }
      })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [placeQuery, showAddPlace])

  const route = getActiveNavRoute()
  const busy = isNavBusy()
  const err = getNavError()
  const places = getSavedNavPlaces()
  const recents = getRecentNavDests()
  const unit = getNavUnit()
  const voiceOn = isNavVoiceGuidanceEnabled()
  const prefs = getHubPrefs()

  async function handleStartQuery(targetQuery?: string) {
    if (isNavVoiceGuidanceEnabled()) unlockNavSpeech()
    setLocalMsg(null)
    setNavStartOverride(startFrom)
    const q = (targetQuery ?? destInput).trim()
    const res = await startDriveNavigation(q)
    if (res.ok && !targetQuery) {
      setDestInput('')
      setSuggestions([])
    }
  }

  async function handlePickSuggestion(s: NavSuggestion) {
    if (isNavVoiceGuidanceEnabled()) unlockNavSpeech()
    setLocalMsg(null)
    setNavStartOverride(startFrom)
    const res = await startDriveNavigationResolved({
      label: s.label,
      fullAddress: s.fullAddress,
      lat: s.lat,
      lon: s.lon,
      rawQuery: s.fullAddress,
    })
    if (res.ok) {
      setDestInput('')
      setSuggestions([])
    }
  }

  function handleQuickPinSuggestion(s: NavSuggestion) {
    addSavedNavPlace(s.label, s.fullAddress)
    setLocalMsg(`Pinned "${s.label}" to Saved Places.`)
  }

  function openAddPlaceModal(presetLabel?: string, presetQuery = '') {
    const existingLabels = new Set(places.map((p) => p.label.toLowerCase()))
    const defaultLbl =
      presetLabel ??
      (!existingLabels.has('home')
        ? 'Home'
        : !existingLabels.has('work')
          ? 'Work'
          : '')
    setPlaceLabel(defaultLbl)
    setPlaceQuery(presetQuery)
    setPlaceSuggestions([])
    setModalErr(null)
    setShowAddPlace(true)
  }

  function handleSavePlace(overrideAddress?: string) {
    const finalQuery = (overrideAddress ?? placeQuery).trim()
    const res = addSavedNavPlace(placeLabel, finalQuery)
    if (!res.ok) {
      setModalErr(res.error ?? 'Enter both a label and an address.')
      return
    }
    setLocalMsg(`Saved "${placeLabel.trim()}" (${finalQuery})`)
    setPlaceLabel('')
    setPlaceQuery('')
    setPlaceSuggestions([])
    setModalErr(null)
    setShowAddPlace(false)
  }

  const curStep = route ? route.steps[route.currentStepIndex] : null
  const nextStep = route ? route.steps[route.currentStepIndex + 1] : null

  if (route && fullScreenMap) {
    return <NavPhoneMap route={route} onMinimize={() => setFullScreenMap(false)} />
  }

  return (
    <div className="space-y-3">
      {/* TOP-PINNED MODAL FOR ADDING/EDITING SAVED PLACES (Stays Clear of iPhone Keyboard) */}
      {showAddPlace && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 px-3 pt-4 pb-6 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddPlace(false)
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-white/25 bg-neutral-900 text-white p-3.5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-white">Pin Saved Place</div>
                <div className="text-[11px] text-white/65">
                  Pinned at top of screen so you can verify every character above the keyboard.
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowAddPlace(false)}>
                Close
              </Button>
            </div>

            {/* Quick Label Chips */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] text-white/75 font-medium">Label on Glasses</label>
                <div className="flex gap-1">
                  {['Home', 'Work', 'Shop', 'Cabin'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPlaceLabel(preset)}
                      className={`rounded px-2 py-0.5 text-[11px] border ${
                        placeLabel.toLowerCase() === preset.toLowerCase()
                          ? 'border-white/60 bg-white/20 text-white'
                          : 'border-white/15 bg-black/40 text-white/70'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                placeholder="Name (e.g. Home, Work, Shop)"
                value={placeLabel}
                onChange={(e) => setPlaceLabel(e.target.value)}
                className="w-full rounded border border-white/25 bg-black/70 px-3 py-2 text-base text-white placeholder:text-white/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-white/75 font-medium">
                Street Address or Location
              </label>
              <input
                type="text"
                autoFocus
                placeholder="Type street address, business, or city…"
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSavePlace()
                }}
                className="w-full rounded border border-white/25 bg-black/70 px-3 py-2 text-base text-white placeholder:text-white/40"
              />

              {/* Live Verified Street Matches Inside Modal */}
              {(placeSearching || placeSuggestions.length > 0) && (
                <div className="max-h-40 overflow-y-auto rounded border border-white/20 bg-black/90 divide-y divide-white/10">
                  {placeSearching && placeSuggestions.length === 0 && (
                    <div className="px-2.5 py-2 text-xs text-white/60">
                      Checking matching addresses…
                    </div>
                  )}
                  {placeSuggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setPlaceQuery(s.fullAddress)
                        setPlaceSuggestions([])
                      }}
                      className="w-full text-left px-2.5 py-2 hover:bg-white/10 active:bg-white/15"
                    >
                      <div className="text-xs font-medium text-white truncate">
                        {s.label}
                      </div>
                      <div className="text-[11px] text-white/65 truncate">
                        {s.sublabel}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {modalErr && <div className="text-xs text-red-400">{modalErr}</div>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={() => setShowAddPlace(false)}>
                Cancel
              </Button>
              <Button variant="secondary" size="sm" onClick={() => handleSavePlace()}>
                ★ Save Place
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Primary Phone-First Destination Search & Launcher */}
      <div className="rounded border border-white/15 bg-black/25 p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-normal-subtitle">Navigation</div>
            <div className="text-[11px] text-text-dim leading-snug">
              Enter any address, place, or city — glasses switch to Turn-by-Turn automatically.
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant={unit === 'mi' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setNavUnit('mi')}
            >
              MPH
            </Button>
            <Button
              variant={unit === 'km' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setNavUnit('km')}
            >
              KM/H
            </Button>
          </div>
        </div>

        {/* G2 Glasses HUD Mode (Default OFF = Clean 3-Turn Text Only) */}
        <div className="flex items-center justify-between gap-2 rounded border border-white/15 bg-black/15 px-2.5 py-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold">Glasses Drive Visual (Optional)</div>
            <div className="text-[11px] text-text-dim leading-snug">
              {prefs.navGlassesVisual
                ? 'ON — glasses show only the next turn at the top plus a live road/exit visual.'
                : 'OFF (default) — ultra-clean lenses with max 3 upcoming turns and zero hint clutter.'}
            </div>
            <div className="text-[10px] text-text-dim/85 pt-0.5">
              Glasses controls: double-tap or say &quot;Omega, go home&quot; to exit · &quot;Omega, stop navigation&quot; to end.
            </div>
          </div>
          <Button
            variant={prefs.navGlassesVisual ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => updateHubPrefs({ navGlassesVisual: !prefs.navGlassesVisual })}
          >
            {prefs.navGlassesVisual ? 'ON' : 'OFF'}
          </Button>
        </div>

        {/* Phone Default Driving View Toggle */}
        <div className="flex items-center justify-between gap-2 rounded border border-white/15 bg-black/15 px-2.5 py-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold">Phone Driving Screen</div>
            <div className="text-[11px] text-text-dim leading-snug">
              {prefs.navPhoneViewMode !== 'text'
                ? 'Visual map (default) — opens 100% full-screen with live route path.'
                : 'Turn-by-turn only — full-screen step list without map.'}
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              updateHubPrefs({
                navPhoneViewMode: prefs.navPhoneViewMode === 'text' ? 'visual' : 'text',
              })
            }
          >
            {prefs.navPhoneViewMode === 'text' ? 'Turn-by-Turn' : 'Visual Map'}
          </Button>
        </div>

        {/* Optional Spoken Voice Guidance (Default OFF — Phone / AirPods / Car Bluetooth) */}
        <div className="flex items-center justify-between gap-2 rounded border border-white/15 bg-black/15 px-2.5 py-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold">Voice Guidance (Optional)</div>
            <div className="text-[11px] text-text-dim leading-snug">
              {voiceOn
                ? 'ON — spoken turn cues play through Phone, AirPods, or Car Bluetooth.'
                : 'OFF by default — silent visual turn-by-turn on glasses.'}
            </div>
          </div>
          <Button
            variant={voiceOn ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => {
              const next = !voiceOn
              if (next) unlockNavSpeech()
              setNavVoiceGuidanceEnabled(next)
              if (next) speakNavTestPhrase('Navigation voice on')
            }}
          >
            {voiceOn ? '🔊 ON' : '🔇 OFF'}
          </Button>
        </div>

        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Search any street address, business, city, or Maps link…"
              value={destInput}
              onFocus={(e) => liftInputAboveKeyboard(e.currentTarget)}
              onChange={(e) => setDestInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleStartQuery()
              }}
              className="flex-1 rounded border border-white/20 bg-neutral-900 px-3 py-2 text-base text-white placeholder:text-white/45"
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={busy || !destInput.trim()}
              onClick={() => void handleStartQuery()}
            >
              {busy ? 'Routing…' : 'Go'}
            </Button>
          </div>

          {/* Live Typeahead Autocomplete Results */}
          {(searching || suggestions.length > 0) && (
            <div className="rounded border border-white/20 bg-neutral-900 divide-y divide-white/10">
              {searching && suggestions.length === 0 && (
                <div className="px-2.5 py-1.5 text-[11px] text-white/65">
                  Searching addresses…
                </div>
              )}
              {suggestions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 hover:bg-white/5"
                >
                  <button
                    type="button"
                    onClick={() => void handlePickSuggestion(s)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-xs font-medium text-white truncate">
                      {s.label}
                    </div>
                    <div className="text-[11px] text-white/65 truncate">
                      {s.sublabel}
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleQuickPinSuggestion(s)}
                    >
                      ★ Save
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handlePickSuggestion(s)}
                    >
                      Go &rarr;
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Optional Origin Override for Desktop Simulator Testing */}
          <div className="flex items-center justify-between pt-0.5">
            <button
              type="button"
              onClick={() => setShowOriginOverride((v) => !v)}
              className="text-[11px] text-text-dim underline"
            >
              {startFrom
                ? `Origin override: ${startFrom} (tap to edit)`
                : 'Using live Phone GPS (tap to set desktop sim origin)'}
            </button>
            {startFrom && (
              <button
                type="button"
                onClick={() => {
                  setStartFrom('')
                  setNavStartOverride('')
                }}
                className="text-[11px] text-text-dim underline"
              >
                Use Live GPS
              </button>
            )}
          </div>

          {showOriginOverride && (
            <input
              type="text"
              placeholder="Custom Start Origin (e.g. Edgar, WI — leave blank on iPhone for live GPS)"
              value={startFrom}
              onFocus={(e) => liftInputAboveKeyboard(e.currentTarget)}
              onChange={(e) => {
                setStartFrom(e.target.value)
                setNavStartOverride(e.target.value)
              }}
              className="w-full rounded border border-white/20 bg-neutral-900 px-3 py-2 text-base text-white placeholder:text-white/45"
            />
          )}
        </div>

        {(err || localMsg) && (
          <div className={`text-[11px] ${err ? 'text-red-400' : 'text-emerald-400'}`}>
            {err || localMsg}
          </div>
        )}
      </div>

      {/* Active Turn-by-Turn Live Mirror & Sim Controls */}
      {route && curStep && (
        <div className="rounded border border-white/20 bg-black/35 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Badge>
                {route.simulating
                  ? '▶ SIM 55 MPH'
                  : route.arrived
                    ? '◎ ARRIVED'
                    : '● ON GLASSES'}
              </Badge>
              <span className="text-xs font-medium truncate">
                &rarr; {route.destinationLabel}
              </span>
            </div>
            <span className="text-xs font-mono shrink-0">
              ETA {formatNavEta(route.remainingSec)}
            </span>
          </div>

          <div className="rounded border border-white/15 bg-neutral-900 text-white p-2.5 space-y-1">
            <div className="text-sm font-semibold font-mono tracking-wide">
              {route.arrived
                ? `◎ ARRIVED AT ${route.destinationLabel.toUpperCase()}`
                : `${curStep.glyph} ${curStep.cueShort} ${
                    route.distanceToNextMeters <= 45
                      ? '— TURN NOW!'
                      : `IN ${formatNavDistance(route.distanceToNextMeters)}`
                  }`}
            </div>
            <div className="text-xs text-white/90" style={{ paddingLeft: '18px' }}>
              onto <span className="font-semibold">{curStep.roadName}</span>
            </div>
            {nextStep && !route.arrived && (
              <div className="text-[11px] text-white/65 font-mono" style={{ paddingLeft: '18px' }}>
                Next: {nextStep.glyph} {nextStep.cueShort} &middot; {nextStep.roadName}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-xs font-mono text-text-dim px-0.5">
            <span>{formatNavSpeed(route.speedMps)}</span>
            <span>{formatNavRemainingShort(route.remainingMeters)} left</span>
            <span>
              Turn {route.currentStepIndex + 1}/{route.steps.length}
            </span>
          </div>

          <div className="pt-1 border-t border-white/10 space-y-2">
            <Button
              variant="secondary"
              size="default"
              className="w-full min-h-[44px] font-bold"
              onClick={() => setFullScreenMap(true)}
            >
              ⛶ Open Full-Screen Driving View
            </Button>
            <Button
              variant="secondary"
              size="default"
              className="w-full min-h-[46px] font-bold border border-red-500/40 bg-red-600/15 text-red-700"
              onClick={() => stopDriveNavigation()}
            >
              ■ Stop Navigation
            </Button>
            <div className="grid grid-cols-3 gap-1.5">
              <Button
                variant={route.simulating ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => toggleNavSimulation()}
              >
                {route.simulating ? '⏸ Pause Sim' : '▶ Test Sim'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => skipNavStep(1)}>
                Next &raquo;
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void recalculateActiveRoute()}
              >
                ↻ Re-route
              </Button>
            </div>
          </div>

          <div className="max-h-36 overflow-y-auto space-y-1 pt-1 border-t border-white/10">
            {route.steps.slice(route.currentStepIndex, route.currentStepIndex + 8).map((st, idx) => (
              <div
                key={`${route.currentStepIndex + idx}-${st.roadName}`}
                className={`flex items-center justify-between text-[11px] font-mono px-1.5 py-1 rounded ${
                  idx === 0 ? 'bg-neutral-800 text-white' : 'text-text-dim'
                }`}
              >
                <span className="truncate pr-2">
                  {st.glyph} {st.cueShort} &middot; {st.roadName}
                </span>
                <span className="shrink-0">{formatNavDistance(st.distanceMeters)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent & Saved Quick-Launch Destinations */}
      <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
        {recents.length > 0 && (
          <div className="space-y-1.5 pb-2 border-b border-white/10">
            <div className="text-[11px] text-text-dim">Recent Destinations (1-Tap Launch):</div>
            <div className="flex flex-wrap gap-1.5">
              {recents.map((r) => (
                <Button
                  key={r.label}
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void startDriveNavigationResolved({
                      label: r.label,
                      fullAddress: r.query,
                      lat: r.lat,
                      lon: r.lon,
                      rawQuery: r.query,
                    })
                  }
                >
                  ↺ {r.label}
                </Button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <div>
            <div className="text-normal-subtitle">Saved Places</div>
            <div className="text-[11px] text-text-dim">
              Pinned in the app &amp; on your G2 menu (Home, Work, favorites).
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openAddPlaceModal()}
          >
            + Pin Place
          </Button>
        </div>

        {places.length === 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Button variant="ghost" size="sm" onClick={() => openAddPlaceModal('Home')}>
              + Set Home
            </Button>
            <Button variant="ghost" size="sm" onClick={() => openAddPlaceModal('Work')}>
              + Set Work
            </Button>
          </div>
        ) : (
          <div className="space-y-1.5">
            {places.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded border border-white/10 px-2.5 py-1.5"
              >
                <button
                  type="button"
                  onClick={() => openAddPlaceModal(p.label, p.query)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="text-xs font-medium truncate">★ {p.label}</div>
                  <div className="text-[11px] text-text-dim truncate">{p.query}</div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleStartQuery(p.query)}
                  >
                    Go
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeSavedNavPlace(p.id)}
                  >
                    X
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

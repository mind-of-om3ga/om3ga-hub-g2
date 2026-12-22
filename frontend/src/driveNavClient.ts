import { setTtsEchoGate } from './voiceWakeClient'
import { setDisplayOff } from './displayState'
import { readPersistedSync, writePersisted, registerPersistedKey } from './persistStorage'

export type DistanceUnit = 'mi' | 'km'

export interface SavedNavPlace {
  id: string
  label: string
  query: string
  lat?: number
  lon?: number
}

export interface NavSuggestion {
  id: string
  label: string
  sublabel: string
  fullAddress: string
  lat: number
  lon: number
}

export interface RecentNavDest {
  label: string
  query: string
  lat: number
  lon: number
  ts: number
}

export interface NavStep {
  instruction: string
  maneuverType: string
  modifier: string
  glyph: string
  cueShort: string
  roadName: string
  distanceMeters: number
  durationSec: number
  lat: number
  lon: number
}

export interface ActiveNavRoute {
  destinationLabel: string
  destinationAddress: string
  destLat: number
  destLon: number
  originLat: number
  originLon: number
  steps: NavStep[]
  routeCoords: Array<[number, number]> // [lat, lon]
  currentStepIndex: number
  distanceToNextMeters: number
  remainingMeters: number
  remainingSec: number
  speedMps: number | null
  startedAt: number
  simulating: boolean
  arrived: boolean
  currentLat?: number
  currentLon?: number
  headingDeg?: number
}

interface NavConfig {
  unit: DistanceUnit
  startOverride: string
}

const LS_NAV_PLACES_KEY = 'om3ga_nav_places_v1'
const LS_NAV_RECENT_KEY = 'om3ga_nav_recent_v1'
const LS_NAV_CFG_KEY = 'om3ga_nav_cfg_v1'

function loadPlaces(): SavedNavPlace[] {
  try {
    const raw = readPersistedSync(LS_NAV_PLACES_KEY)
    if (!raw) return []
    const p = JSON.parse(raw)
    return Array.isArray(p) ? (p as SavedNavPlace[]) : []
  } catch {
    return []
  }
}

function loadRecents(): RecentNavDest[] {
  try {
    const raw = readPersistedSync(LS_NAV_RECENT_KEY)
    if (!raw) return []
    const p = JSON.parse(raw)
    return Array.isArray(p) ? (p as RecentNavDest[]) : []
  } catch {
    return []
  }
}

function loadCfg(): NavConfig {
  try {
    const raw = readPersistedSync(LS_NAV_CFG_KEY)
    if (!raw) return { unit: 'mi', startOverride: '' }
    const p = JSON.parse(raw)
    return {
      unit: p?.unit === 'km' ? 'km' : 'mi',
      startOverride: typeof p?.startOverride === 'string' ? p.startOverride : '',
    }
  } catch {
    return { unit: 'mi', startOverride: '' }
  }
}

let savedPlaces: SavedNavPlace[] = loadPlaces()
let recentDests: RecentNavDest[] = loadRecents()
let navCfg: NavConfig = loadCfg()


const LS_NAV_VOICE_KEY = 'om3ga_nav_voice_v1'
let navVoiceGuidanceEnabled = (() => {
  try {
    return readPersistedSync(LS_NAV_VOICE_KEY) === '1'
  } catch {
    return false
  }
})()
let navSpeakToken = 0
let navSpeakTimer: ReturnType<typeof setTimeout> | null = null
let lastSpokenRouteAt = 0
let lastSpokenStepIdx = -1
let lastSpokenStage: 'none' | 'far' | 'approach' | 'now' | 'arrived' = 'none'

export function isNavVoiceGuidanceEnabled(): boolean {
  return navVoiceGuidanceEnabled
}

export function stopNavSpeech(): void {
  navSpeakToken += 1
  if (navSpeakTimer) {
    clearTimeout(navSpeakTimer)
    navSpeakTimer = null
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel() } catch {}
  }
  setTtsEchoGate(false, 200)
}

export function unlockNavSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.getVoices() } catch {}
  }
}

function speakNavPhrase(phrase: string, force = false): void {
  if (!force && !navVoiceGuidanceEnabled) return
  const clean = phrase.trim()
  if (!clean) return
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    stopNavSpeech()
    const myTok = ++navSpeakToken
    const utter = new SpeechSynthesisUtterance(clean)
    utter.lang = 'en-US'
    utter.rate = 1.0
    const voices = window.speechSynthesis.getVoices()
    const match =
      voices.find((v) => v.lang.toLowerCase() === 'en-us') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en'))
    if (match) utter.voice = match

    let finished = false
    const done = () => {
      if (finished) return
      finished = true
      if (myTok === navSpeakToken) {
        if (navSpeakTimer) {
          clearTimeout(navSpeakTimer)
          navSpeakTimer = null
        }
        setTtsEchoGate(false, 450)
      }
    }
    utter.onend = done
    utter.onerror = done
    setTtsEchoGate(true)
    navSpeakTimer = setTimeout(done, 12_000)
    window.speechSynthesis.speak(utter)
  } catch {
    setTtsEchoGate(false, 0)
  }
}

export function speakNavTestPhrase(phrase = 'Navigation voice on'): void {
  speakNavPhrase(phrase, true)
}

export function setNavVoiceGuidanceEnabled(enabled: boolean): void {
  navVoiceGuidanceEnabled = Boolean(enabled)
  try {
    writePersisted(LS_NAV_VOICE_KEY, navVoiceGuidanceEnabled ? '1' : '0')
  } catch {}
  if (!navVoiceGuidanceEnabled) {
    stopNavSpeech()
  }
  emit()
}

function formatSpokenDistance(meters: number): string {
  const m = Math.max(0, meters)
  if (navCfg.unit === 'km') {
    if (m < 300) return `${Math.max(50, Math.round(m / 50) * 50)} meters`
    const km = m / 1000
    return km >= 10 ? `${Math.round(km)} kilometers` : `${km.toFixed(1)} kilometers`
  }
  const feet = m * 3.28084
  if (feet < 1000) return `${Math.max(100, Math.round(feet / 100) * 100)} feet`
  const miles = m / 1609.344
  if (miles < 0.25) return 'a quarter mile'
  if (miles < 0.6 && miles >= 0.4) return 'half a mile'
  return miles >= 10 ? `${Math.round(miles)} miles` : `${miles.toFixed(1)} miles`
}

function formatSpokenCue(step: NavStep): string {
  const raw = (step.cueShort || '').toLowerCase()
  let action = 'Continue'
  if (raw.includes('u-turn')) action = 'Make a U-turn'
  else if (raw.includes('sharp left')) action = 'Make a sharp left'
  else if (raw.includes('sharp right')) action = 'Make a sharp right'
  else if (raw.includes('slight left') || raw.includes('keep left')) action = 'Keep left'
  else if (raw.includes('slight right') || raw.includes('keep right')) action = 'Keep right'
  else if (raw.includes('left')) action = 'Turn left'
  else if (raw.includes('right')) action = 'Turn right'
  else if (raw.includes('roundabout') || raw.includes('rotary')) action = 'Take the roundabout'
  else if (raw.includes('merge')) action = 'Merge'
  else if (raw.includes('exit')) action = 'Take the exit'
  else if (raw.includes('arrive')) action = 'Arrive'
  const road = (step.roadName || '').trim()
  if (!road || /^unnamed/i.test(road) || action === 'Arrive') return action
  return `${action} onto ${road}`
}

function maybeAnnounceRouteProgress(route: ActiveNavRoute, isFreshStart = false): void {
  if (!navVoiceGuidanceEnabled) return
  if (route.startedAt !== lastSpokenRouteAt) {
    lastSpokenRouteAt = route.startedAt
    lastSpokenStepIdx = -1
    lastSpokenStage = 'none'
  }
  if (route.arrived) {
    if (lastSpokenStage !== 'arrived') {
      lastSpokenStage = 'arrived'
      speakNavPhrase(`You have arrived at ${route.destinationLabel}.`)
    }
    return
  }
  const step = route.steps[route.currentStepIndex]
  if (!step) return
  const d = route.distanceToNextMeters
  const cue = formatSpokenCue(step)

  if (isFreshStart) {
    lastSpokenStepIdx = route.currentStepIndex
    lastSpokenStage = d <= 45 ? 'now' : d <= 260 ? 'approach' : 'far'
    const distPart = d <= 45 ? 'Now' : `In ${formatSpokenDistance(d)}`
    speakNavPhrase(`Starting navigation to ${route.destinationLabel}. ${distPart}, ${cue}.`)
    return
  }

  if (route.currentStepIndex !== lastSpokenStepIdx) {
    lastSpokenStepIdx = route.currentStepIndex
    lastSpokenStage = d <= 45 ? 'now' : d <= 260 ? 'approach' : 'far'
    const distPart = d <= 45 ? 'Now' : `In ${formatSpokenDistance(d)}`
    speakNavPhrase(`${distPart}, ${cue}.`)
    return
  }

  if (d <= 45 && lastSpokenStage !== 'now') {
    lastSpokenStage = 'now'
    speakNavPhrase(`${cue} now.`)
  } else if (d <= 260 && d > 45 && lastSpokenStage === 'far') {
    lastSpokenStage = 'approach'
    speakNavPhrase(`In ${formatSpokenDistance(d)}, ${cue}.`)
  }
}

let activeRoute: ActiveNavRoute | null = null
let pendingGlassesAutoOpen = false
let navBusy = false
let navError: string | null = null
let lastGpsPos: { lat: number; lon: number; ts: number } | null = null
let watchId: number | null = null
let simTimer: ReturnType<typeof setInterval> | null = null
let simSegIndex = 0
let simSegOffsetMeters = 0
let offRouteStrikes = 0
let lastRerouteAt = 0
let wakeLockSentinel: { release: () => Promise<void> } | null = null

const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((fn) => fn())
}

registerPersistedKey(LS_NAV_PLACES_KEY, () => {
  const next = loadPlaces()
  if (next.length > 0 || savedPlaces.length === 0) {
    savedPlaces = next
    emit()
  }
})

registerPersistedKey(LS_NAV_RECENT_KEY, () => {
  const next = loadRecents()
  if (next.length > 0 || recentDests.length === 0) {
    recentDests = next
    emit()
  }
})

registerPersistedKey(LS_NAV_CFG_KEY, () => {
  navCfg = loadCfg()
  emit()
})

export function subscribeDriveNav(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function getSavedNavPlaces(): SavedNavPlace[] {
  return savedPlaces
}

export function getRecentNavDests(): RecentNavDest[] {
  return recentDests
}

export function getNavUnit(): DistanceUnit {
  return navCfg.unit
}

export function getNavStartOverride(): string {
  return navCfg.startOverride
}

export function setNavUnit(unit: DistanceUnit): void {
  navCfg = { ...navCfg, unit }
  writePersisted(LS_NAV_CFG_KEY, JSON.stringify(navCfg))
  emit()
}

export function setNavStartOverride(startOverride: string): void {
  navCfg = { ...navCfg, startOverride: startOverride.trim() }
  writePersisted(LS_NAV_CFG_KEY, JSON.stringify(navCfg))
  emit()
}

export function addSavedNavPlace(label: string, query: string): { ok: boolean; error?: string } {
  const cleanLabel = label.trim()
  const cleanQuery = query.trim()
  if (!cleanLabel || !cleanQuery) {
    return { ok: false, error: 'Enter both a name (e.g. Home) and an address/city.' }
  }
  const existing = savedPlaces.find((p) => p.label.toLowerCase() === cleanLabel.toLowerCase())
  const entry: SavedNavPlace = {
    id: existing?.id ?? `place-${Date.now().toString(36)}`,
    label: cleanLabel,
    query: cleanQuery,
  }
  savedPlaces = existing
    ? savedPlaces.map((p) => (p.id === existing.id ? entry : p))
    : [...savedPlaces, entry]
  writePersisted(LS_NAV_PLACES_KEY, JSON.stringify(savedPlaces))
  emit()
  return { ok: true }
}

export function removeSavedNavPlace(id: string): void {
  savedPlaces = savedPlaces.filter((p) => p.id !== id)
  writePersisted(LS_NAV_PLACES_KEY, JSON.stringify(savedPlaces))
  emit()
}

export function getActiveNavRoute(): ActiveNavRoute | null {
  return activeRoute
}

export function isNavActive(): boolean {
  return activeRoute !== null
}

export function isNavBusy(): boolean {
  return navBusy
}

export function getNavError(): string | null {
  return navError
}

export function clearNavError(): void {
  navError = null
  emit()
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function formatNavDistance(meters: number): string {
  const m = Math.max(0, meters)
  if (navCfg.unit === 'km') {
    if (m < 950) return `${Math.max(10, Math.round(m / 10) * 10)} m`
    const km = m / 1000
    return km >= 10 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`
  }
  const feet = m * 3.28084
  if (feet < 950) {
    return `${Math.max(50, Math.round(feet / 50) * 50)} FT`
  }
  const miles = m / 1609.344
  return miles >= 10 ? `${Math.round(miles)} MI` : `${miles.toFixed(1)} MI`
}

export function formatNavRemainingShort(meters: number): string {
  const m = Math.max(0, meters)
  if (navCfg.unit === 'km') {
    const km = m / 1000
    return km >= 10 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`
  }
  const mi = m / 1609.344
  return mi >= 10 ? `${Math.round(mi)} mi` : `${mi.toFixed(1)} mi`
}

export function formatNavSpeed(mps: number | null): string {
  if (mps == null || !Number.isFinite(mps) || mps < 0.4) {
    return navCfg.unit === 'km' ? '0 KM/H' : '0 MPH'
  }
  if (navCfg.unit === 'km') {
    return `${Math.round(mps * 3.6)} KM/H`
  }
  return `${Math.round(mps * 2.23694)} MPH`
}

export function formatNavEta(remainingSec: number): string {
  if (!Number.isFinite(remainingSec) || remainingSec <= 0) return 'NOW'
  const eta = new Date(Date.now() + remainingSec * 1000)
  let h = eta.getHours()
  const m = String(eta.getMinutes()).padStart(2, '0')
  const ampm = h >= 12 ? 'P' : 'A'
  h = h % 12 || 12
  return `${h}:${m}${ampm}`
}

async function fetchJsonTimeout(url: string, ms = 7500): Promise<any> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    const res = await fetch(url, { signal: ctl.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(t)
  }
}

function parseDirectCoordsOrLink(raw: string): { lat: number; lon: number; label?: string } | null {
  const s = raw.trim()
  const atMatch = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
  if (atMatch) {
    return { lat: Number(atMatch[1]), lon: Number(atMatch[2]) }
  }
  const llMatch = s.match(/(?:^|[?&](?:ll|q|query)=)(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/)
  if (llMatch) {
    return { lat: Number(llMatch[1]), lon: Number(llMatch[2]) }
  }
  const pair = s.match(/^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/)
  if (pair) {
    return { lat: Number(pair[1]), lon: Number(pair[2]) }
  }
  return null
}

async function geocodePlace(
  rawInput: string,
  biasCoords?: { lat: number; lon: number } | null
): Promise<{ lat: number; lon: number; label: string; fullAddress: string }> {
  const clean = rawInput.trim().replace(/^(navigate to|drive to|go to|directions to)\s+/i, '').trim()
  if (!clean) throw new Error('Say or enter a destination first.')

  // 1) Match Saved Place nickname (e.g. saying "Home" or "Shop")
  const matchedSaved = savedPlaces.find((p) => p.label.toLowerCase() === clean.toLowerCase())
  const queryTarget = matchedSaved ? matchedSaved.query : clean

  // 2) Direct coordinates or Maps link
  const direct = parseDirectCoordsOrLink(queryTarget)
  if (direct && Number.isFinite(direct.lat) && Number.isFinite(direct.lon)) {
    const lbl = matchedSaved?.label ?? `${direct.lat.toFixed(4)}, ${direct.lon.toFixed(4)}`
    return { lat: direct.lat, lon: direct.lon, label: lbl, fullAddress: lbl }
  }

  // 3) Photon geocoder (fast POI + street search with local GPS bias)
  try {
    const bias =
      biasCoords && Number.isFinite(biasCoords.lat)
        ? `&lat=${biasCoords.lat.toFixed(4)}&lon=${biasCoords.lon.toFixed(4)}`
        : ''
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(queryTarget)}&limit=3${bias}`
    const pData = await fetchJsonTimeout(photonUrl, 6000)
    const feat = pData?.features?.[0]
    if (feat?.geometry?.coordinates) {
      const [lon, lat] = feat.geometry.coordinates as [number, number]
      const props = feat.properties ?? {}
      const shortName =
        matchedSaved?.label ||
        props.name ||
        [props.housenumber, props.street].filter(Boolean).join(' ') ||
        props.city ||
        clean
      const fullAddr = [props.name, props.street, props.city, props.state]
        .filter(Boolean)
        .join(', ')
      return { lat, lon, label: String(shortName), fullAddress: fullAddr || String(shortName) }
    }
  } catch {}

  // 4) Nominatim fallback
  const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=2&q=${encodeURIComponent(queryTarget)}`
  const nData = await fetchJsonTimeout(nomUrl, 6500)
  if (Array.isArray(nData) && nData.length > 0) {
    const top = nData[0]
    const lat = Number(top.lat)
    const lon = Number(top.lon)
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const disp = String(top.display_name || clean)
      const shortLbl = matchedSaved?.label || disp.split(',')[0]?.trim() || clean
      return { lat, lon, label: shortLbl, fullAddress: disp }
    }
  }

  throw new Error(`Could not find "${clean}". Try adding city/state.`)
}

async function resolveCurrentOrigin(): Promise<{ lat: number; lon: number }> {
  if (navCfg.startOverride) {
    const custom = await geocodePlace(navCfg.startOverride, lastGpsPos)
    return { lat: custom.lat, lon: custom.lon }
  }

  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    const pos = await new Promise<GeolocationPosition | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (p) => resolve(p),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 4500, maximumAge: 60_000 }
      )
    })
    if (pos) {
      lastGpsPos = { lat: pos.coords.latitude, lon: pos.coords.longitude, ts: Date.now() }
      return { lat: pos.coords.latitude, lon: pos.coords.longitude }
    }
  }

  if (lastGpsPos) {
    return { lat: lastGpsPos.lat, lon: lastGpsPos.lon }
  }

  // Fallback for desktop simulator when browser geolocation isn't available
  try {
    const ipData = await fetchJsonTimeout('https://ipapi.co/json/', 4000)
    if (typeof ipData?.latitude === 'number' && typeof ipData?.longitude === 'number') {
      return { lat: ipData.latitude, lon: ipData.longitude }
    }
  } catch {}

  throw new Error('GPS unavailable — enter a "Start From" city/address in the Nav tab.')
}

function mapManeuverCue(type: string, modifier: string): { glyph: string; cueShort: string } {
  const t = (type || '').toLowerCase()
  const m = (modifier || '').toLowerCase()

  if (t === 'arrive') return { glyph: '◎', cueShort: 'ARRIVE' }
  if (t === 'depart') return { glyph: '↑', cueShort: 'HEAD OUT' }
  if (t === 'roundabout' || t === 'rotary' || t === 'exit roundabout') {
    return { glyph: '↺', cueShort: 'ROUNDABOUT' }
  }
  if (t === 'off ramp') {
    return m.includes('left')
      ? { glyph: '↖', cueShort: 'EXIT LEFT' }
      : { glyph: '↗', cueShort: 'EXIT RIGHT' }
  }
  if (t === 'merge') {
    return m.includes('left')
      ? { glyph: '↖', cueShort: 'MERGE L' }
      : { glyph: '↗', cueShort: 'MERGE R' }
  }
  if (t === 'fork') {
    return m.includes('left')
      ? { glyph: '↖', cueShort: 'KEEP LEFT' }
      : { glyph: '↗', cueShort: 'KEEP RIGHT' }
  }
  if (m === 'uturn') return { glyph: '↺', cueShort: 'U-TURN' }
  if (m === 'sharp left' || m === 'left') return { glyph: '←', cueShort: 'LEFT' }
  if (m === 'slight left') return { glyph: '↖', cueShort: 'BEAR LEFT' }
  if (m === 'sharp right' || m === 'right') return { glyph: '→', cueShort: 'RIGHT' }
  if (m === 'slight right') return { glyph: '↗', cueShort: 'BEAR RIGHT' }
  return { glyph: '↑', cueShort: 'CONTINUE' }
}

function formatRoadName(rawStep: any): string {
  const name = String(rawStep?.name ?? '').trim()
  const ref = String(rawStep?.ref ?? '').trim()
  const dests = String(rawStep?.destinations ?? '').trim()
  if (ref && name && !name.toLowerCase().includes(ref.toLowerCase())) {
    return `${ref} (${name})`
  }
  if (ref && dests) {
    return `${ref} -> ${dests.split(',')[0]?.trim()}`
  }
  return ref || name || dests || 'Current Road'
}

async function fetchOsrmRoute(
  origLat: number,
  origLon: number,
  destLat: number,
  destLon: number
): Promise<{
  steps: NavStep[]
  routeCoords: Array<[number, number]>
  totalMeters: number
  totalSec: number
}> {
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${origLon.toFixed(6)},${origLat.toFixed(6)};${destLon.toFixed(6)},${destLat.toFixed(6)}` +
    `?overview=full&steps=true&geometries=geojson`
  const data = await fetchJsonTimeout(url, 8500)
  const route = data?.routes?.[0]
  if (!route) throw new Error('No driving route found between these points.')

  const rawCoords: Array<[number, number]> = Array.isArray(route.geometry?.coordinates)
    ? route.geometry.coordinates.map((c: [number, number]) => [Number(c[1]), Number(c[0])])
    : []

  const rawSteps: any[] = route.legs?.[0]?.steps ?? []
  const steps: NavStep[] = rawSteps.map((st) => {
    const mType = String(st?.maneuver?.type ?? 'continue')
    const mMod = String(st?.maneuver?.modifier ?? '')
    const loc = st?.maneuver?.location ?? [destLon, destLat]
    const { glyph, cueShort } = mapManeuverCue(mType, mMod)
    const roadName = formatRoadName(st)
    return {
      instruction: `${cueShort} onto ${roadName}`,
      maneuverType: mType,
      modifier: mMod,
      glyph,
      cueShort,
      roadName,
      distanceMeters: Number(st?.distance ?? 0),
      durationSec: Number(st?.duration ?? 0),
      lat: Number(loc[1]),
      lon: Number(loc[0]),
    }
  })

  if (steps.length === 0) {
    steps.push({
      instruction: 'Proceed to destination',
      maneuverType: 'arrive',
      modifier: '',
      glyph: '◎',
      cueShort: 'ARRIVE',
      roadName: 'Destination',
      distanceMeters: Number(route.distance ?? 0),
      durationSec: Number(route.duration ?? 0),
      lat: destLat,
      lon: destLon,
    })
  }

  return {
    steps,
    routeCoords: rawCoords.length > 0 ? rawCoords : [[origLat, origLon], [destLat, destLon]],
    totalMeters: Number(route.distance ?? 0),
    totalSec: Number(route.duration ?? 0),
  }
}

async function acquireWakeLock(): Promise<void> {
  try {
    const navAny = navigator as any
    if (navAny?.wakeLock?.request && !wakeLockSentinel) {
      wakeLockSentinel = await navAny.wakeLock.request('screen')
    }
  } catch {}
}

async function releaseWakeLock(): Promise<void> {
  try {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release()
      wakeLockSentinel = null
    }
  } catch {
    wakeLockSentinel = null
  }
}

function minDistanceToPolylineMeters(lat: number, lon: number, poly: Array<[number, number]>): number {
  if (poly.length === 0) return 0
  let best = Infinity
  for (let i = 0; i < poly.length; i++) {
    const [pLat, pLon] = poly[i]!
    const d = haversineMeters(lat, lon, pLat, pLon)
    if (d < best) best = d
  }
  return best
}

function applyPositionUpdate(lat: number, lon: number, speedMps: number | null, allowOffRouteRecalc: boolean): void {
  if (!activeRoute || activeRoute.arrived) return

  let idx = activeRoute.currentStepIndex
  const steps = activeRoute.steps

  // Skip initial "depart" step immediately once route begins so the HUD shows the NEXT real turn!
  if (idx === 0 && steps.length > 1 && steps[0]!.maneuverType === 'depart') {
    idx = 1
  }

  let targetStep = steps[idx] ?? steps[steps.length - 1]!
  let distToManeuver = haversineMeters(lat, lon, targetStep.lat, targetStep.lon)

  // Auto-advance when reaching turn intersection (<38m)
  while (idx < steps.length - 1 && distToManeuver < 38) {
    idx++
    targetStep = steps[idx]!
    distToManeuver = haversineMeters(lat, lon, targetStep.lat, targetStep.lon)
  }

  const arrivedNow = idx === steps.length - 1 && distToManeuver < 35

  // Compute remaining route distance & ETA from current position
  let tailMeters = distToManeuver
  let tailSec =
    speedMps && speedMps > 3
      ? distToManeuver / speedMps
      : targetStep.distanceMeters > 0
        ? (distToManeuver / Math.max(1, targetStep.distanceMeters)) * targetStep.durationSec
        : 0

  for (let s = idx + 1; s < steps.length; s++) {
    tailMeters += steps[s]!.distanceMeters
    tailSec += steps[s]!.durationSec
  }

  const prevLat = activeRoute.currentLat ?? activeRoute.originLat
  const prevLon = activeRoute.currentLon ?? activeRoute.originLon
  let headingDeg = activeRoute.headingDeg ?? 0
  const movedM = haversineMeters(prevLat, prevLon, lat, lon)
  const toRad = Math.PI / 180
  const calcBearing = (aLat: number, aLon: number, bLat: number, bLon: number): number => {
    const p1 = aLat * toRad
    const p2 = bLat * toRad
    const dL = (bLon - aLon) * toRad
    const y = Math.sin(dL) * Math.cos(p2)
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dL)
    return (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360
  }
  if (movedM >= 2.5) {
    headingDeg = calcBearing(prevLat, prevLon, lat, lon)
  } else if (targetStep) {
    headingDeg = calcBearing(lat, lon, targetStep.lat, targetStep.lon)
  }

  activeRoute = {
    ...activeRoute,
    currentStepIndex: idx,
    distanceToNextMeters: arrivedNow ? 0 : distToManeuver,
    remainingMeters: arrivedNow ? 0 : tailMeters,
    remainingSec: arrivedNow ? 0 : tailSec,
    speedMps: arrivedNow ? 0 : speedMps,
    arrived: arrivedNow,
    currentLat: lat,
    currentLon: lon,
    headingDeg,
  }

  if (arrivedNow && activeRoute.simulating) {
    stopNavSimulationInternal()
  }
  maybeAnnounceRouteProgress(activeRoute, false)

  if (allowOffRouteRecalc && !arrivedNow) {
    const offDist = minDistanceToPolylineMeters(lat, lon, activeRoute.routeCoords)
    if (offDist > 135) {
      offRouteStrikes++
      if (offRouteStrikes >= 3 && Date.now() - lastRerouteAt > 20_000) {
        offRouteStrikes = 0
        lastRerouteAt = Date.now()
        void recalculateActiveRoute(lat, lon)
      }
    } else {
      offRouteStrikes = 0
    }
  }

  emit()
}

function startGpsWatch(): void {
  stopGpsWatch()
  if (typeof navigator === 'undefined' || !navigator.geolocation) return
  try {
    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!activeRoute || activeRoute.simulating) return
        const now = Date.now()
        const lat = pos.coords.latitude
        const lon = pos.coords.longitude
        let spd = pos.coords.speed
        if ((spd == null || !Number.isFinite(spd)) && lastGpsPos) {
          const dt = (now - lastGpsPos.ts) / 1000
          if (dt > 0.4 && dt < 20) {
            spd = haversineMeters(lastGpsPos.lat, lastGpsPos.lon, lat, lon) / dt
          }
        }
        lastGpsPos = { lat, lon, ts: now }
        applyPositionUpdate(lat, lon, spd ?? null, true)
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 1500, timeout: 10_000 }
    )
  } catch {}
}

function stopGpsWatch(): void {
  if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      navigator.geolocation.clearWatch(watchId)
    } catch {}
  }
  watchId = null
}

function stopNavSimulationInternal(): void {
  if (simTimer) {
    clearInterval(simTimer)
    simTimer = null
  }
  if (activeRoute) {
    activeRoute = { ...activeRoute, simulating: false }
  }
}

export function toggleNavSimulation(): void {
  if (!activeRoute) return
  if (activeRoute.simulating) {
    stopNavSimulationInternal()
    emit()
    return
  }

  // Reset if already arrived so user can re-run demo
  if (activeRoute.arrived) {
    simSegIndex = 0
    simSegOffsetMeters = 0
    activeRoute = {
      ...activeRoute,
      currentStepIndex: activeRoute.steps.length > 1 ? 1 : 0,
      arrived: false,
    }
  }

  activeRoute = { ...activeRoute, simulating: true }
  const SIM_SPEED_MPS = 24.6 // ~55 MPH
  const TICK_MS = 900
  const STEP_METERS = SIM_SPEED_MPS * (TICK_MS / 1000)

  if (simTimer) clearInterval(simTimer)
  simTimer = setInterval(() => {
    if (!activeRoute || !activeRoute.simulating) {
      stopNavSimulationInternal()
      return
    }
    const coords = activeRoute.routeCoords
    if (coords.length < 2 || simSegIndex >= coords.length - 1) {
      const [endLat, endLon] = coords[coords.length - 1] ?? [activeRoute.destLat, activeRoute.destLon]
      applyPositionUpdate(endLat, endLon, 0, false)
      stopNavSimulationInternal()
      emit()
      return
    }

    let remAdvance = STEP_METERS
    while (remAdvance > 0 && simSegIndex < coords.length - 1) {
      const [aLat, aLon] = coords[simSegIndex]!
      const [bLat, bLon] = coords[simSegIndex + 1]!
      const segLen = Math.max(0.5, haversineMeters(aLat, aLon, bLat, bLon))
      const leftInSeg = segLen - simSegOffsetMeters
      if (remAdvance < leftInSeg) {
        simSegOffsetMeters += remAdvance
        remAdvance = 0
      } else {
        remAdvance -= leftInSeg
        simSegIndex++
        simSegOffsetMeters = 0
      }
    }

    if (simSegIndex >= coords.length - 1) {
      const [endLat, endLon] = coords[coords.length - 1]!
      applyPositionUpdate(endLat, endLon, 0, false)
      stopNavSimulationInternal()
      emit()
      return
    }

    const [aLat, aLon] = coords[simSegIndex]!
    const [bLat, bLon] = coords[simSegIndex + 1]!
    const segLen = Math.max(0.5, haversineMeters(aLat, aLon, bLat, bLon))
    const t = Math.min(1, simSegOffsetMeters / segLen)
    const curLat = aLat + (bLat - aLat) * t
    const curLon = aLon + (bLon - aLon) * t
    applyPositionUpdate(curLat, curLon, SIM_SPEED_MPS, false)
  }, TICK_MS)

  emit()
}

export function skipNavStep(delta: 1 | -1 = 1): void {
  if (!activeRoute) return
  const maxIdx = Math.max(0, activeRoute.steps.length - 1)
  const nextIdx = Math.max(0, Math.min(maxIdx, activeRoute.currentStepIndex + delta))
  const st = activeRoute.steps[nextIdx]!
  let remM = st.distanceMeters
  let remS = st.durationSec
  for (let i = nextIdx + 1; i < activeRoute.steps.length; i++) {
    remM += activeRoute.steps[i]!.distanceMeters
    remS += activeRoute.steps[i]!.durationSec
  }
  activeRoute = {
    ...activeRoute,
    currentStepIndex: nextIdx,
    distanceToNextMeters: st.distanceMeters,
    remainingMeters: remM,
    remainingSec: remS,
    arrived: nextIdx === maxIdx && st.maneuverType === 'arrive' && remM < 25,
  }
  emit()
}

export async function recalculateActiveRoute(fromLat?: number, fromLon?: number): Promise<void> {
  if (!activeRoute || navBusy) return
  navBusy = true
  navError = null
  emit()
  try {
    const origin =
      fromLat != null && fromLon != null
        ? { lat: fromLat, lon: fromLon }
        : await resolveCurrentOrigin()
    const routed = await fetchOsrmRoute(
      origin.lat,
      origin.lon,
      activeRoute.destLat,
      activeRoute.destLon
    )
    const firstTurnIdx =
      routed.steps.length > 1 && routed.steps[0]!.maneuverType === 'depart' ? 1 : 0
    const firstTurn = routed.steps[firstTurnIdx]!
    const dNext = haversineMeters(origin.lat, origin.lon, firstTurn.lat, firstTurn.lon)

    simSegIndex = 0
    simSegOffsetMeters = 0
    activeRoute = {
      ...activeRoute,
      originLat: origin.lat,
      originLon: origin.lon,
      steps: routed.steps,
      routeCoords: routed.routeCoords,
      currentStepIndex: firstTurnIdx,
      distanceToNextMeters: dNext,
      remainingMeters: routed.totalMeters,
      remainingSec: routed.totalSec,
      arrived: false,
    }
    navBusy = false
    emit()
  } catch (err) {
    navBusy = false
    navError = (err as Error).message || 'Re-route failed'
    emit()
  }
}

export function consumePendingGlassesAutoOpen(): boolean {
  if (!pendingGlassesAutoOpen) return false
  pendingGlassesAutoOpen = false
  return true
}

export async function searchNavSuggestions(rawQuery: string): Promise<NavSuggestion[]> {
  const q = rawQuery.trim()
  if (q.length < 3) return []

  const direct = parseDirectCoordsOrLink(q)
  if (direct && Number.isFinite(direct.lat) && Number.isFinite(direct.lon)) {
    const lbl = `${direct.lat.toFixed(5)}, ${direct.lon.toFixed(5)}`
    return [
      {
        id: `coord-${lbl}`,
        label: lbl,
        sublabel: 'Direct GPS Coordinates',
        fullAddress: lbl,
        lat: direct.lat,
        lon: direct.lon,
      },
    ]
  }

  let bias = ''
  if (lastGpsPos && Number.isFinite(lastGpsPos.lat)) {
    bias = `&lat=${lastGpsPos.lat.toFixed(4)}&lon=${lastGpsPos.lon.toFixed(4)}`
  }

  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=en${bias}`
    const data = await fetchJsonTimeout(url, 4500)
    const feats: any[] = Array.isArray(data?.features) ? data.features : []
    const out: NavSuggestion[] = []
    const seen = new Set<string>()

    for (const f of feats) {
      const coords = f?.geometry?.coordinates
      if (!Array.isArray(coords) || coords.length < 2) continue
      const lon = Number(coords[0])
      const lat = Number(coords[1])
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue

      const p = f.properties ?? {}
      const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ')
      const primary = String(p.name || streetLine || p.city || q).trim()
      const locality = [
        p.name && streetLine ? streetLine : null,
        p.city || p.town || p.village || p.county,
        p.state,
        p.postcode,
      ]
        .filter(Boolean)
        .join(', ')
      const fullAddress = [primary, locality].filter(Boolean).join(', ')
      const dedupeKey = `${primary.toLowerCase()}|${locality.toLowerCase()}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)

      out.push({
        id: `${lat.toFixed(5)},${lon.toFixed(5)}-${out.length}`,
        label: primary,
        sublabel: locality || p.country || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        fullAddress: fullAddress || primary,
        lat,
        lon,
      })
    }
    return out
  } catch {
    return []
  }
}

export async function startDriveNavigationResolved(dest: {
  label: string
  fullAddress: string
  lat: number
  lon: number
  rawQuery?: string
}): Promise<{ ok: boolean; error?: string }> {
  stopNavSimulationInternal()
  setDisplayOff(false)
  pendingGlassesAutoOpen = true
  navBusy = true
  navError = null
  emit()

  try {
    const origin = await resolveCurrentOrigin()
    const routed = await fetchOsrmRoute(origin.lat, origin.lon, dest.lat, dest.lon)

    const firstTurnIdx =
      routed.steps.length > 1 && routed.steps[0]!.maneuverType === 'depart' ? 1 : 0
    const firstTurn = routed.steps[firstTurnIdx]!
    const dNext = haversineMeters(origin.lat, origin.lon, firstTurn.lat, firstTurn.lon)

    simSegIndex = 0
    simSegOffsetMeters = 0
    offRouteStrikes = 0

    activeRoute = {
      destinationLabel: dest.label,
      destinationAddress: dest.fullAddress,
      destLat: dest.lat,
      destLon: dest.lon,
      originLat: origin.lat,
      originLon: origin.lon,
      steps: routed.steps,
      routeCoords: routed.routeCoords,
      currentStepIndex: firstTurnIdx,
      distanceToNextMeters: dNext,
      remainingMeters: routed.totalMeters,
      remainingSec: routed.totalSec,
      speedMps: null,
      startedAt: Date.now(),
      simulating: false,
      arrived: false,
    }

    const recEntry: RecentNavDest = {
      label: dest.label,
      query: dest.rawQuery || dest.fullAddress || `${dest.lat},${dest.lon}`,
      lat: dest.lat,
      lon: dest.lon,
      ts: Date.now(),
    }
    recentDests = [
      recEntry,
      ...recentDests.filter((r) => r.label.toLowerCase() !== dest.label.toLowerCase()),
    ].slice(0, 6)
    writePersisted(LS_NAV_RECENT_KEY, JSON.stringify(recentDests))

    setDisplayOff(false)
    pendingGlassesAutoOpen = true
    navBusy = false
    void acquireWakeLock()
    startGpsWatch()
    maybeAnnounceRouteProgress(activeRoute, true)
    emit()
    return { ok: true }
  } catch (err) {
    navBusy = false
    const msg = (err as Error).message || 'Navigation lookup failed'
    navError = msg
    emit()
    return { ok: false, error: msg }
  }
}

export async function startDriveNavigation(destinationQuery: string): Promise<{ ok: boolean; error?: string }> {
  const clean = destinationQuery.trim()
  if (!clean) return { ok: false, error: 'Enter or speak a destination.' }

  stopNavSimulationInternal()
  setDisplayOff(false)
  pendingGlassesAutoOpen = true
  navBusy = true
  navError = null
  emit()

  try {
    const origin = await resolveCurrentOrigin()
    const dest = await geocodePlace(clean, origin)
    const routed = await fetchOsrmRoute(origin.lat, origin.lon, dest.lat, dest.lon)

    const firstTurnIdx =
      routed.steps.length > 1 && routed.steps[0]!.maneuverType === 'depart' ? 1 : 0
    const firstTurn = routed.steps[firstTurnIdx]!
    const dNext = haversineMeters(origin.lat, origin.lon, firstTurn.lat, firstTurn.lon)

    simSegIndex = 0
    simSegOffsetMeters = 0
    offRouteStrikes = 0

    activeRoute = {
      destinationLabel: dest.label,
      destinationAddress: dest.fullAddress,
      destLat: dest.lat,
      destLon: dest.lon,
      originLat: origin.lat,
      originLon: origin.lon,
      steps: routed.steps,
      routeCoords: routed.routeCoords,
      currentStepIndex: firstTurnIdx,
      distanceToNextMeters: dNext,
      remainingMeters: routed.totalMeters,
      remainingSec: routed.totalSec,
      speedMps: null,
      startedAt: Date.now(),
      simulating: false,
      arrived: false,
    }

    // Record in recent destinations
    const recEntry: RecentNavDest = {
      label: dest.label,
      query: clean,
      lat: dest.lat,
      lon: dest.lon,
      ts: Date.now(),
    }
    recentDests = [
      recEntry,
      ...recentDests.filter((r) => r.label.toLowerCase() !== dest.label.toLowerCase()),
    ].slice(0, 5)
    writePersisted(LS_NAV_RECENT_KEY, JSON.stringify(recentDests))

    navBusy = false
    void acquireWakeLock()
    startGpsWatch()
    emit()
    return { ok: true }
  } catch (err) {
    navBusy = false
    const msg = (err as Error).message || 'Navigation lookup failed'
    navError = msg
    emit()
    return { ok: false, error: msg }
  }
}

export function stopDriveNavigation(): void {
  try { console.warn('[driveNav] stopDriveNavigation called', new Error().stack) } catch {}
  stopNavSimulationInternal()
  stopGpsWatch()
  stopNavSpeech()
  void releaseWakeLock()
  pendingGlassesAutoOpen = false
  activeRoute = null
  navError = null
  emit()
}

export function getNavHubMenuLabel(): string {
  if (navBusy) return 'NAVIGATION (ROUTING…)'
  if (!activeRoute) return 'NAVIGATION'
  if (activeRoute.arrived) return `NAVIGATION: ◎ ${activeRoute.destinationLabel.toUpperCase()}`
  const st = activeRoute.steps[activeRoute.currentStepIndex]
  if (!st) return 'NAVIGATION'
  const dStr = activeRoute.distanceToNextMeters <= 45 ? 'NOW' : formatNavDistance(activeRoute.distanceToNextMeters)
  return `NAVIGATION: ${st.glyph} ${dStr} · ${st.roadName}`
}

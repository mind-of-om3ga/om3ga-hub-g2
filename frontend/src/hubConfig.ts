import { hydrateDisplayBrightness, type DisplayBrightnessLevel } from './displayState'
import { readPersistedSync, writePersisted, registerPersistedKey } from './persistStorage'
import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { setConnMode } from './offlineEngine'

export type HubModuleId =
  | 'o3'
  | 'grok'
  | 'terminals'
  | 'messages'
  | 'calls'
  | 'email'
  | 'calendar'
  | 'crypto'
  | 'nav'
  | 'notes'
  | 'spanish'
  | 'status'

export type HubLayoutMode = 'categorized' | 'flat'
export type HubCategoryId = 'ai' | 'comms' | 'planner'

export interface HubCategoryDef {
  id: HubCategoryId
  title: string
  members: HubModuleId[]
}

export const HUB_CATEGORIES: HubCategoryDef[] = [
  {
    id: 'ai',
    title: 'AI',
    members: ['o3', 'grok', 'terminals'],
  },
  {
    id: 'comms',
    title: 'COMMS',
    members: ['messages', 'email', 'calls'],
  },
  {
    id: 'planner',
    title: 'PLANNER',
    members: ['calendar', 'notes'],
  },
]

export type HeaderPillMode = 'off' | 'weather'
export type TempUnit = 'F' | 'C'
export type BatteryDisplayMode = 'low' | 'always' | 'off'
export type InputProfile = 'ring' | 'balanced' | 'temple'
export type SingleTapShortcut =
  | 'off'
  | 'home'
  | 'back'
  | 'o3'
  | 'grok-new'
  | 'crypto'
  | 'nav'
  | 'calendar'
  | 'note-new'
  | 'spanish'

export interface HubModuleMeta {
  id: HubModuleId
  title: string
  desc: string
  requirementBadge: string
  requirementDetail: string
  voiceAliases: string[]
}

export const ALL_HUB_MODULES: HubModuleMeta[] = [
  {
    id: 'o3',
    title: 'O3',
    desc: 'Optional private integration — disabled by default (future feature)',
    requirementBadge: 'FUTURE FEATURE · OFF BY DEFAULT',
    requirementDetail: 'Private local integration kept off by default. Enable under Advanced Settings if configured.',
    voiceAliases: ['o3', 'o three', 'oh three'],
  },
  {
    id: 'grok',
    title: 'AI Assistant',
    desc: 'Bring your own API key (Grok, Gemini, OpenAI, or Local/Custom)',
    requirementBadge: 'BRING YOUR OWN API KEY',
    requirementDetail: 'Supports xAI Grok (with Live Web + X Search), Gemini, OpenAI, or any OpenAI-compatible local URL.',
    voiceAliases: ['ai', 'ai assistant', 'assistant', 'grok', 'gemini', 'ai chat', 'chat'],
  },
  {
    id: 'terminals',
    title: 'Terminals',
    desc: 'Monitor & voice-command Claude Code / shell sessions',
    requirementBadge: 'NEEDS BRIDGE (:8787)',
    requirementDetail: 'Requires companion server on the Linux/Mac/Windows machine running terminals.',
    voiceAliases: ['terminal', 'terminals', 'ai terminal', 'ai terminals', 'claude', 'claude code', 'shell', 'console'],
  },
  {
    id: 'messages',
    title: 'Messages (SMS / iMessage)',
    desc: 'Read verified contact threads & dictate voice replies',
    requirementBadge: 'iOS REQUIRES MAC RELAY',
    requirementDetail: 'iPhone strictly requires an always-on Mac signed into iCloud (chat.db + Continuity).',
    voiceAliases: ['messages', 'message', 'text messages', 'texts', 'sms', 'imessage'],
  },
  {
    id: 'calls',
    title: 'Call Alerts',
    desc: 'Missed/incoming verified contact alerts + quick SMS reply',
    requirementBadge: 'iOS REQUIRES MAC RELAY',
    requirementDetail: 'iPhone strictly requires an always-on Mac signed into FaceTime/iCloud.',
    voiceAliases: ['calls', 'call alerts', 'missed calls', 'call log', 'phone calls'],
  },
  {
    id: 'email',
    title: 'Multi-Account Email',
    desc: 'Quiet on-demand inbox reader + voice reply w/ disclaimer',
    requirementBadge: 'NEEDS BRIDGE + APP PASSWORD',
    requirementDetail: 'Requires companion bridge (:8787) + 16-char Google/IMAP App Passwords.',
    voiceAliases: ['email', 'emails', 'inbox', 'mail'],
  },
  {
    id: 'calendar',
    title: 'Calendar',
    desc: 'Upcoming daily events glance, voice event creation & 1-Tap Navigation handoff',
    requirementBadge: 'PHONE OR BRIDGE (.ICS)',
    requirementDetail: 'Local & voice events work offline; connect companion (:8787) for Google/iCloud .ics sync.',
    voiceAliases: ['calendar', 'schedule', 'agenda', 'events'],
  },
  {
    id: 'crypto',
    title: 'Crypto Price Tracker',
    desc: 'Live spot prices, 24h % & High/Low (BTC, ETH, BNB, XRP, SOL + custom)',
    requirementBadge: 'NO SERVER · NO API KEY',
    requirementDetail: 'Works out of the box on phone + glasses with customizable coin watchlist.',
    voiceAliases: ['crypto', 'cryptocurrency', 'bitcoin', 'portfolio', 'coins', 'crypto tracker'],
  },
  {
    id: 'nav',
    title: 'Navigation',
    desc: 'Voice destination search + live GPS street/highway turn cues, MPH & ETA',
    requirementBadge: 'NO SERVER · NO API KEY',
    requirementDetail: 'Works out of the box via GPS & OSRM (voice search uses bridge or phone STT).',
    voiceAliases: ['navigation', 'nav', 'drive nav', 'drive navigation', 'gps', 'maps'],
  },
  {
    id: 'notes',
    title: 'Voice Notes',
    desc: 'Hands-free voice capture, subject creation & note append',
    requirementBadge: 'BRIDGE OR PHONE',
    requirementDetail: 'Syncs to companion bridge (:8787) for persistent cross-device storage.',
    voiceAliases: ['notes', 'note', 'voice notes', 'voice note'],
  },
  {
    id: 'spanish',
    title: 'Language Co-Pilot',
    desc: 'Hands-free bidirectional voice translator (Spanish, Russian & Mandarin)',
    requirementBadge: 'NEEDS GEMINI KEY OR PHONE AI',
    requirementDetail: 'Uses Gemini API key on bridge (:8787) with automatic local Phone AI fallback.',
    voiceAliases: ['translator', 'language', 'language copilot', 'language co-pilot', 'copilot', 'co-pilot', 'spanish', 'russian', 'mandarin', 'chinese'],
  },
  {
    id: 'status',
    title: 'Online / Offline Status Row',
    desc: 'Shows live Online or Offline connection state on the Hub menu',
    requirementBadge: 'BUILT-IN · READ-ONLY',
    requirementDetail: 'Safe read-only indicator. Manual overrides live inside Advanced Settings.',
    voiceAliases: ['status', 'connection status'],
  },
]

export type HomeFavoriteId =
  | 'none'
  | 'messages'
  | 'terminals'
  | 'clearvoice'
  | 'spanish'
  | 'o3'
  | 'grok'
  | 'email'
  | 'calls'
  | 'calendar'
  | 'notes'
  | 'nav'
  | 'crypto'

export interface HomeFavoriteMeta {
  id: HomeFavoriteId
  title: string
  shortLabel: string
}

export const HOME_FAVORITE_OPTIONS: HomeFavoriteMeta[] = [
  { id: 'none', title: 'None (Empty)', shortLabel: '' },
  { id: 'messages', title: 'SMS (Messages)', shortLabel: 'SMS' },
  { id: 'terminals', title: 'Terminals', shortLabel: 'Terminals' },
  { id: 'clearvoice', title: 'Clear Voice (CV)', shortLabel: 'CV' },
  { id: 'spanish', title: 'Language Co-Pilot (LCP)', shortLabel: 'LCP' },
  { id: 'o3', title: 'O3', shortLabel: 'O3' },
  { id: 'grok', title: 'AI Assistant', shortLabel: 'AI' },
  { id: 'email', title: 'Email', shortLabel: 'Email' },
  { id: 'calls', title: 'Calls', shortLabel: 'Calls' },
  { id: 'calendar', title: 'Calendar (Cal)', shortLabel: 'Cal' },
  { id: 'notes', title: 'Notes', shortLabel: 'Notes' },
  { id: 'nav', title: 'Navigation (Nav)', shortLabel: 'Nav' },
  { id: 'crypto', title: 'Crypto', shortLabel: 'Crypto' },
]

export function getHomeFavoriteShortLabel(id: HomeFavoriteId): string {
  return HOME_FAVORITE_OPTIONS.find((o) => o.id === id)?.shortLabel ?? ''
}

const VALID_HOME_FAVS = new Set<HomeFavoriteId>(HOME_FAVORITE_OPTIONS.map((o) => o.id))

function normalizeHomeFavorites(raw: unknown): [HomeFavoriteId, HomeFavoriteId, HomeFavoriteId, HomeFavoriteId] {
  const def: [HomeFavoriteId, HomeFavoriteId, HomeFavoriteId, HomeFavoriteId] = [
    'none',
    'none',
    'none',
    'none',
  ]
  if (!Array.isArray(raw)) return [...def]
  const out: HomeFavoriteId[] = []
  for (let i = 0; i < 4; i++) {
    const v = raw[i]
    out.push(typeof v === 'string' && VALID_HOME_FAVS.has(v as HomeFavoriteId) ? (v as HomeFavoriteId) : 'none')
  }
  return [out[0]!, out[1]!, out[2]!, out[3]!]
}

export type ShadeWidgetId = 'media' | 'calendar' | 'crypto' | 'clearvoice'

export interface ShadeWidgetMeta {
  id: ShadeWidgetId
  title: string
  desc: string
}

export const ALL_SHADE_WIDGETS: ShadeWidgetMeta[] = [
  {
    id: 'media',
    title: 'Media Controller',
    desc: 'Play/pause, skip tracks & volume (Android / Linux / Mac)',
  },
  {
    id: 'clearvoice',
    title: 'Clear Voice',
    desc: 'Live captions for the closest speaker in noisy rooms (voice or discreet ring)',
  },
  {
    id: 'calendar',
    title: 'Calendar Glance',
    desc: 'Upcoming events + 1-tap jump to full Calendar',
  },
  {
    id: 'crypto',
    title: 'Crypto Ticker',
    desc: 'Live watchlist spot prices inside the pull-down shade',
  },
]

export interface HubPreferences {
  hubLayout: HubLayoutMode
  moduleOrder: HubModuleId[]
  hiddenModules: HubModuleId[]
  headerPill: HeaderPillMode
  tempUnit: TempUnit
  batteryMode: BatteryDisplayMode
  inputProfile: InputProfile
  invertScroll: boolean
  singleTapAction: SingleTapShortcut
  contactsOnlyAlerts: boolean
  connectionOverridesEnabled: boolean
  widgetShadeEnabled: boolean
  enabledShadeWidgets: ShadeWidgetId[]
  voiceWakeEnabled: boolean
  quickOmegaCommands: boolean
  voiceWakeDefaultedV2: boolean
  clearVoiceShadeDefaulted?: boolean
  widgetShadeDefaultedV2?: boolean
  displayBrightness: DisplayBrightnessLevel
  homeFavoritesEnabled: boolean
  homeFavorites: [HomeFavoriteId, HomeFavoriteId, HomeFavoriteId, HomeFavoriteId]
  copilotShowOnPhone: boolean
  copilotSpeakAloud: boolean
  copilotShowEnglishSub: boolean
}

const LS_PREFS_KEY = 'om3ga_hub_prefs_v6'

const DEFAULT_ORDER: HubModuleId[] = [
  'o3',
  'grok',
  'terminals',
  'messages',
  'calls',
  'email',
  'calendar',
  'crypto',
  'nav',
  'notes',
  'spanish',
  'status',
]

const DEFAULT_PREFS: HubPreferences = {
  hubLayout: 'categorized',
  moduleOrder: [...DEFAULT_ORDER],
  hiddenModules: ['terminals', 'o3', 'messages', 'calls', 'email'],
  headerPill: 'off',
  tempUnit: 'F',
  batteryMode: 'always',
  inputProfile: 'ring',
  invertScroll: false,
  singleTapAction: 'off',
  contactsOnlyAlerts: true,
  connectionOverridesEnabled: false,
  widgetShadeEnabled: true,
  enabledShadeWidgets: ['clearvoice', 'media', 'calendar', 'crypto'],
  voiceWakeEnabled: true,
  quickOmegaCommands: false,
  voiceWakeDefaultedV2: true,
  clearVoiceShadeDefaulted: true,
  widgetShadeDefaultedV2: true,
  displayBrightness: 5,
  homeFavoritesEnabled: true,
  homeFavorites: ['none', 'none', 'none', 'none'],
  copilotShowOnPhone: true,
  copilotSpeakAloud: false,
  copilotShowEnglishSub: true,
}

function normalizeOrder(raw: unknown): HubModuleId[] {
  const valid = new Set<HubModuleId>(DEFAULT_ORDER)
  const out: HubModuleId[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const mapped = item === 'mode' ? 'status' : item
      if (
        typeof mapped === 'string' &&
        valid.has(mapped as HubModuleId) &&
        !out.includes(mapped as HubModuleId)
      ) {
        out.push(mapped as HubModuleId)
      }
    }
  }
  for (const id of DEFAULT_ORDER) {
    if (!out.includes(id)) out.push(id)
  }
  return out
}

const VALID_SHORTCUTS: SingleTapShortcut[] = [
  'off',
  'home',
  'back',
  'o3',
  'grok-new',
  'crypto',
  'nav',
  'calendar',
  'note-new',
  'spanish',
]

function loadPrefs(): HubPreferences {
  try {
    const raw = readPersistedSync(LS_PREFS_KEY)
    if (!raw) return { ...DEFAULT_PREFS }
    const parsed = JSON.parse(raw) as Partial<HubPreferences>
    const hidden = Array.isArray(parsed.hiddenModules)
      ? (parsed.hiddenModules.filter((x) =>
          DEFAULT_ORDER.includes(x as HubModuleId)
        ) as HubModuleId[])
      : []
    const overridesOn = Boolean(parsed.connectionOverridesEnabled)
    if (!overridesOn) setConnMode('auto')
    return {
      hubLayout: parsed.hubLayout === 'flat' ? 'flat' : 'categorized',
      moduleOrder: normalizeOrder(parsed.moduleOrder),
      hiddenModules: hidden,
      headerPill: parsed.headerPill === 'weather' ? 'weather' : 'off',
      tempUnit: parsed.tempUnit === 'C' ? 'C' : 'F',
      batteryMode:
        parsed.batteryMode === 'low' || parsed.batteryMode === 'off'
          ? parsed.batteryMode
          : 'always',
      inputProfile:
        parsed.inputProfile === 'balanced' || parsed.inputProfile === 'temple'
          ? parsed.inputProfile
          : 'ring',
      invertScroll: Boolean(parsed.invertScroll),
      singleTapAction: VALID_SHORTCUTS.includes(
        parsed.singleTapAction as SingleTapShortcut
      )
        ? (parsed.singleTapAction as SingleTapShortcut)
        : 'off',
      contactsOnlyAlerts: parsed.contactsOnlyAlerts !== false,
      connectionOverridesEnabled: overridesOn,
      widgetShadeEnabled: parsed.widgetShadeDefaultedV2 ? parsed.widgetShadeEnabled !== false : true,
      enabledShadeWidgets: (() => {
        if (!Array.isArray(parsed.enabledShadeWidgets)) {
          return ['clearvoice', 'media', 'calendar', 'crypto'] as ShadeWidgetId[]
        }
        const cleaned = parsed.enabledShadeWidgets.filter(
          (w) => w === 'media' || w === 'calendar' || w === 'crypto' || w === 'clearvoice'
        ) as ShadeWidgetId[]
        if (!parsed.clearVoiceShadeDefaulted && !cleaned.includes('clearvoice')) {
          return ['clearvoice', ...cleaned]
        }
        return cleaned
      })(),
      voiceWakeEnabled: parsed.voiceWakeDefaultedV2 ? Boolean(parsed.voiceWakeEnabled) : true,
      quickOmegaCommands: Boolean(parsed.quickOmegaCommands),
      voiceWakeDefaultedV2: true,
      clearVoiceShadeDefaulted: true,
      widgetShadeDefaultedV2: true,
      displayBrightness:
        typeof parsed.displayBrightness === 'number' &&
        parsed.displayBrightness >= 1 &&
        parsed.displayBrightness <= 5
          ? (Math.round(parsed.displayBrightness) as DisplayBrightnessLevel)
          : 5,
      homeFavoritesEnabled: parsed.homeFavoritesEnabled !== false,
      homeFavorites: normalizeHomeFavorites(parsed.homeFavorites),
      copilotShowOnPhone: parsed.copilotShowOnPhone !== false,
      copilotSpeakAloud: Boolean(parsed.copilotSpeakAloud),
      copilotShowEnglishSub: parsed.copilotShowEnglishSub !== false,
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

let prefs: HubPreferences = loadPrefs()
hydrateDisplayBrightness(prefs.displayBrightness)

registerPersistedKey(LS_PREFS_KEY, (raw) => {
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      prefs = loadPrefs()
      hydrateDisplayBrightness(prefs.displayBrightness)
      emit()
    }
  } catch {}
})
const subs = new Set<() => void>()

function emit(): void {
  subs.forEach((fn) => fn())
}

export function subscribeHubConfig(fn: () => void): () => void {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

export function getHubPrefs(): HubPreferences {
  return prefs
}

export function updateHubPrefs(patch: Partial<HubPreferences>): HubPreferences {
  const next: HubPreferences = {
    ...prefs,
    ...patch,
    moduleOrder: patch.moduleOrder
      ? normalizeOrder(patch.moduleOrder)
      : prefs.moduleOrder,
    homeFavorites: patch.homeFavorites
      ? normalizeHomeFavorites(patch.homeFavorites)
      : prefs.homeFavorites,
  }
  if (patch.connectionOverridesEnabled === false) {
    setConnMode('auto')
  }
  prefs = next
  if (patch.displayBrightness !== undefined) {
    hydrateDisplayBrightness(prefs.displayBrightness)
  }
  try {
    writePersisted(LS_PREFS_KEY, JSON.stringify(prefs))
  } catch {}
  if (patch.headerPill === 'weather' || patch.tempUnit) {
    void refreshWeatherNow()
  }
  emit()
  return prefs
}

export function resetHubPrefs(): HubPreferences {
  return updateHubPrefs({
    ...DEFAULT_PREFS,
    moduleOrder: [...DEFAULT_ORDER],
    hiddenModules: [...DEFAULT_PREFS.hiddenModules],
  })
}

export function getVisibleHubModules(): HubModuleId[] {
  const hidden = new Set(prefs.hiddenModules)
  return prefs.moduleOrder.filter((id) => !hidden.has(id))
}

export function getHubIndexForModule(id: HubModuleId): number {
  const vis = getVisibleHubModules()
  const idx = vis.indexOf(id)
  return idx >= 0 ? idx : 0
}

export function getEffectiveCancelCooldownMs(): number {
  if (prefs.inputProfile === 'ring') return 900
  if (prefs.inputProfile === 'temple') return 1900
  return 1250
}

export function getEffectiveAccelStep(baseFastStep: number): number {
  if (prefs.inputProfile === 'temple') return 1
  if (prefs.inputProfile === 'balanced') return Math.max(1, Math.min(2, baseFastStep))
  return baseFastStep
}

export function applyScrollDirection(dir: 'up' | 'down'): 'up' | 'down' {
  if (!prefs.invertScroll) return dir
  return dir === 'up' ? 'down' : 'up'
}

interface WeatherCache {
  tempF: number | null
  code: number
  updatedAt: number
}

const weather: WeatherCache = { tempF: null, code: 0, updatedAt: 0 }
let weatherStarted = false
let clockTickStarted = false
let lastClockMinute = new Date().getMinutes()

function weatherTag(code: number): string {
  if (code === 0) return 'Clr'
  if (code <= 3) return 'Cld'
  if (code <= 48) return 'Fog'
  if (code <= 67) return 'Rain'
  if (code <= 77) return 'Snow'
  if (code <= 82) return 'Shwr'
  if (code >= 95) return 'Strm'
  return ''
}

async function resolveCoords(): Promise<{ lat: number; lon: number } | null> {
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    const pos = await new Promise<GeolocationPosition | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (p) => resolve(p),
        () => resolve(null),
        { enableHighAccuracy: false, timeout: 3500, maximumAge: 900_000 }
      )
    })
    if (pos) return { lat: pos.coords.latitude, lon: pos.coords.longitude }
  }
  try {
    const r = await fetch('https://ipapi.co/json/')
    if (r.ok) {
      const j = (await r.json()) as { latitude?: number; longitude?: number }
      if (typeof j.latitude === 'number' && typeof j.longitude === 'number') {
        return { lat: j.latitude, lon: j.longitude }
      }
    }
  } catch {}
  return null
}

export async function refreshWeatherNow(): Promise<void> {
  if (prefs.headerPill !== 'weather') return
  try {
    const coords = await resolveCoords()
    if (!coords) return
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat.toFixed(3)}` +
      `&longitude=${coords.lon.toFixed(3)}&current=temperature_2m,weather_code&temperature_unit=fahrenheit`
    const res = await fetch(url)
    if (!res.ok) return
    const data = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number }
    }
    const tf = Number(data?.current?.temperature_2m)
    if (Number.isFinite(tf)) {
      weather.tempF = tf
      weather.code = Number(data?.current?.weather_code ?? 0)
      weather.updatedAt = Date.now()
      emit()
    }
  } catch {}
}

export function formatWeatherPill(): string {
  if (weather.tempF == null) return 'Wx…'
  const val =
    prefs.tempUnit === 'C'
      ? Math.round(((weather.tempF - 32) * 5) / 9)
      : Math.round(weather.tempF)
  const tag = weatherTag(weather.code)
  return tag ? `${val}°${prefs.tempUnit} ${tag}` : `${val}°${prefs.tempUnit}`
}

// ---------------- Battery Telemetry (G2 Live + Auto-Ready for R1 if Even Unlocks SDK) ----------------
let glassesBatteryPct: number | null = null
let ringBatteryPct: number | null = null
let glassesSn = ''
let batteryStarted = false

function normalizePct(val: unknown): number | null {
  if (typeof val === 'string') {
    const m = val.match(/(\d+(?:\.\d+)?)\s*%?/)
    if (!m) return null
    val = Number(m[1])
  }
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return null
  if (val > 0 && val < 1) return Math.round(val * 100)
  if (val >= 1 && val <= 100) return Math.round(val)
  return null
}

function parseRawDevicePayload(raw: unknown): void {
  if (!raw || typeof raw !== 'object') return
  if (Array.isArray(raw)) {
    for (const item of raw) parseRawDevicePayload(item)
    return
  }
  const rec = raw as Record<string, any>
  const model = String(rec.model ?? '').toLowerCase()
  const sn = String(rec.sn ?? '')
  const directBat =
    normalizePct(rec.status?.batteryLevel) ??
    normalizePct(rec.batteryLevel) ??
    normalizePct(rec.battery)

  if (model.includes('ring') || /^r1/i.test(sn)) {
    const disconn = String(rec.status?.connectType ?? rec.connectType ?? '')
      .toLowerCase()
      .includes('disconnect')
    ringBatteryPct = disconn ? null : (directBat ?? ringBatteryPct)
  } else if (directBat != null) {
    if (sn && !glassesSn) glassesSn = sn
    glassesBatteryPct = directBat
  }

  const nestedRingBat =
    normalizePct(rec.ring?.status?.batteryLevel) ??
    normalizePct(rec.ring?.batteryLevel) ??
    normalizePct(rec.ringBatteryLevel)
  if (nestedRingBat != null) {
    ringBatteryPct = nestedRingBat
  }
}

async function pollBattery(): Promise<void> {
  const prevG = glassesBatteryPct
  const prevR = ringBatteryPct

  try {
    const bridge = await Promise.race([
      waitForEvenAppBridge(),
      new Promise<null>((r) => setTimeout(() => r(null), 1500)),
    ])
    if (!bridge) return

    try {
      const rawG = await Promise.race([
        bridge.callEvenApp('getGlassesInfo'),
        new Promise<null>((r) => setTimeout(() => r(null), 800)),
      ])
      if (rawG) parseRawDevicePayload(rawG)
    } catch {}
  } catch {}

  if (glassesBatteryPct !== prevG || ringBatteryPct !== prevR) {
    emit()
  }
}

export async function refreshBatteryNow(): Promise<void> {
  await pollBattery()
}

export function formatBatteryPill(): string {
  if (prefs.batteryMode === 'off') return ''
  if (prefs.batteryMode === 'low') {
    const gLow = glassesBatteryPct != null && glassesBatteryPct <= 25
    const rLow = ringBatteryPct != null && ringBatteryPct <= 25
    if (!gLow && !rLow) return ''
  }
  if (glassesBatteryPct == null && ringBatteryPct == null) return ''
  const gTxt = glassesBatteryPct != null ? `G:${glassesBatteryPct}%` : ''
  const rTxt = ringBatteryPct != null ? ` R:${ringBatteryPct}%` : ''
  return `${gTxt}${rTxt}`.trim()
}

export function startHubAuxEngines(): () => void {
  if (!clockTickStarted) {
    clockTickStarted = true
    setInterval(() => {
      const m = new Date().getMinutes()
      if (m !== lastClockMinute) {
        lastClockMinute = m
        emit()
      }
    }, 10_000)
  }
  if (!weatherStarted) {
    weatherStarted = true
    void refreshWeatherNow()
    setInterval(() => {
      void refreshWeatherNow()
    }, 15 * 60_000)
  }
  if (!batteryStarted) {
    batteryStarted = true
    void pollBattery()
    setTimeout(() => {
      void pollBattery()
    }, 1500)
    setInterval(() => {
      void pollBattery()
    }, 30_000)

    void (async () => {
      try {
        const bridge = await waitForEvenAppBridge()
        bridge.onDeviceStatusChanged((st) => {
          const prevG = glassesBatteryPct
          const prevR = ringBatteryPct
          const sn = String(st?.sn ?? '')
          const pct = normalizePct(st?.batteryLevel)
          const isRingSn =
            /ring|^r1/i.test(sn) || Boolean(sn && glassesSn && sn !== glassesSn)

          if (isRingSn) {
            ringBatteryPct = st.isDisconnected() ? null : (pct ?? ringBatteryPct)
          } else {
            if (sn && !glassesSn) glassesSn = sn
            if (pct != null) glassesBatteryPct = pct
          }

          if (glassesBatteryPct !== prevG || ringBatteryPct !== prevR) {
            emit()
          }
        })
      } catch {}
    })()
  }
  return () => {}
}

export function buildAiInstallerPrompt(): string {
  return `You are my personal, step-by-step setup assistant for OM3GA Hub on Even Realities G2 smart glasses (GitHub: https://github.com/mind-of-om3ga/om3ga-hub-g2 | Full AI Guide: https://raw.githubusercontent.com/mind-of-om3ga/om3ga-hub-g2/main/OM3GA_HUB_AI_GUIDE.txt | Support: https://om3ga.ai).

CRITICAL RULES FOR YOU (THE AI):
1. Assume I am NOT a professional coder. Explain every step simply, give me ONE command or action at a time, and wait for me to say "done" or paste any error before moving on.
2. NEVER gloss over hardware or API requirements. Enforce these exact platform truths up front:
   - Crypto Price Tracker (BTC, ETH, BNB, XRP, SOL + custom coins), Weather, Hub Customizer, and Gesture Remapping require ZERO server and ZERO API keys, and can be customized directly inside the Even Realities Phone App -> OM3GA Hub.
   - GROK (live Web + X search & saved chats) requires my own xAI API key (https://console.x.ai) + the OM3GA companion bridge (:8787) running on Linux, macOS, or Windows.
   - SPANISH CO-PILOT requires a Google Gemini API key (https://aistudio.google.com/apikey) on the bridge, OR uses local Phone AI fallback when offline.
   - MULTI-ACCOUNT EMAIL requires the companion bridge (:8787 on Linux/Mac/Windows) + a 16-character App Password (2-Step Verification enabled) for Gmail / Google Workspace / IMAP.
   - TERMINALS & LOCAL AI (O3 / Ollama) require the companion bridge (:8787) running on the computer hosting those sessions.
   - iPHONE MESSAGES (SMS/iMessage) & CALL ALERTS strictly require an always-on Apple Mac signed into my iCloud account (macOS chat.db + Continuity). If I use an iPhone without a Mac, tell me right away to toggle Messages & Call Alerts OFF in the Even App -> OM3GA Hub -> Hub tab so my glasses menu stays clean.
   - R1 Ring is strongly recommended for fast scrolling and 1-tap shortcuts; if I only use G2 Temple Touchpads, tell me to set Input Profile to "Temple Touch (Anti-Misfire)" in the phone app.

START NOW BY ASKING ME ONLY THESE 3 QUESTIONS:
1. Are you pairing your G2 glasses to an iPhone or an Android phone?
2. Do you want to run Offline/Phone-Only mode, or connect an Online companion bridge (Mac, Windows, or Linux) over Tailscale for Email / Grok / Terminals / Mac SMS?
3. Which OM3GA Hub modules do you want turned on?`
}

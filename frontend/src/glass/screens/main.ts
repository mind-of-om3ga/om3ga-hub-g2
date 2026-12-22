import { HOSTED_MODULE_INFO, getHostedGuidance, isHostedUnlinkedModule, type HostedUnlinkedModuleId } from '../../hostedModules'
import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { store } from '../../store'
import { line } from '../theme'
import type { AppSnapshot, AppActions } from '../shared'
import type { TranscriptEvent } from '../../types'
import { startTickerPolling } from '../../xrpTicker'
import { OM3GA_CONFIG, isWithinCancelCooldown } from '../../om3gaConfig'
import {
  refreshO3Status, notifyO3GlassesConnected, getO3Status, getLatestO3Turn,
  isO3Busy, getO3BusySec, getO3Cursor, setO3Cursor,
} from '../../o3Client'
import {
  getLatestSearchTurn, isSearchBusy, getSearchBusyQuery,
  getSearchBusySec, getSearchCursor, setSearchCursor,
} from '../../searchClient'
import {
  getOfflineModelLabel, preloadOfflineModels, isPcOnline,
  getConnModeLabel, getDetailedOverrideLabel, cycleConnMode,
} from '../../offlineEngine'
import {
  HUB_CATEGORIES, applyScrollDirection, getEffectiveAccelStep,
  getHubPrefs, updateHubPrefs, formatWeatherPill, formatBatteryPill,
  refreshBatteryNow, getVisibleHubModules, getHubIndexForModule,
  getHomeFavoriteShortLabel,
  type HubCategoryId, type HubModuleId, type ShadeWidgetId, type HomeFavoriteId,
} from '../../hubConfig'
import {
  getCachedSms, getCachedCalls, isVerifiedContactRecord, normPhoneClient, isGroupChatAddress,
  setActiveSmsRecipient, type SmsItem, type CallItem,
  getLiveCallAlert,
  moveLiveCallOption,
  dismissLiveCallAlert,
  type LiveCallAlertState,
} from '../../smsClient'
import {
  getNavHubMenuLabel, isNavActive, isNavBusy, getNavError, getSavedNavPlaces,
  getRecentNavDests, getActiveNavRoute, formatNavDistance, formatNavSpeed,
  formatNavRemainingShort, formatNavEta, consumePendingGlassesAutoOpen, subscribeDriveNav,
  startDriveNavigation, stopDriveNavigation, recalculateActiveRoute,
} from '../../driveNavClient'
import {
  getCachedNotes, cleanNoteSubject, removeNoteItem, getLatestSpanishResult,
  getCopilotLangMeta, getCopilotLang, getEnabledCopilotLangs, cycleCopilotLang,
  isSpanishBusy, isSpanishUsingPhone, setCustomVoiceIntent, type NoteItem,
} from '../../hubExtrasClient'
import {
  getGrokSessions, getActiveGrokSessionId, setActiveGrokSessionId,
  getActiveGrokSession, getGrokDisplayPages, isGrokBusy, getGrokBusySec,
  getGrokCursor, setGrokCursor, refreshGrokSessions, deleteGrokSession,
  getWiredAiSlots, getActiveAiSlotId, setActiveAiSlotId,
  getActiveAiDisplayName, getAiSlotDisplayName,
  type GrokSessionSummary,
} from '../../grokClient'
import {
  closeActiveEmailAccount, closeActiveEmailMessage, loadEmailAccounts,
  getEmailAccounts, getActiveEmailAccount, getActiveEmailAccountId,
  getEmailInbox, getActiveEmailMessage, isEmailBusy, getEmailBusyLabel,
  getEmailBanner, getEmailCursor, setEmailCursor, openEmailAccountInbox,
  openEmailMessageDetail,
} from '../../emailClient'
import {
  setActiveCalendarEventId, refreshCalendarAgenda, getEventsForRange,
  getCalendarRange, cycleCalendarRange, getActiveCalendarEvent,
  formatEventWindowFull, formatEventDayPrefix, formatEventTimeShort,
  deleteCalendarEvent, getConnectedCalendarNames, type CalendarEvent,
} from '../../calendarClient'
import {
  refreshCryptoPrices, getTrackedCoins, getCoinQuote, formatPriceShort,
  formatPctShort, isCryptoBusy, getAllCatalogCoins, isCryptoSymbolEnabled,
  toggleCryptoSymbol,
} from '../../cryptoClient'
import {
  registerGlassesVoiceBridge, registerActiveViewGetter, getVoiceWakeOverlayModel, getVoiceWakeOverlayState,
  getVoiceWakeHudBanner,
  moveVoiceWakeOption, selectVoiceWakeOption, cancelVoiceWakeArm,
  type VoiceWakeOverlayModel,
  VOICE_COMMANDS_LIST,
} from '../../voiceWakeClient'
import { refreshMediaStatus, getMediaStatus, isMediaBusy, sendMediaAction } from '../../mediaClient'
import { getDictationHudBadge } from '../../audioNotesClient'
import {
  computePortfolioSummary, formatUsdTotal, formatCoinAmount, syncAllPortfolioSources,
} from '../../portfolioClient'
import type { GlassScreen } from 'even-toolkit/glass-screen-router'
import {
  isDisplayOff,
  setDisplayOff,
  getDisplayBrightnessLevel,
  getDisplayTextColor,
  getOwnVoiceDimTextColor,
} from '../../displayState'
import {
  isClearVoiceActive,
  getClearVoiceState,
  getClearVoiceSettings,
  getClearVoiceGateLabel,
  startClearVoice,
  startMovieMode,
  stopClearVoice,
} from '../../clearVoiceClient'
import {
  isCopilotConversationActive,
  getCopilotConversationState,
  startCopilotConversation,
  stopCopilotConversation,
} from '../../copilotConversationClient'

void refreshO3Status
void getOfflineModelLabel
void preloadOfflineModels

startTickerPolling()

const FULL_COLS = 44
type HubView =
  | 'home'
  | 'hub'
  | 'category'
  | 'terminals'
  | 'terminal'
  | 'messages'
  | 'calls'
  | 'notes'
  | 'spanish'
  | 'o3'
  | 'search'
  | 'grok'
  | 'email'
  | 'calendar'
  | 'crypto'
  | 'nav'
  | 'advanced'
  | 'adv-crypto'
  | 'adv-conn'
  | 'voice-commands'

let currentView: HubView = 'home'
const viewHistory: HubView[] = []

function sanitizeForG2Lens(raw: string): string {
  return (raw || '')
    .replace(/ŋ/g, 'n').replace(/Ŋ/g, 'N')
    .replace(/ȟ/g, 'h').replace(/Ȟ/g, 'H')
    .replace(/ǧ/g, 'g').replace(/Ǧ/g, 'G')
    .replace(/č/g, 'ch').replace(/Č/g, 'Ch')
    .replace(/š/g, 'sh').replace(/Š/g, 'Sh')
    .replace(/ž/g, 'zh').replace(/Ž/g, 'Zh')
    .replace(/[ʔ’‘]/g, "'")
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function navigateGlassView(next: HubView): void {
  if (isCopilotConversationActive()) {
    copilotConvScrollOffset = 0
    void stopCopilotConversation()
  }
  if (next !== currentView) {
    if (viewHistory[viewHistory.length - 1] !== currentView) {
      viewHistory.push(currentView)
      if (viewHistory.length > 12) viewHistory.shift()
    }
    currentView = next
  }
}

function goBackGlassView(): void {
  if (shadeOpen) {
    shadeOpen = false
    return
  }
  if (isClearVoiceActive()) {
    void stopClearVoice()
    return
  }
  if (isCopilotConversationActive()) {
    void stopCopilotConversation()
    return
  }
  while (viewHistory.length > 0) {
    const prev = viewHistory.pop()
    if (prev && prev !== currentView) {
      currentView = prev
      return
    }
  }
  if (currentView !== 'home') {
    currentView = 'home'
    return
  }
  if (isNavActive()) {
    currentView = 'nav'
    return
  }
  currentView = 'home'
}
let homeFavIndex = -1
let launchedFromHome = false
let activeCategory: HubCategoryId | null = null
let activeCryptoSymbol: string | null = null
let cryptoPortfolioOpen = false
let activePortfolioAccountId: string | null = null
let voiceCmdsScrollOffset = 0
let voiceCmdsReturnView: 'home' | 'hub' = 'home'
let expandedMsg: ParsedMessage | null = null
let activeThreadContact: string | null = null
let threadReplyArmed = true
let threadScrollOffset = 0
let lastThreadMaxScroll = 0
let lastThreadErrText: string | null = null
let threadErrDismissed = false
let detailScrollOffset = 0

let activeNoteId: string | null = null
let noteActionMode: 'add' | 'back' | 'delete' = 'add'
let spanishScrollOffset = 0
let copilotConvScrollOffset = 0

let lastSwipeAt = 0
let lastSwipeDir: 'up' | 'down' | null = null
let fastStreak = 0

function calcStep(direction: 'up' | 'down', fastStep: number): number {
  const now = Date.now()
  if (direction === lastSwipeDir && now - lastSwipeAt < 280) {
    fastStreak = Math.min(fastStreak + 1, 4)
  } else {
    fastStreak = 0
  }
  lastSwipeAt = now
  lastSwipeDir = direction
  return fastStreak >= 2 ? fastStep : 1
}

function moveWithAccel(
  cur: number,
  direction: 'up' | 'down',
  max: number,
  fastStep = 4
): number {
  const effDir = applyScrollDirection(direction)
  const step = calcStep(effDir, getEffectiveAccelStep(fastStep))
  const delta = effDir === 'up' ? -step : step
  return Math.max(0, Math.min(max, cur + delta))
}

interface SmsThread {
  id: string
  contact: string
  replyAddress: string
  isGroup: boolean
  messages: SmsItem[]
  latest: SmsItem
}

function buildThreads(): SmsThread[] {
  const all = getCachedSms()
  const map = new Map<
    string,
    { id: string; contact: string; replyAddress: string; isGroup: boolean; msgs: SmsItem[] }
  >()
  for (const m of all) {
    const rawSender = (m.sender || '').trim()
    const isGroup = Boolean(m.isGroup || isGroupChatAddress(m.chatGuid) || isGroupChatAddress(m.address))
    const rawAddr = isGroup
      ? (m.chatGuid || m.address || rawSender).trim()
      : (m.address || rawSender).trim()
    if (!isVerifiedContactRecord(rawSender, rawAddr, m.isContact)) continue
    if (isGroup) {
      const guid = (m.chatGuid || m.address || rawSender).trim()
      const groupKey = `grp:${guid}`
      const label = rawSender.startsWith('GRP:') ? rawSender : `GRP: ${rawSender}`
      const existing = map.get(groupKey)
      if (existing) {
        existing.msgs.push(m)
        if (label) existing.contact = label
      } else {
        map.set(groupKey, {
          id: groupKey,
          contact: label,
          replyAddress: guid,
          isGroup: true,
          msgs: [m],
        })
      }
      continue
    }
    const norm = normPhoneClient(rawAddr) || normPhoneClient(rawSender)
    const groupKey = `dm:${norm || rawSender.toLowerCase()}`
    const existing = map.get(groupKey)
    if (existing) {
      existing.msgs.push(m)
      if (rawSender && /[a-zA-Z]/.test(rawSender)) existing.contact = rawSender
      if (m.address && m.address.trim() && !isGroupChatAddress(m.address)) existing.replyAddress = m.address.trim()
    } else {
      map.set(groupKey, {
        id: groupKey,
        contact: rawSender,
        replyAddress: norm ? `+1${norm}` : rawAddr,
        isGroup: false,
        msgs: [m],
      })
    }
  }
  const threads: SmsThread[] = []
  for (const entry of map.values()) {
    const sorted = [...entry.msgs].sort((a, b) => a.ts - b.ts).slice(-50)
    threads.push({
      id: entry.id,
      contact: entry.contact,
      replyAddress: entry.replyAddress,
      isGroup: entry.isGroup,
      messages: sorted,
      latest: sorted[sorted.length - 1]!,
    })
  }
  threads.sort((a, b) => b.latest.ts - a.latest.ts)
  return threads.slice(0, 25)
}

function buildVerifiedCalls(): CallItem[] {
  return getCachedCalls()
    .filter((c) => isVerifiedContactRecord(c.caller, c.address, c.isContact))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 50)
}

function truncate(text: string, maxLen: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLen) return clean
  return maxLen <= 1
    ? clean.slice(0, maxLen)
    : clean.slice(0, maxLen - 1) + '…'
}

function currentClock(): string {
  const now = new Date()
  const mo = now.getMonth() + 1
  const dy = now.getDate()
  let hr = now.getHours()
  const ap = hr >= 12 ? 'P' : 'A'
  hr = hr % 12 || 12
  const mn = String(now.getMinutes()).padStart(2, '0')
  return `${mo}/${dy} ${hr}:${mn}${ap}`
}

function fitHeader(left: string, right: string, width = FULL_COLS): string {
  if (!shadeOpen && !shadeTabArmed && getActiveShadeWidgets().length > 0 && left.startsWith('◆ ')) {
    left = '▾ ' + left.slice(2)
  }
  const cleanRight = right.trim()
  if (!cleanRight) return truncate(left, width)
  const sep = ' · '
  const full = `${left}${sep}${cleanRight}`
  if (full.length <= width) return full
  const roomForLeft = width - sep.length - cleanRight.length
  if (roomForLeft >= 6) {
    return `${truncate(left, roomForLeft)}${sep}${cleanRight}`
  }
  return truncate(full, width)
}

function headerStatus(): string {
  const prefs = getHubPrefs()
  const parts: string[] = []
  if (prefs.headerPill === 'weather') {
    const w = formatWeatherPill()
    if (w) parts.push(w)
  }
  const bat = formatBatteryPill()
  if (bat) parts.push(bat)
  const connDot = isPcOnline() ? '●' : '○'
  parts.push(`${connDot} ${currentClock()}`)
  return parts.join(' · ')
}

function formatShortTime(ts: number): string {
  if (!ts) return ''
  return new Date(ts > 1e12 ? ts : ts * 1000).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function wrapText(text: string, width: number, prefix = ''): string[] {
  const out: string[] = []
  for (const para of (text || '').split('\n')) {
    const words = para.replace(/\s+/g, ' ').trim().split(' ')
    if (words.length === 0 || (words.length === 1 && words.at(0) === '')) {
      continue
    }
    const indent = ' '.repeat(prefix.length)
    let cur = ''
    let isFirst = true
    for (const w of words) {
      const pfx = isFirst ? prefix : indent
      const room = width - pfx.length
      if (cur.length === 0) cur = w.length <= room ? w : w.slice(0, room)
      else if (cur.length + 1 + w.length <= room) cur += ' ' + w
      else {
        out.push(pfx + cur)
        isFirst = false
        cur =
          w.length <= width - indent.length
            ? w
            : w.slice(0, width - indent.length)
      }
    }
    if (cur) out.push((isFirst ? prefix : indent) + cur)
  }
  return out.length > 0 ? out : ['']
}

interface ParsedMessage {
  role: 'user' | 'assistant'
  headline: string
  full: string
}

function parseMessages(transcript: TranscriptEvent[]): ParsedMessage[] {
  const out: ParsedMessage[] = []
  for (const ev of transcript) {
    if (ev.kind !== 'user' && ev.kind !== 'assistant_text') continue
    const raw = (ev.text || '').trim()
    if (!raw) continue
    if (raw.includes('<<<FULL>>>')) {
      const parts = raw.split(/\n?<<<FULL>>>\n?/)
      const headline = (parts.at(0) ?? '').replace(/\s+/g, ' ').trim()
      const full = (parts.at(1) ?? parts.at(0) ?? '').trim()
      if (headline || full) {
        out.push({
          role: ev.kind === 'user' ? 'user' : 'assistant',
          headline: headline || full.split('\n')[0] || full,
          full: full || headline,
        })
      }
    } else {
      const firstLine = (
        raw.split('\n').find((l) => l.trim().length > 0) ?? raw
      ).trim()
      out.push({
        role: ev.kind === 'user' ? 'user' : 'assistant',
        headline: firstLine,
        full: raw,
      })
    }
  }
  return out.slice(-25)
}

function labelForHubModule(id: HubModuleId, termCount: number): string {
  switch (id) {
    case 'o3':
      return 'O3'
    case 'grok':
      return 'AI CHAT'
    case 'terminals':
      return `TERMINALS (${termCount})`
    case 'messages':
      return `MESSAGES (${buildThreads().length})`
    case 'calls':
      return `CALL ALERTS (${buildVerifiedCalls().length})`
    case 'email':
      return 'EMAIL'
    case 'calendar':
      return 'CALENDAR'
    case 'crypto':
      return 'CRYPTO'
    case 'nav':
      return truncate(getNavHubMenuLabel(), 36)
    case 'notes':
      return `NOTES (${getCachedNotes().length})`
    case 'spanish':
      return 'LANGUAGE CO-PILOT'
    case 'status':
      return `STATUS: ${getConnModeLabel()}`
  }
}

let exitHubInFlight = false
function triggerExitOm3gaHub(): void {
  if (exitHubInFlight) return
  exitHubInFlight = true
  shadeOpen = false
  shadeTabArmed = false
  void waitForEvenAppBridge()
    .then((bridge) => bridge.shutDownPageContainer(1))
    .catch(() => {})
    .finally(() => {
      setTimeout(() => {
        exitHubInFlight = false
      }, 600)
    })
}

type RootHubEntry =
  | { kind: 'home' }
  | { kind: 'category'; catId: HubCategoryId; title: string; members: HubModuleId[] }
  | { kind: 'module'; modId: HubModuleId }
  | { kind: 'advanced' }
  | { kind: 'exit' }

function getVisibleCategoryMembers(catId: HubCategoryId): HubModuleId[] {
  const vis = getVisibleHubModules()
  const def = HUB_CATEGORIES.find((c) => c.id === catId)
  if (!def) return []
  const allowed = new Set(def.members)
  // Respect user's custom order within each category
  return vis.filter((m) => allowed.has(m))
}

function buildRootHubEntries(): RootHubEntry[] {
  const prefs = getHubPrefs()
  const vis = getVisibleHubModules()

  if (prefs.hubLayout === 'flat') {
    return [
      { kind: 'home' },
      ...vis.map((modId): RootHubEntry => ({ kind: 'module', modId })),
      { kind: 'exit' },
    ]
  }

  // Categorized Root Menu: HOME above AI, no Settings on glasses (handled on phone)
  const entries: RootHubEntry[] = [{ kind: 'home' }]
  for (const cat of HUB_CATEGORIES) {
    const members = getVisibleCategoryMembers(cat.id)
    if (members.length === 0) continue
    if (members.length === 1) {
      // Auto-bypass 1-item folders so user never wastes a tap
      entries.push({ kind: 'module', modId: members[0]! })
    } else {
      entries.push({ kind: 'category', catId: cat.id, title: cat.title, members })
    }
  }

  // Direct high-frequency top-level launchers (respecting visibility & user relative order)
  const directCandidates = vis.filter((m) => m === 'spanish' || m === 'nav' || m === 'crypto')
  for (const modId of directCandidates) {
    entries.push({ kind: 'module', modId })
  }

  entries.push({ kind: 'exit' })
  return entries
}

function formatCategoryRootLabel(catId: HubCategoryId, title: string): string {
  if (catId === 'comms') {
    const total = buildThreads().length + buildVerifiedCalls().length
    if (total > 0) return `${title} (${total})`
  }
  return title
}

function isSubAppInCategory(modId: HubModuleId): boolean {
  if (launchedFromHome) return false
  const prefs = getHubPrefs()
  if (prefs.hubLayout !== 'categorized' || !activeCategory) return false
  const members = getVisibleCategoryMembers(activeCategory)
  return members.length > 1 && members.includes(modId)
}

function moduleBackLabel(modId: HubModuleId): string {
  if (launchedFromHome || isSubAppInCategory(modId)) return '‹ BACK'
  return '‹ BACK TO OM3GA HUB'
}

function returnFromModule(modId: HubModuleId): { view: HubView; index: number } {
  if (launchedFromHome) {
    launchedFromHome = false
    activeCategory = null
    currentView = 'home'
    homeFavIndex = -1
    return { view: 'home', index: 0 }
  }
  const prefs = getHubPrefs()
  if (prefs.hubLayout === 'categorized' && activeCategory) {
    const members = getVisibleCategoryMembers(activeCategory)
    const mIdx = members.indexOf(modId)
    if (members.length > 1 && mIdx >= 0) {
      currentView = 'category'
      return { view: 'category', index: mIdx + 1 }
    }
  }
  activeCategory = null
  currentView = 'hub'
  const entries = buildRootHubEntries()
  const rIdx = entries.findIndex(
    (e) =>
      (e.kind === 'module' && e.modId === modId) ||
      (e.kind === 'category' && e.members.includes(modId))
  )
  return { view: 'hub', index: rIdx >= 0 ? rIdx : 0 }
}

function openModuleScreen(modId: HubModuleId, termCount: number): number {
  if (modId === 'o3') {
    currentView = 'o3'
    setO3Cursor(0)
    void notifyO3GlassesConnected()
    return 0
  }
  if (modId === 'grok') {
    currentView = 'grok'
    setActiveGrokSessionId(null)
    void refreshGrokSessions()
    return 1
  }
  if (modId === 'terminals') {
    currentView = 'terminals'
    expandedMsg = null
    setActiveSmsRecipient(null)
    return termCount > 0 ? 1 : 0
  }
  if (modId === 'messages') {
    currentView = 'messages'
    activeThreadContact = null
    threadReplyArmed = true
    return 0
  }
  if (modId === 'calls') {
    currentView = 'calls'
    return 0
  }
  if (modId === 'email') {
    currentView = 'email'
    closeActiveEmailAccount()
    void loadEmailAccounts()
    return 1
  }
  if (modId === 'calendar') {
    currentView = 'calendar'
    setActiveCalendarEventId(null)
    void refreshCalendarAgenda(true)
    return getEventsForRange().length > 0 ? 3 : 1
  }
  if (modId === 'crypto') {
    currentView = 'crypto'
    activeCryptoSymbol = null
    void refreshCryptoPrices()
    return getTrackedCoins().length > 0 ? 2 : 1
  }
  if (modId === 'nav') {
    currentView = 'nav'
    return isNavActive() ? 0 : 1
  }
  if (modId === 'notes') {
    currentView = 'notes'
    activeNoteId = null
    noteActionMode = 'add'
    return 1
  }
  if (modId === 'spanish') {
    currentView = 'spanish'
    spanishScrollOffset = 0
    return 2
  }
  if (modId === 'status') {
    void refreshBatteryNow()
  }
  return 0
}

function renderHubMenu(highlightedIndex: number, termCount: number) {
  const entries = buildRootHubEntries()
  const idx = Math.max(0, Math.min(highlightedIndex, entries.length - 1))
  const displayRows = [
    ...entries.map((entry, i) => {
      const sel = i === idx
      if (entry.kind === 'home') {
        return sel ? '[› HOME]' : ' › HOME'
      }
      if (entry.kind === 'category') {
        const lbl = formatCategoryRootLabel(entry.catId, entry.title)
        return sel ? `[▸ ${lbl}]` : ` ▸ ${lbl}`
      }
      if (entry.kind === 'advanced') {
        return sel ? '[› SETTINGS]' : ' › SETTINGS'
      }
      if (entry.kind === 'exit') {
        return sel ? '[› EXIT]' : ' › EXIT'
      }
      const lbl = labelForHubModule(entry.modId, termCount)
      return sel ? `[› ${lbl}]` : ` › ${lbl}`
    }),
    `  v${OM3GA_CONFIG.version}`,
  ]
  let start = 0
  if (displayRows.length > 8) {
    if (idx === entries.length - 1) {
      start = displayRows.length - 8
    } else if (idx >= 7) {
      start = idx - 6
    }
  }
  const visible = displayRows.slice(start, start + 8)
  const hubHeader = fitHeader(OM3GA_CONFIG.hubTitle, headerStatus())
  const lines = [
    line(hubHeader),
    ...visible.map((row) => line(row)),
  ]
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: choose · 2tap: open', 'meta'))
  return { lines }
}

function renderCategoryView(highlightedIndex: number, termCount: number) {
  if (!activeCategory) return renderHubMenu(0, termCount)
  const catDef = HUB_CATEGORIES.find((c) => c.id === activeCategory)
  const members = getVisibleCategoryMembers(activeCategory)
  if (!catDef || members.length === 0) {
    currentView = 'hub'
    activeCategory = null
    return renderHubMenu(0, termCount)
  }

  const total = members.length + 1
  const idx = Math.max(0, Math.min(highlightedIndex, total - 1))
  const hdr = fitHeader(`◆ ${catDef.title}`, headerStatus())
  const lines = [line(hdr)]

  for (let i = 0; i < Math.min(8, total); i++) {
    const sel = i === idx
    if (i === 0) {
      lines.push(line(sel ? '[‹ BACK TO OM3GA HUB]' : ' ‹ BACK TO OM3GA HUB'))
    } else {
      const modId = members[i - 1]!
      const lbl = truncate(`› ${labelForHubModule(modId, termCount)}`, sel ? 39 : 41)
      lines.push(line(sel ? `[${lbl}]` : ` ${lbl}`))
    }
  }

  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: choose · 2tap: open/back', 'meta'))
  return { lines }
}

function renderNotesList(notes: NoteItem[], highlightedIndex: number) {
  const totalItems = notes.length + 2
  const idx = Math.max(0, Math.min(highlightedIndex, totalItems - 1))
  const VISIBLE_ROWS = 8
  const startRow = idx >= VISIBLE_ROWS ? idx - VISIBLE_ROWS + 1 : 0
  const hdr = fitHeader(`◆ NOTES (${notes.length})`, headerStatus())
  const lines = [line(hdr)]
  for (let r = 0; r < VISIBLE_ROWS; r++) {
    const itemIdx = startRow + r
    if (itemIdx >= totalItems) break
    const isSel = itemIdx === idx
    if (itemIdx === 0) {
      const b = moduleBackLabel('notes')
      lines.push(line(isSel ? `[${b}]` : ` ${b}`))
    } else if (itemIdx === 1) {
      lines.push(line(isSel ? '[+ NEW VOICE NOTE]' : ' + NEW VOICE NOTE'))
    } else {
      const n = notes.at(itemIdx - 2)!
      const cs = cleanNoteSubject(n.subject)
      const label = truncate(`• Subject: ${cs}`, isSel ? 39 : 41)
      lines.push(line(isSel ? `[${label}]` : ` ${label}`))
    }
  }
  if (notes.length === 0) {
    lines.push(line('  No voice notes saved yet'))
  }
  lines.push(line('swipe: scroll · 2tap: open/new/back', 'meta'))
  return { lines }
}

function renderNoteDetail(note: NoteItem) {
  const wrapped = wrapText(note.body, FULL_COLS, '│ ')
  const VISIBLE = 6
  const maxOff = Math.max(0, wrapped.length - VISIBLE)
  const clamped = Math.max(0, Math.min(detailScrollOffset, maxOff))
  const visible = wrapped.slice(clamped, clamped + VISIBLE)
  const actionBar =
    noteActionMode === 'back'
      ? '[‹ 2TAP: BACK TO NOTES] · down: +add'
      : noteActionMode === 'add'
        ? '[+ 2TAP: ADD TO NOTE] · up:back dn:del'
        : '[✕ 2TAP: DELETE NOTE] · swipe up: +add'
  const subj = truncate(cleanNoteSubject(note.subject), 24)
  const hdr = fitHeader(`◆ ${subj}`, currentClock())
  const lines = [
    line(hdr),
    line(actionBar),
    ...visible.map((l) => line(l)),
  ]
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: back/add/scroll/del · 2tap: ok', 'meta'))
  return { lines }
}

function renderHostedUnlinkedView(modId: HostedUnlinkedModuleId) {
  const info = HOSTED_MODULE_INFO[modId]
  const g = getHostedGuidance()
  const hdr = fitHeader(`◆ ${info.glassesHeader} · ${g.glassesTag}`, headerStatus())
  const lines = [
    line(hdr),
    line(`[${moduleBackLabel(modId)}]`),
    ...info.glassesBody.map((txt) => line(txt)),
    line('  ─────────────────────────────'),
    ...g.glassesFooterLines.map((txt) => line(txt)),
    line(isSubAppInCategory(modId) || launchedFromHome ? 'tap: back' : 'tap: back to OM3GA HUB', 'meta'),
  ]
  return { lines }
}

function renderTerminalsList(snapshot: AppSnapshot, highlightedIndex: number) {
  const sessions = snapshot.sessions
  const totalItems = sessions.length + 1
  const idx = Math.max(0, Math.min(highlightedIndex, totalItems - 1))
  const VISIBLE_ROWS = 8
  const startRow = idx >= VISIBLE_ROWS ? idx - VISIBLE_ROWS + 1 : 0
  const hdr = fitHeader(`◆ TERMINALS (${sessions.length})`, headerStatus())
  const lines = [line(hdr)]
  for (let r = 0; r < VISIBLE_ROWS; r++) {
    const itemIdx = startRow + r
    if (itemIdx >= totalItems) break
    const isSel = itemIdx === idx
    if (itemIdx === 0) {
      const b = moduleBackLabel('terminals')
      lines.push(line(isSel ? `[${b}]` : ` ${b}`))
    } else {
      const s = sessions.at(itemIdx - 1)!
      const dot = s.busy ? '◐' : '›'
      const label = truncate(`${dot} ${s.title}`, isSel ? 39 : 41)
      lines.push(line(isSel ? `[${label}]` : ` ${label}`))
    }
  }
  if (sessions.length === 0) {
    lines.push(line('  No active terminals discovered'))
  }
  lines.push(line('swipe: choose · 2tap: open terminal', 'meta'))
  return { lines }
}

function buildCopilotBodyLines(): string[] {
  const res = getLatestSpanishResult()
  const meta = getCopilotLangMeta(res?.lang ?? getCopilotLang())
  if (!res) return []
  const safe = (t: string) => t
  if (res.mode === 'them') {
    return [
      ...wrapText(safe(res.english), FULL_COLS, 'EN: '),
      ...(res.replies[0] ? wrapText(safe(res.replies[0]), FULL_COLS, '1› ') : []),
      ...(res.replies[1] ? wrapText(safe(res.replies[1]), FULL_COLS, '2› ') : []),
    ]
  }
  return [
    ...wrapText(safe(res.spanishPhrase), FULL_COLS, `${meta.short}: `),
    ...(res.pronunciation ? wrapText(safe(res.pronunciation), FULL_COLS, 'SAY: ') : []),
  ]
}

function renderSpanishView(highlightedIndex: number) {
  const enabledLangs = getEnabledCopilotLangs()
  const activeId = getCopilotLang()
  const meta = getCopilotLangMeta(activeId)
  const langLabel =
    enabledLangs.length > 1
      ? `◈ Language: ${meta.name} (tap to change)`
      : `◈ Language: ${meta.name}`

  const actions = [
    '‹ BACK TO OM3GA HUB',
    langLabel,
    `› LISTEN (${meta.upper} -> EN)`,
    `› HOW DO I SAY... (EN -> ${meta.short})`,
  ]
  const idx = Math.max(0, Math.min(highlightedIndex, actions.length - 1))
  const hdr = fitHeader(`◆ CO-PILOT · ${meta.short}`, headerStatus())
  const lines = [
    line(hdr),
    ...actions.map((lbl, i) => line(i === idx ? `[${lbl}]` : ` ${lbl}`)),
  ]

  if (isSpanishBusy()) {
    lines.push(
      line(
        isSpanishUsingPhone()
          ? `◐ Translating ${meta.name} on iPhone…`
          : `◐ Translating ${meta.name} w/ Gemini…`
      )
    )
  } else {
    const bodyLines = buildCopilotBodyLines()
    if (bodyLines.length === 0) {
      lines.push(line(`  Ready: listen to ${meta.name} or ask in EN`))
    } else {
      const maxStart = Math.max(0, bodyLines.length - 4)
      const start = Math.max(0, Math.min(spanishScrollOffset, maxStart))
      for (const bl of bodyLines.slice(start, start + 4)) {
        lines.push(line(bl))
      }
    }
  }

  while (lines.length < 9) lines.push(line(''))
  const bodyTotal = buildCopilotBodyLines().length
  const moreBelow = Math.max(0, bodyTotal - (spanishScrollOffset + 4))
  const footer =
    moreBelow > 0
      ? `▼ +${moreBelow} lines · swipe: scroll · 2tap: select`
      : 'swipe: choose · 2tap: switch/speak'
  lines.push(line(footer, 'meta'))
  return { lines }
}

function renderHeadlineList(
  messages: ParsedMessage[],
  highlightedIndex: number,
  busy: boolean,
  termTitle: string
) {
  const reversed = [...messages].reverse()
  const totalItems = reversed.length + 2
  const idx = Math.max(0, Math.min(highlightedIndex, totalItems - 1))
  const VISIBLE_ROWS = 8
  const startRow = idx >= VISIBLE_ROWS ? idx - VISIBLE_ROWS + 1 : 0
  const shortT = truncate(termTitle || 'FBO', 18)
  const statusPrefix = busy
    ? `◐ ${shortT}`
    : `◆ ${shortT} (${messages.length})`
  const hdr = fitHeader(statusPrefix, headerStatus())
  const lines = [line(hdr)]
  for (let r = 0; r < VISIBLE_ROWS; r++) {
    const itemIdx = startRow + r
    if (itemIdx >= totalItems) break
    const isSel = itemIdx === idx
    if (itemIdx === 0) {
      lines.push(line(isSel ? '[‹ ALL TERMINALS]' : ' ‹ ALL TERMINALS'))
    } else if (itemIdx === 1) {
      lines.push(line(isSel ? '[› 2TAP TO TALK]' : ' › 2TAP TO TALK'))
    } else {
      const msg = reversed.at(itemIdx - 2)!
      const label = truncate(
        (msg.role === 'user' ? '> ' : '│ ') + msg.headline,
        isSel ? 39 : 41
      )
      lines.push(line(isSel ? `[${label}]` : ` ${label}`))
    }
  }
  lines.push(line('swipe: scroll · 2tap: open/talk/back', 'meta'))
  return { lines }
}

function renderSmsThreads(threads: SmsThread[], highlightedIndex: number) {
  const totalItems = threads.length + 1
  const idx = Math.max(0, Math.min(highlightedIndex, totalItems - 1))
  const VISIBLE_ROWS = 8
  const startRow = idx >= VISIBLE_ROWS ? idx - VISIBLE_ROWS + 1 : 0
  const hdr = fitHeader(`◆ MESSAGES (${threads.length})`, headerStatus())
  const lines = [line(hdr)]
  for (let r = 0; r < VISIBLE_ROWS; r++) {
    const itemIdx = startRow + r
    if (itemIdx >= totalItems) break
    const isSel = itemIdx === idx
    if (itemIdx === 0) {
      const b = moduleBackLabel('messages')
      lines.push(line(isSel ? `[${b}]` : ` ${b}`))
    } else {
      const t = threads.at(itemIdx - 1)!
      const who =
        t.latest.direction === 'out'
          ? 'You'
          : (t.isGroup && t.latest.fromName ? t.latest.fromName : '')
      const prefix = who ? `${t.contact} (${who}): ` : `${t.contact}: `
      const label = truncate(prefix + t.latest.body, isSel ? 39 : 41)
      lines.push(line(isSel ? `[${label}]` : ` ${label}`))
    }
  }
  if (threads.length === 0) {
    lines.push(line('  No contact messages yet'))
  }
  lines.push(line('swipe: scroll · 2tap: open/back', 'meta'))
  return { lines }
}

function renderConversationThread(thread: SmsThread, errMsg?: string | null) {
  if (errMsg && errMsg !== lastThreadErrText) {
    lastThreadErrText = errMsg
    threadErrDismissed = false
  } else if (!errMsg) {
    lastThreadErrText = null
    threadErrDismissed = false
  }

  const allWrapped: string[] = []
  for (const m of thread.messages) {
    const pfx =
      m.direction === 'out'
        ? 'YOU: '
        : (thread.isGroup && m.fromName ? `│ ${m.fromName}: ` : '│ ')
    allWrapped.push(...wrapText(m.body, FULL_COLS, pfx))
  }
  const VISIBLE = 7
  const maxScroll = Math.max(0, allWrapped.length - VISIBLE)
  lastThreadMaxScroll = maxScroll
  if (threadScrollOffset > maxScroll) threadScrollOffset = maxScroll
  if (threadScrollOffset < 0) threadScrollOffset = 0
  const start = Math.max(0, allWrapped.length - VISIBLE - threadScrollOffset)
  const visible = allWrapped.slice(start, start + VISIBLE)

  const posTag =
    maxScroll > 0
      ? ` ${start + 1}-${Math.min(allWrapped.length, start + VISIBLE)}/${allWrapped.length}`
      : ''

  const showErr = errMsg && !threadErrDismissed ? errMsg : null
  const actionBar = showErr
    ? `⚠ ${truncate(showErr, FULL_COLS - 2)}`
    : threadScrollOffset > 0
      ? `[‹ 2TAP: GO BACK] · ↑↓${posTag}`
      : threadReplyArmed
        ? `[2TAP: VOICE REPLY] · ↑ ${maxScroll > 0 ? 'history' : 'back'}`
        : `[‹ 2TAP: GO BACK] · ↓ reply`

  const hdr = fitHeader(
    `◆ ${truncate(thread.contact.toUpperCase(), 14)} (${thread.messages.length})`,
    headerStatus()
  )
  const lines = [
    line(hdr),
    line(actionBar),
    ...visible.map((l) => line(l)),
  ]
  return { lines }
}

function renderVoiceCommandsView() {
  const VISIBLE_ROWS = 8
  const total = VOICE_COMMANDS_LIST.length
  const maxScroll = Math.max(0, total - VISIBLE_ROWS)
  const start = Math.max(0, Math.min(voiceCmdsScrollOffset, maxScroll))
  const end = Math.min(total, start + VISIBLE_ROWS)
  const hdr = fitHeader(`◆ VOICE CMDS (${start + 1}-${end}/${total})`, headerStatus())
  const lines = [line(hdr)]
  for (let i = start; i < end; i++) {
    const raw = VOICE_COMMANDS_LIST[i] ?? ''
    const isHdr = raw.startsWith('──')
    lines.push(line(truncate(isHdr ? raw : ` ${raw}`, 43), isHdr ? 'meta' : undefined))
  }
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: scroll · 2tap: back', 'meta'))
  return { lines }
}

function renderCallsList(calls: CallItem[], highlightedIndex: number) {
  const totalItems = calls.length + 1
  const idx = Math.max(0, Math.min(highlightedIndex, totalItems - 1))
  const VISIBLE_ROWS = 8
  const startRow = idx >= VISIBLE_ROWS ? idx - VISIBLE_ROWS + 1 : 0
  const hdr = fitHeader(`◆ CALLS (${calls.length})`, headerStatus())
  const lines = [line(hdr)]
  for (let r = 0; r < VISIBLE_ROWS; r++) {
    const itemIdx = startRow + r
    if (itemIdx >= totalItems) break
    const isSel = itemIdx === idx
    if (itemIdx === 0) {
      const b = moduleBackLabel('calls')
      lines.push(line(isSel ? `[${b}]` : ` ${b}`))
    } else {
      const c = calls.at(itemIdx - 1)!
      const tag = c.status ? ` (${c.status})` : ''
      const tm = formatShortTime(c.ts)
      const label = truncate(
        `${c.caller}${tag}${tm ? ' · ' + tm : ''}`,
        isSel ? 39 : 41
      )
      lines.push(line(isSel ? `[${label}]` : ` ${label}`))
    }
  }
  if (calls.length === 0) {
    lines.push(line('  No calls from saved contacts'))
  }
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: scroll · 2tap: SMS reply/back', 'meta'))
  return { lines }
}

let shadeTabArmed = false
let shadeOpen = false
let activeShadeWidgetIdx = 0
let shadeRowIdx = 0

registerGlassesVoiceBridge((cmd) => {
  shadeTabArmed = false
  if (cmd.screen === 'open-widgets') {
    if (getActiveShadeWidgets().length === 0) return
    shadeOpen = true
    shadeRowIdx = getActiveShadeWidgets().length > 1 ? 1 : 0
    void refreshMediaStatus()
    return
  }
  if (cmd.screen === 'close-widgets') {
    shadeOpen = false
    return
  }
  if (cmd.screen === 'clear-voice-start') {
    if (isCopilotConversationActive()) void stopCopilotConversation()
    shadeOpen = false
    void startClearVoice()
    return
  }
  if (cmd.screen === 'movie-mode-start') {
    if (isCopilotConversationActive()) void stopCopilotConversation()
    shadeOpen = false
    void startMovieMode()
    return
  }
  if (cmd.screen === 'clear-voice-stop') {
    void stopClearVoice()
    return
  }
  if (cmd.screen === 'copilot-conv-start') {
    shadeOpen = false
    void startCopilotConversation()
    return
  }
  if (cmd.screen === 'copilot-conv-stop') {
    if (isCopilotConversationActive()) {
      copilotConvScrollOffset = 0
      void stopCopilotConversation()
    } else if (currentView === 'spanish') {
      goBackGlassView()
    }
    return
  }
  shadeOpen = false
  if (cmd.screen === 'back') {
    goBackGlassView()
    return
  }
  if (cmd.screen === 'home') {
    activeCategory = null
    navigateGlassView('home')
    return
  }
  if (cmd.screen === 'hub') {
    activeCategory = null
    navigateGlassView('hub')
    return
  }
  if (cmd.screen === 'exit-hub') {
    if (isClearVoiceActive()) void stopClearVoice()
    if (isCopilotConversationActive()) void stopCopilotConversation()
    triggerExitOm3gaHub()
    return
  }
  if (cmd.screen === 'voice-commands') {
    voiceCmdsReturnView = currentView === 'hub' ? 'hub' : 'home'
    voiceCmdsScrollOffset = 0
    navigateGlassView('voice-commands')
    return
  }
  if (cmd.screen === 'messages') {
    navigateGlassView('messages')
    activeThreadContact = cmd.contact ?? null
    threadReplyArmed = true
    threadScrollOffset = 0
    return
  }
  if (cmd.screen === 'search') {
    setSearchCursor(0)
    navigateGlassView('search')
    return
  }
  navigateGlassView(cmd.screen)
})

registerActiveViewGetter(() => currentView)

function getActiveShadeWidgets(): ShadeWidgetId[] {
  const prefs = getHubPrefs()
  if (!prefs.widgetShadeEnabled) return []
  return prefs.enabledShadeWidgets.filter(
    (w) => w === 'media' || w === 'calendar' || w === 'crypto' || w === 'clearvoice'
  )
}

function isAtTopRow(highlightedIndex: number): boolean {
  if (currentView === 'home') return false
  if (currentView === 'voice-commands') return voiceCmdsScrollOffset <= 0
  if (currentView === 'o3') return getO3Cursor() <= 0
  if (currentView === 'search') return getSearchCursor() <= 0
  if (currentView === 'grok') {
    return getActiveGrokSessionId() || isGrokBusy()
      ? getGrokCursor() <= 0
      : highlightedIndex <= 0
  }
  if (currentView === 'email') {
    return getActiveEmailMessage() && getActiveEmailAccountId()
      ? getEmailCursor() <= 0
      : highlightedIndex <= 0
  }
  if (currentView === 'messages') {
    return activeThreadContact
      ? !threadReplyArmed && threadScrollOffset >= lastThreadMaxScroll
      : highlightedIndex <= 0
  }
  if (currentView === 'notes') {
    return activeNoteId
      ? noteActionMode === 'back' && detailScrollOffset <= 0
      : highlightedIndex <= 0
  }
  if (currentView === 'spanish') {
    return highlightedIndex <= 0 && spanishScrollOffset <= 0
  }
  if (currentView === 'crypto') {
    return activeCryptoSymbol ? false : highlightedIndex <= 0
  }
  if (currentView === 'terminal' && expandedMsg) {
    return detailScrollOffset <= 0
  }
  return highlightedIndex <= 0
}

interface ShadeRowItem {
  label: string
  kind:
    | 'cycle-widget'
    | 'media-play'
    | 'media-next'
    | 'media-prev'
    | 'media-vol-up'
    | 'media-vol-down'
    | 'cal-event'
    | 'cal-open'
    | 'crypto-refresh'
    | 'crypto-open'
    | 'cv-start'
    | 'roll-up'
  eventId?: string
}

function buildShadeModel(widgets: ShadeWidgetId[]): {
  headerLeft: string
  infoLines: string[]
  items: ShadeRowItem[]
} {
  const safeIdx = ((activeShadeWidgetIdx % widgets.length) + widgets.length) % widgets.length
  const wid = widgets[safeIdx]!
  const multi = widgets.length > 1
  const posTag = `(${safeIdx + 1}/${widgets.length})`
  const items: ShadeRowItem[] = []

  if (wid === 'clearvoice') {
    const cvSet = getClearVoiceSettings()
    const headerLeft = cvSet.clearView ? '▾ CLEAR VOICE · VIEW' : '▾ CLEAR VOICE'
    const infoLines = [
      cvSet.clearView
        ? '  Bottom-half captions (Clear View)'
        : '  Live captions for closest speaker',
    ]
    if (multi) {
      items.push({ label: `◂ CLEAR VOICE ${posTag} · 2TAP NEXT ▸`, kind: 'cycle-widget' })
    }
    items.push(
      { label: '› START CLEAR VOICE', kind: 'cv-start' },
      { label: '(▴ CLOSE WIDGET)', kind: 'roll-up' }
    )
    return { headerLeft, infoLines, items }
  }

  if (wid === 'media') {
    const ms = getMediaStatus()
    const volPart = ms.muted
      ? 'MUTED'
      : ms.volumePct != null
        ? `${ms.volumePct}%`
        : ''
    const headerLeft = isMediaBusy()
      ? '◐ MEDIA'
      : volPart
        ? `▾ MEDIA · ${volPart}`
        : '▾ MEDIA'
    const isIdle =
      !ms.playing &&
      (!ms.title ||
        ms.title.startsWith('No active') ||
        ms.title.startsWith('Tap Refresh') ||
        ms.title === 'Ready')
    const trackLine = isIdle
      ? '  Paused / Idle'
      : `${ms.playing ? '▶' : '⏸'} ${[ms.title, ms.artist].filter(Boolean).join(' — ')}`
    const infoLines = [truncate(trackLine, FULL_COLS)]

    if (multi) {
      items.push({ label: `◂ MEDIA ${posTag} · 2TAP NEXT ▸`, kind: 'cycle-widget' })
    }
    items.push(
      { label: ms.playing ? '⏸ PAUSE' : '▶ PLAY', kind: 'media-play' },
      { label: '⏭ NEXT TRACK', kind: 'media-next' },
      { label: '⏮ PREVIOUS TRACK', kind: 'media-prev' },
      { label: '🔊 VOLUME +10%', kind: 'media-vol-up' },
      { label: '🔉 VOLUME -10%', kind: 'media-vol-down' },
      { label: '(▴ CLOSE WIDGET)', kind: 'roll-up' }
    )
    return { headerLeft, infoLines, items }
  }

  if (wid === 'calendar') {
    const evs = getEventsForRange()
    const headerLeft = `▾ CALENDAR (${evs.length})`
    const infoLines =
      evs.length === 0
        ? ['  No upcoming events in current range']
        : []
    if (multi) {
      items.push({ label: `◂ CALENDAR ${posTag} · 2TAP NEXT ▸`, kind: 'cycle-widget' })
    }
    for (const ev of evs.slice(0, 4)) {
      items.push({
        label: `• ${truncate(ev.title, 35)}`,
        kind: 'cal-event',
        eventId: ev.id,
      })
    }
    items.push(
      { label: '› OPEN FULL CALENDAR', kind: 'cal-open' },
      { label: '(▴ CLOSE WIDGET)', kind: 'roll-up' }
    )
    return { headerLeft, infoLines, items }
  }

  const coins = getTrackedCoins().slice(0, 3)
  const headerLeft = '▾ CRYPTO WATCH'
  const infoLines =
    coins.length > 0
      ? coins.map((c) => {
          const q = getCoinQuote(c.symbol)
          const p = formatPriceShort(q?.price)
          const pct = formatPctShort(q?.pct24h)
          return truncate(`  ${c.symbol}: ${p}${pct ? ' (' + pct + ')' : ''}`, FULL_COLS)
        })
      : ['  No tracked coins enabled']
  if (multi) {
    items.push({ label: `◂ CRYPTO ${posTag} · 2TAP NEXT ▸`, kind: 'cycle-widget' })
  }
  items.push(
    { label: '↻ REFRESH PRICES', kind: 'crypto-refresh' },
    { label: '› OPEN FULL CRYPTO', kind: 'crypto-open' },
    { label: '(▴ CLOSE WIDGET)', kind: 'roll-up' }
  )
  return { headerLeft, infoLines, items }
}

function centerHudLine(text: string): string {
  const clipped = truncate(text, FULL_COLS)
  const pad = Math.max(0, Math.floor((FULL_COLS - clipped.length) / 2))
  return ' '.repeat(pad) + clipped
}

const FIRST_RUN_ACK_KEY = 'om3ga_first_run_ack'
let firstRunDismissed = (() => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(FIRST_RUN_ACK_KEY) === '1'
  } catch {
    return false
  }
})()

function shouldShowFirstRunWelcome(): boolean {
  return !store.getState().backendUrl && !firstRunDismissed
}

function dismissFirstRunWelcome(): void {
  firstRunDismissed = true
  try {
    localStorage.setItem(FIRST_RUN_ACK_KEY, '1')
  } catch {}
}

function renderFirstRunWelcome() {
  return {
    lines: [
      line(fitHeader('◆ OM3GA HUB', currentClock())),
      line(' '),
      line('  Welcome to OM3GA HUB!'),
      line('  Open the Even app on your phone'),
      line('  to connect your backend server.'),
      line(' '),
      line('  Offline tools (Clock, Crypto,'),
      line('  Calendar, Notes) work right now.'),
      line(centerHudLine('[✓ Continue to Home]')),
      line('tap: continue · 2tap: exit', 'meta'),
    ],
  }
}

function formatCallAlertTime(ts: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  let hr = d.getHours()
  const ap = hr >= 12 ? 'P' : 'A'
  hr = hr % 12 || 12
  const mn = String(d.getMinutes()).padStart(2, '0')
  return `${hr}:${mn}${ap}`
}

function renderLiveCallAlertOverlay(alert: LiveCallAlertState) {
  const st = (alert.call.status || '').toLowerCase()
  const isRinging = st === 'ringing' || st === 'incoming'
  const title = isRinging ? '◆ INCOMING CALL ◆' : '◆ MISSED CALL ◆'
  const tm = formatCallAlertTime(alert.call.ts)
  const sub = isRinging
    ? 'Ringing on phone...'
    : `${alert.call.status || 'Missed'}${tm ? ' · ' + tm : ''}`
  const p0 = alert.selectedOption === 0 ? '[✓ Dismiss]' : ' ✓ Dismiss '
  const p1 = alert.selectedOption === 1 ? '[↩ Quick SMS]' : ' ↩ Quick SMS '
  return {
    lines: [
      line(fitHeader('◆ CALL ALERT', currentClock())),
      line(' '),
      line(centerHudLine(title)),
      line(' '),
      line(centerHudLine(truncate(alert.call.caller, 38))),
      line(centerHudLine(truncate(sub, 38)), 'meta'),
      line(' '),
      line(centerHudLine(`${p0}   ${p1}`)),
      line(' '),
      line('swipe: choose · 2tap: select', 'meta'),
    ],
  }
}

function renderVoiceWakeOverlay(model: VoiceWakeOverlayModel) {
  if (model.state === 'confirm-contact') {
    const p0 = model.selectedOption === 0 ? '[✓ Yes]' : ' ✓ Yes '
    const p1 = model.selectedOption === 1 ? '[↻ Retry]' : ' ↻ Retry '
    const p2 = model.selectedOption === 2 ? '[✕ Cancel]' : ' ✕ Cancel '
    return {
      lines: [
        line(' '),
        line(centerHudLine('CONFIRM RECIPIENT')),
        line(' '),
        line(centerHudLine(`Text ${truncate(model.contactName, 32)}?`)),
        line(' '),
        line(' '),
        line(centerHudLine(`${p0}  ${p1}  ${p2}`)),
        line(' '),
        line(' '),
        line('voice or ring/tap: Yes · Retry · Cancel', 'meta'),
      ],
    }
  }

  if (model.state === 'dictate-message') {
    const showBlink = model.blinkOn
    return {
      lines: [
        line(' '),
        line(centerHudLine(`TO: ${truncate(model.contactName.toUpperCase(), 36)}`)),
        line(' '),
        line(centerHudLine('What do you want to say?')),
        line(' '),
        line(showBlink ? centerHudLine('[Listening...]') : ' '),
        line(' '),
        line(' '),
        line(' '),
        line('speak message · "cancel" or back', 'meta'),
      ],
    }
  }

  if (model.state === 'confirm-message') {
    const wrapped = wrapText(`"${model.draftMessage}"`, FULL_COLS, '').slice(0, 4)
    const p0 = model.selectedOption === 0 ? '[✓ Send]' : ' ✓ Send '
    const p1 = model.selectedOption === 1 ? '[↻ Retry]' : ' ↻ Retry '
    const p2 = model.selectedOption === 2 ? '[✕ Cancel]' : ' ✕ Cancel '
    const lines = [
      line(`TEXT -> ${truncate(model.contactName, 34)}`),
      line(' '),
      ...wrapped.map((t) => line(t)),
    ]
    while (lines.length < 7) lines.push(line(' '))
    lines.push(line(centerHudLine(`${p0}  ${p1}  ${p2}`)))
    lines.push(line(' '))
    lines.push(line('voice or ring/tap: Send · Retry · Cancel', 'meta'))
    return { lines }
  }

  if (model.state === 'result') {
    return {
      lines: [
        line(' '),
        line(' '),
        line(' '),
        line(' '),
        line(centerHudLine(model.statusLine)),
        line(' '),
        line(' '),
        line(' '),
        line(' '),
        line(' ', 'meta'),
      ],
    }
  }

  const showText = model.state === 'processing' || model.blinkOn
  const label =
    model.state === 'processing' && model.statusLine
      ? model.statusLine
      : "[I'm listening]"
  const centerLine = showText ? centerHudLine(label) : ' '
  return {
    lines: [
      line(' '),
      line(' '),
      line(' '),
      line(' '),
      line(centerLine),
      line(' '),
      line(' '),
      line(' '),
      line(' '),
      line(' ', 'meta'),
    ],
  }
}

interface ClearVoiceRowSpec {
  id: number
  name: string
  x: number
  y: number
  w: number
  h: number
  content: string
  textColor: number
  isEventCapture?: number
}

function buildFlowingClearVoiceLines(
  entries: Array<{ text: string; ts: number; isSelf: boolean }>
): Array<{ text: string; isSelf: boolean }> {
  const turns: Array<{ text: string; ts: number; isSelf: boolean }> = []
  for (const entry of entries) {
    const last = turns[turns.length - 1]
    if (last && last.isSelf === entry.isSelf && entry.ts - last.ts < 8000) {
      last.text = `${last.text} ${entry.text}`.trim()
      last.ts = entry.ts
    } else {
      turns.push({ text: entry.text, ts: entry.ts, isSelf: entry.isSelf })
    }
  }
  const wrapped: Array<{ text: string; isSelf: boolean }> = []
  for (const turn of turns) {
    for (const seg of wrapText(turn.text, FULL_COLS, '')) {
      wrapped.push({ text: seg, isSelf: turn.isSelf })
    }
  }
  return wrapped
}

interface Om3gaHomeClockTile {
  id: number
  name: string
  x: number
  y: number
  w: number
  h: number
  bytes: Uint8Array
}

interface Om3gaHomeSpec {
  topText: string
  topX: number
  recText: string
  dateText: string
  dateX: number
  statusText: string
  statusX: number
  favText: string
  favX: number
  layoutKey: string
  textColor: number
  clockImageKey: string
  clockTile: Om3gaHomeClockTile
}

let cachedHomeClockKey = ''
let cachedHomeClockTile: Om3gaHomeClockTile | null = null

function dataUrlToBytes(url: string): Uint8Array {
  const b64 = url.split(',')[1] || ''
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function formatHomeTimeParts(now: Date): { digits: string; suffix: string; full: string } {
  let hr = now.getHours()
  const suffix = hr >= 12 ? 'pm' : 'am'
  hr = hr % 12 || 12
  const mn = String(now.getMinutes()).padStart(2, '0')
  const digits = `${hr}:${mn}`
  return { digits, suffix, full: `${digits}${suffix}` }
}

function formatHomeDate(now: Date): string {
  return `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`
}

function getFilledHomeFavorites(): HomeFavoriteId[] {
  const prefs = getHubPrefs()
  if (!prefs.homeFavoritesEnabled) return []
  return (prefs.homeFavorites || []).filter((id): id is HomeFavoriteId => id !== 'none')
}

function estimateG2TextPx(text: string): number {
  let px = 0
  for (const ch of text) {
    if (ch === ' ') px += 5.4
    else if ("ilI:.,!'|".includes(ch)) px += 3.8
    else if ('1/rjt[]()'.includes(ch)) px += 7.0
    else if ('fL'.includes(ch)) px += 8.0
    else if ('MWmw'.includes(ch)) px += 15.8
    else if ('%@'.includes(ch)) px += 14.4
    else if ('AV'.includes(ch)) px += 12.6
    else if (ch >= 'A' && ch <= 'Z') px += 11.4
    else if (ch >= '0' && ch <= '9') px += 11.6
    else px += 9.8
  }
  return Math.max(0, px - 1.5)
}

function centeredX(text: string): number {
  const w = estimateG2TextPx(text)
  return Math.max(0, Math.min(540, Math.round((576 - w) / 2)))
}

function centerHomePxLine(text: string): string {
  const clipped = truncate(text, FULL_COLS)
  const textPx = estimateG2TextPx(clipped)
  const padSpaces = Math.max(0, Math.floor((576 - textPx) / 2 / 5.6))
  return ' '.repeat(padSpaces) + clipped
}

function buildHomeFavoritesParts(): { text: string; baseX: number } {
  const favs = getFilledHomeFavorites()
  if (favs.length === 0) return { text: ' ', baseX: 0 }
  if (homeFavIndex >= favs.length) homeFavIndex = favs.length - 1
  const plainLabels = favs.map((id) => getHomeFavoriteShortLabel(id))
  const parts = plainLabels.map((lbl, i) => (i === homeFavIndex ? `[${lbl}]` : lbl))
  const baseLine = plainLabels.join(' / ')
  const widthSample = baseLine
  return {
    text: parts.join(' / '),
    baseX: centeredX(widthSample),
  }
}

function brightnessMaxByte(level: number): number {
  const vals = [56, 102, 153, 204, 255]
  return vals[Math.max(0, Math.min(4, Math.round(level) - 1))] ?? 255
}

function quantize4LevelGray(ctx: CanvasRenderingContext2D, w: number, h: number, maxVal: number): void {
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const q1 = Math.round(maxVal * 0.35)
  const q2 = Math.round(maxVal * 0.70)
  const t0 = Math.max(24, Math.round(maxVal * 0.16))
  const t1 = Math.round(maxVal * 0.50)
  const t2 = Math.round(maxVal * 0.84)
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i]!
    const out = v < t0 ? 0 : v < t1 ? q1 : v < t2 ? q2 : maxVal
    d[i] = out
    d[i + 1] = out
    d[i + 2] = out
    d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
}

function renderHomeClockTile(
  parts: { digits: string; suffix: string; full: string },
  brightnessLevel: number
): Om3gaHomeClockTile | null {
  const key = `fast1-thin200|${parts.full}|${brightnessLevel}`
  if (key === cachedHomeClockKey && cachedHomeClockTile) {
    return cachedHomeClockTile
  }
  if (typeof document === 'undefined') return null
  try {
    const W = 200
    const H = 68
    const SW = 240
    const scratch = document.createElement('canvas')
    scratch.width = SW
    scratch.height = H
    const sctx = scratch.getContext('2d')
    if (!sctx) return null

    const maxVal = brightnessMaxByte(brightnessLevel)
    const fg = `rgb(${maxVal},${maxVal},${maxVal})`

    sctx.fillStyle = '#000000'
    sctx.fillRect(0, 0, SW, H)
    sctx.fillStyle = fg
    sctx.textAlign = 'left'
    sctx.textBaseline = 'alphabetic'

    let digitPx = 58
    let suffixPx = 26
    const gap = 3
    let digitsW = 0
    let suffixW = 0

    while (digitPx >= 40) {
      sctx.font = `200 ${digitPx}px "Helvetica Neue", -apple-system, BlinkMacSystemFont, "SF Pro Display", Arial, sans-serif`
      digitsW = sctx.measureText(parts.digits).width
      sctx.font = `300 ${suffixPx}px "Helvetica Neue", -apple-system, BlinkMacSystemFont, "SF Pro Display", Arial, sans-serif`
      suffixW = sctx.measureText(parts.suffix).width
      if (digitsW + gap + suffixW <= W - 14) break
      digitPx -= 2
      suffixPx = Math.max(20, Math.round(digitPx * 0.45))
    }

    const drawStartX = 16
    const baselineY = Math.round(H * 0.78)

    sctx.font = `200 ${digitPx}px "Helvetica Neue", -apple-system, BlinkMacSystemFont, "SF Pro Display", Arial, sans-serif`
    sctx.fillText(parts.digits, drawStartX, baselineY)

    sctx.font = `300 ${suffixPx}px "Helvetica Neue", -apple-system, BlinkMacSystemFont, "SF Pro Display", Arial, sans-serif`
    sctx.fillText(parts.suffix, drawStartX + digitsW + gap, baselineY)

    quantize4LevelGray(sctx, SW, H, maxVal)

    // Measure actual lit pixel bounding box so 9:59pm and 10:00pm self-center identically
    const sImg = sctx.getImageData(0, 0, SW, H).data
    let minX = SW
    let maxX = -1
    for (let y = 0; y < H; y++) {
      const rowOff = y * SW * 4
      for (let x = 0; x < SW; x++) {
        if (sImg[rowOff + x * 4]! > 0) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
        }
      }
    }

    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const ctx = c.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, W, H)

    if (maxX >= minX) {
      const inkW = Math.min(W, maxX - minX + 1)
      const dstX = Math.max(0, Math.round((W - inkW) / 2))
      ctx.drawImage(scratch, minX, 0, inkW, H, dstX, 0, inkW, H)
    }

    const tile: Om3gaHomeClockTile = {
      id: 2,
      name: 'home-clock',
      x: 188,
      y: 46,
      w: W,
      h: H,
      bytes: dataUrlToBytes(c.toDataURL('image/png')),
    }
    cachedHomeClockKey = key
    cachedHomeClockTile = tile
    return tile
  } catch {
    return null
  }
}

subscribeDriveNav(() => {
  if (consumePendingGlassesAutoOpen()) {
    setDisplayOff(false)
    if (isClearVoiceActive()) void stopClearVoice()
    shadeOpen = false
    shadeTabArmed = false
    activeCategory = null
    currentView = 'nav'
  }
})

function buildOm3gaHomeSpec(): Om3gaHomeSpec | null {
  if (consumePendingGlassesAutoOpen()) {
    setDisplayOff(false)
    currentView = 'nav'
    shadeOpen = false
    shadeTabArmed = false
    return null
  }
  if (currentView !== 'home') return null
  if (isDisplayOff()) return null
  if (getVoiceWakeOverlayState() !== 'off') return null
  if (isClearVoiceActive()) return null
  if (isCopilotConversationActive()) return null
  if (shadeOpen) return null

  const now = new Date()
  const parts = formatHomeTimeParts(now)
  const dateStr = formatHomeDate(now)
  const bat = formatBatteryPill()
  const conn = isPcOnline() ? 'Online' : 'Offline'
  const statusStr = bat ? `${bat} ${conn}` : conn
  const fav = buildHomeFavoritesParts()

  const bLvl = getDisplayBrightnessLevel()
  const clockTile = renderHomeClockTile(parts, bLvl)
  if (!clockTile) return null

  const recBadge = getDictationHudBadge()
  const topText = homeFavIndex === -2 ? '[Go to Dashboard ›]' : ' Go to Dashboard ›'
  const topX = centeredX('[Go to Dashboard ›]')
  const dateX = centeredX(dateStr.replace(/\d/g, '8'))
  const statusX = centeredX(statusStr.replace(/\d/g, '8').replace(/Offline/g, 'Online'))
  const favX = fav.baseX

  return {
    topText,
    topX,
    recText: recBadge || ' ',
    dateText: dateStr,
    dateX,
    statusText: statusStr,
    statusX,
    favText: fav.text,
    favX,
    layoutKey: `v4-xstable-rec|${topX}|${dateX}|${statusX}|${favX}`,
    textColor: getDisplayTextColor(),
    clockImageKey: `fast1-thin200|${parts.full}|${bLvl}`,
    clockTile,
  }
}

function renderHomeTextFallback() {
  const now = new Date()
  const bat = formatBatteryPill()
  const conn = isPcOnline() ? 'Online' : 'Offline'
  const statusStr = bat ? `${bat} ${conn}` : conn
  const fav = buildHomeFavoritesParts()
  const lines = [
    line(centerHomePxLine(homeFavIndex === -2 ? '[Go to Dashboard ›]' : 'Go to Dashboard ›')),
    line(' '),
    line(centerHomePxLine(formatHomeTimeParts(now).full)),
    line(' '),
    line(centerHomePxLine(formatHomeDate(now))),
    line(centerHomePxLine(statusStr)),
    line(' '),
    ...(fav.text.trim() ? [line(centerHomePxLine(fav.text))] : []),
  ]
  while (lines.length < 10) lines.push(line(' '))
  return { lines }
}

if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__om3gaGetHomeSpec = buildOm3gaHomeSpec
}
interface Om3gaNavMapTile {
  id: number
  name: string
  x: number
  y: number
  w: number
  h: number
  bytes: Uint8Array
}

interface Om3gaNavVisualSpec {
  layoutKey: string
  textColor: number
  topText: string
  subText: string
  bottomText: string
  mapImageKey: string
  mapTiles: Om3gaNavMapTile[]
  fallbackTile?: Om3gaNavMapTile
}

const NAV_MAP_W = 576
const NAV_MAP_H = 144
const NAV_TILE_W = 288
const NAV_MAP_MIN_INTERVAL_MS = 1500
let cachedNavMapPosKey = ''
let cachedNavMapImageKey = ''
let cachedNavMapAt = 0
let cachedNavMapTiles: Om3gaNavMapTile[] | null = null
let cachedNavMapFallbackTile: Om3gaNavMapTile | null = null

function navBrightnessMaxVal(level: number): number {
  const table = [96, 136, 176, 216, 255]
  const idx = Math.max(0, Math.min(4, Math.round(level) - 1))
  return table[idx] ?? 216
}

function quantize4BitGreenGray(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i + 1]!
    const q = v < 18 ? 0 : Math.min(255, Math.round(v / 17) * 17)
    d[i] = q
    d[i + 1] = q
    d[i + 2] = q
    d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
}

function buildNavUrgentAlertText(): string {
  const activeCall = getLiveCallAlert()
  if (activeCall) {
    return truncate(`☎ CALL: ${activeCall.call.caller} · "Omega, answer"`, FULL_COLS)
  }
  const wakeFlash = getVoiceWakeHudBanner()
  if (wakeFlash) {
    return truncate(wakeFlash, FULL_COLS)
  }
  const now = Date.now()
  const latestSms = getCachedSms().find(
    (m) =>
      m.direction !== 'out' &&
      now - m.ts >= 0 &&
      now - m.ts <= 8000 &&
      isVerifiedContactRecord(m.sender, m.address, m.isContact)
  )
  if (latestSms) {
    return truncate(`✉ ${latestSms.sender}: ${latestSms.body}`, FULL_COLS)
  }
  return ''
}

function sliceTileBytes(src: HTMLCanvasElement, sx: number, w: number, h: number): Uint8Array {
  const tc = document.createElement('canvas')
  tc.width = w
  tc.height = h
  const tctx = tc.getContext('2d')
  if (!tctx) return new Uint8Array(0)
  tctx.drawImage(src, sx, 0, w, h, 0, 0, w, h)
  return dataUrlToBytes(tc.toDataURL('image/png'))
}

function scaleCanvasBytes(src: HTMLCanvasElement, dw: number, dh: number): Uint8Array {
  const tc = document.createElement('canvas')
  tc.width = dw
  tc.height = dh
  const tctx = tc.getContext('2d')
  if (!tctx) return new Uint8Array(0)
  tctx.fillStyle = '#000000'
  tctx.fillRect(0, 0, dw, dh)
  tctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, dw, dh)
  quantize4BitGreenGray(tctx, dw, dh)
  return dataUrlToBytes(tc.toDataURL('image/png'))
}

function renderG2NavMapTiles(
  route: NonNullable<ReturnType<typeof getActiveNavRoute>>,
  bLvl: number
): { tiles: Om3gaNavMapTile[]; fallbackTile: Om3gaNavMapTile; imageKey: string } | null {
  const now = Date.now()
  const posLat = route.currentLat ?? route.originLat
  const posLon = route.currentLon ?? route.originLon
  const hdg = route.headingDeg ?? 0
  const posKey = [
    route.destinationLabel,
    route.currentStepIndex,
    Math.round(posLat * 20000),
    Math.round(posLon * 20000),
    Math.round(hdg / 4),
    Math.round(route.distanceToNextMeters / 10),
    bLvl,
  ].join('|')

  if (cachedNavMapTiles && cachedNavMapFallbackTile) {
    if (posKey === cachedNavMapPosKey) {
      return { tiles: cachedNavMapTiles, fallbackTile: cachedNavMapFallbackTile, imageKey: cachedNavMapImageKey }
    }
    if (now - cachedNavMapAt < NAV_MAP_MIN_INTERVAL_MS) {
      return { tiles: cachedNavMapTiles, fallbackTile: cachedNavMapFallbackTile, imageKey: cachedNavMapImageKey }
    }
  }

  try {
    const W = NAV_MAP_W
    const H = NAV_MAP_H
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const ctx = c.getContext('2d')
    if (!ctx) return null

    const maxVal = navBrightnessMaxVal(bLvl)
    const shade = (ratio: number) => {
      const v = Math.max(0, Math.min(255, Math.round(maxVal * ratio)))
      return `rgb(${v},${v},${v})`
    }

    // Pure transparent black background — zero box/corner borders
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, W, H)

    const rad = (hdg * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const mPerLon = 111320 * Math.cos((posLat * Math.PI) / 180)
    const lookAhead = Math.max(180, Math.min(1100, route.distanceToNextMeters * 1.45))
    const lookBack = lookAhead * 0.22
    const rangeSide = lookAhead * 1.45

    const project = (la: number, lo: number) => {
      const east = (lo - posLon) * mPerLon
      const north = (la - posLat) * 111320
      const rx = east * cos - north * sin
      const ry = east * sin + north * cos
      const yNorm = (ry + lookBack) / (lookAhead + lookBack)
      const persp = 1 / (1 + Math.max(0, yNorm) * 0.30)
      return {
        rx,
        ry,
        sx: W / 2 + (rx / rangeSide) * (W * 0.46) * persp,
        sy: H - 10 - yNorm * (H - 18),
      }
    }

    const coords =
      route.routeCoords.length > 0
        ? route.routeCoords
        : [
            [posLat, posLon] as [number, number],
            [route.destLat, route.destLon] as [number, number],
          ]
    const pts = coords.map(([la, lo]) => project(la, lo))

    let closestIdx = 0
    let bestD2 = Infinity
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!
      const d2 = p.rx * p.rx + p.ry * p.ry
      if (d2 < bestD2) {
        bestD2 = d2
        closestIdx = i
      }
    }

    // Traveled road behind vehicle (dim thin line)
    if (closestIdx > 0) {
      ctx.beginPath()
      for (let i = 0; i <= closestIdx; i++) {
        const p = pts[i]!
        if (i === 0) ctx.moveTo(p.sx, p.sy)
        else ctx.lineTo(p.sx, p.sy)
      }
      ctx.strokeStyle = shade(0.30)
      ctx.lineWidth = 2.5
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()
    }

    // Subtle dim junction continuation stubs at upcoming turns
    const upcomingSteps = route.steps.slice(route.currentStepIndex, route.currentStepIndex + 2)
    ctx.strokeStyle = shade(0.36)
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    for (const st of upcomingSteps) {
      const stPt = project(st.lat, st.lon)
      if (stPt.sx < -16 || stPt.sx > W + 16 || stPt.sy < -16 || stPt.sy > H + 16) continue
      let nearI = closestIdx
      let nearD = Infinity
      for (let i = closestIdx; i < pts.length; i++) {
        const dx = pts[i]!.sx - stPt.sx
        const dy = pts[i]!.sy - stPt.sy
        const d = dx * dx + dy * dy
        if (d < nearD) {
          nearD = d
          nearI = i
        }
      }
      if (nearI > 0) {
        const prev = pts[Math.max(0, nearI - 2)]!
        const vx = stPt.sx - prev.sx
        const vy = stPt.sy - prev.sy
        const len = Math.hypot(vx, vy)
        if (len > 3) {
          const ux = vx / len
          const uy = vy / len
          ctx.beginPath()
          ctx.moveTo(stPt.sx, stPt.sy)
          ctx.lineTo(stPt.sx + ux * 24, stPt.sy + uy * 24)
          ctx.stroke()
        }
      }
    }

    // Active route ahead: soft outer casing + bright thick green ribbon
    if (closestIdx < pts.length - 1) {
      ctx.beginPath()
      for (let i = closestIdx; i < pts.length; i++) {
        const p = pts[i]!
        if (i === closestIdx) ctx.moveTo(p.sx, p.sy)
        else ctx.lineTo(p.sx, p.sy)
      }
      ctx.strokeStyle = shade(0.38)
      ctx.lineWidth = 9.5
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()

      ctx.strokeStyle = shade(1.0)
      ctx.lineWidth = 4.5
      ctx.stroke()
    }

    // Upcoming maneuver nodes
    upcomingSteps.forEach((st, idx) => {
      const tp = project(st.lat, st.lon)
      if (tp.sx < -10 || tp.sx > W + 10 || tp.sy < -10 || tp.sy > H + 10) return
      ctx.beginPath()
      ctx.arc(tp.sx, tp.sy, idx === 0 ? 7.5 : 4.5, 0, Math.PI * 2)
      ctx.fillStyle = '#000000'
      ctx.fill()
      ctx.lineWidth = idx === 0 ? 2.5 : 1.8
      ctx.strokeStyle = idx === 0 ? shade(1.0) : shade(0.65)
      ctx.stroke()
      if (idx === 0) {
        ctx.beginPath()
        ctx.arc(tp.sx, tp.sy, 2.5, 0, Math.PI * 2)
        ctx.fillStyle = shade(1.0)
        ctx.fill()
      }
    })

    // Destination bullseye when visible
    const dp = project(route.destLat, route.destLon)
    if (dp.sx >= 6 && dp.sx <= W - 6 && dp.sy >= 6 && dp.sy <= H - 6) {
      ctx.beginPath()
      ctx.arc(dp.sx, dp.sy, 8, 0, Math.PI * 2)
      ctx.strokeStyle = shade(1.0)
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(dp.sx, dp.sy, 3, 0, Math.PI * 2)
      ctx.fillStyle = shade(1.0)
      ctx.fill()
    }

    // Heading-up vehicle chevron
    const car = project(posLat, posLon)
    ctx.save()
    ctx.translate(car.sx, Math.min(H - 14, Math.max(18, car.sy)))
    ctx.beginPath()
    ctx.moveTo(0, -11)
    ctx.lineTo(8.5, 9)
    ctx.lineTo(0, 4)
    ctx.lineTo(-8.5, 9)
    ctx.closePath()
    ctx.lineWidth = 3.2
    ctx.strokeStyle = '#000000'
    ctx.stroke()
    ctx.fillStyle = shade(1.0)
    ctx.fill()
    ctx.restore()

    quantize4BitGreenGray(ctx, W, H)

    const tiles: Om3gaNavMapTile[] = [
      {
        id: 2,
        name: 'nav-map-l',
        x: 0,
        y: 84,
        w: NAV_TILE_W,
        h: H,
        bytes: sliceTileBytes(c, 0, NAV_TILE_W, H),
      },
      {
        id: 3,
        name: 'nav-map-r',
        x: NAV_TILE_W,
        y: 84,
        w: NAV_TILE_W,
        h: H,
        bytes: sliceTileBytes(c, NAV_TILE_W, NAV_TILE_W, H),
      },
    ]
    const fallbackTile: Om3gaNavMapTile = {
      id: 2,
      name: 'nav-map',
      x: 188,
      y: 84,
      w: 200,
      h: 100,
      bytes: scaleCanvasBytes(c, 200, 100),
    }
    const imageKey = `g2nav4bit-dual|${posKey}|${Math.floor(now / 1500)}`
    cachedNavMapPosKey = posKey
    cachedNavMapImageKey = imageKey
    cachedNavMapAt = now
    cachedNavMapTiles = tiles
    cachedNavMapFallbackTile = fallbackTile
    return { tiles, fallbackTile, imageKey }
  } catch {
    return cachedNavMapTiles && cachedNavMapFallbackTile
      ? { tiles: cachedNavMapTiles, fallbackTile: cachedNavMapFallbackTile, imageKey: cachedNavMapImageKey }
      : null
  }
}

function buildOm3gaNavVisualSpec(): Om3gaNavVisualSpec | null {
  if (currentView !== 'nav') return null
  if (isDisplayOff()) return null
  if (getVoiceWakeOverlayState() !== 'off') return null
  if (isClearVoiceActive()) return null
  if (isCopilotConversationActive()) return null
  if (shadeOpen) return null
  if (!getHubPrefs().navGlassesVisual) return null

  const route = getActiveNavRoute()
  if (!route || route.arrived) return null

  const curStep = route.steps[route.currentStepIndex] ?? route.steps[0]
  if (!curStep) return null
  const nextStep = route.steps[route.currentStepIndex + 1]
  const distStr =
    route.distanceToNextMeters <= 45
      ? 'TURN NOW'
      : formatNavDistance(route.distanceToNextMeters)

  const bLvl = getDisplayBrightnessLevel()
  const rendered = renderG2NavMapTiles(route, bLvl)
  if (!rendered) return null

  const topText = truncate(`${curStep.glyph} ${curStep.cueShort} · ${distStr} · ${curStep.roadName}`, FULL_COLS)
  const subBase = nextStep
    ? `Then: ${nextStep.glyph} ${nextStep.cueShort} · ${nextStep.roadName}`
    : `→ ${route.destinationLabel}`
  const recBadge = getDictationHudBadge()
  const subText = recBadge
    ? fitHeader(truncate(subBase, Math.max(10, FULL_COLS - recBadge.length - 2)), recBadge)
    : truncate(subBase, FULL_COLS)

  const spdPart = route.simulating ? '▶ SIM' : formatNavSpeed(route.speedMps)
  const metaText = truncate(
    `${spdPart} · ${formatNavRemainingShort(route.remainingMeters)} left · ETA ${formatNavEta(route.remainingSec)}`,
    FULL_COLS
  )
  const urgentAlert = buildNavUrgentAlertText()
  const bottomText = urgentAlert || metaText

  return {
    layoutKey: 'g2-nav-4bit-dual-v2',
    textColor: getDisplayTextColor(),
    topText,
    subText,
    bottomText,
    mapImageKey: rendered.imageKey,
    mapTiles: rendered.tiles,
    fallbackTile: rendered.fallbackTile,
  }
}

if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__om3gaGetNavVisualSpec = buildOm3gaNavVisualSpec
}


function renderCopilotConversationScreen() {
  const conv = getCopilotConversationState()
  const meta = getCopilotLangMeta(conv.lang)
  const spk = getHubPrefs().copilotSpeakAloud ? ' SPK' : ''
  const hdr = fitHeader('◆ CO-PILOT CONVERSATION', `${meta.short}${spk}`)

  const feed: string[] = []
  for (const e of conv.entries) {
    const isLkt = false
    const safe = (t: string) => (isLkt ? sanitizeForG2Lens(t) : t)
    if (e.speaker === 'them') {
      const enTxt = safe(e.english)
      if (enTxt) feed.push(...wrapText(enTxt, FULL_COLS, 'THEM: '))
    } else {
      const enTxt = safe(e.english)
      if (enTxt) feed.push(...wrapText(enTxt, FULL_COLS, 'YOU: '))
    }
  }

  const VISIBLE = 9
  const lines = [line(hdr)]

  if (feed.length === 0) {
    if (conv.lastError) {
      lines.push(line(`! ${truncate(conv.lastError, FULL_COLS - 2)}`))
    } else if (conv.busy) {
      lines.push(line('YOU: …'))
    } else if (!conv.listening) {
      lines.push(line('Connecting…'))
    } else {
      lines.push(line('YOU: '))
    }
    while (lines.length < 10) lines.push(line(''))
    return { lines }
  }

  const maxScroll = Math.max(0, feed.length - VISIBLE)
  if (copilotConvScrollOffset > maxScroll) copilotConvScrollOffset = maxScroll
  if (copilotConvScrollOffset < 0) copilotConvScrollOffset = 0
  const start = Math.max(0, feed.length - VISIBLE - copilotConvScrollOffset)
  const visible = feed.slice(start, start + VISIBLE)
  for (const row of visible) lines.push(line(row))
  while (lines.length < 10) lines.push(line(''))
  return { lines }
}

function buildClearVoiceMultiRows(): { layoutKey: string; rows: ClearVoiceRowSpec[] } | null {
  if (isDisplayOff()) return null
  if (getVoiceWakeOverlayState() !== 'off') return null
  if (!isClearVoiceActive()) return null

  const cv = getClearVoiceState()
  // Movie Mode v2: dedicated movable multi-row layout (default top-half downward scroll, full 0-100% vertical travel)
  if (cv.movieMode) {
    const activeColor = getDisplayTextColor()
    const wrapped = buildFlowingClearVoiceLines(cv.entries)
    const W = 576
    const yTop = Math.round((Math.max(0, Math.min(100, cv.moviePosPct)) / 100) * 148)
    const bLvl = getDisplayBrightnessLevel()
    const micTag = cv.movieMicSource === 'phone' ? 'PHONE' : 'G2'
    const recBadge = getDictationHudBadge()
    const baseHdr = cv.statusFlash
      ? truncate(cv.statusFlash, FULL_COLS)
      : cv.frozen
        ? `MOVIE MODE CC · PAUSED · L${bLvl}`
        : `MOVIE MODE CC · L${bLvl} · ${micTag}`
    const hdrText = recBadge ? fitHeader(truncate(baseHdr, 31), recBadge) : baseHdr
    const rows: ClearVoiceRowSpec[] = [
      {
        id: 10,
        name: 'cv_mh',
        x: 0,
        y: yTop,
        w: W,
        h: 26,
        content: hdrText,
        textColor: activeColor,
        isEventCapture: 0,
      },
    ]
    const VISIBLE = 4
    const rowY = [yTop + 26, yTop + 54, yTop + 82, yTop + 110]
    if (wrapped.length === 0) {
      const waitTxt = cv.micError ? cv.micError : cv.blinkOn ? '[Movie CC Ready]' : ' '
      for (let i = 0; i < VISIBLE; i++) {
        rows.push({
          id: 11 + i,
          name: `cv_mr${i}`,
          x: 0,
          y: rowY[i]!,
          w: W,
          h: 28,
          content: i === 0 ? centerHudLine(waitTxt) : ' ',
          textColor: activeColor,
          isEventCapture: 0,
        })
      }
    } else {
      const slice = wrapped.slice(-VISIBLE)
      // Top-down fill: captions appear at the top row and scroll downward toward the middle
      while (slice.length < VISIBLE) slice.push({ text: ' ', isSelf: false })
      for (let i = 0; i < VISIBLE; i++) {
        rows.push({
          id: 11 + i,
          name: `cv_mr${i}`,
          x: 0,
          y: rowY[i]!,
          w: W,
          h: 28,
          content: slice[i]!.text,
          textColor: activeColor,
          isEventCapture: 0,
        })
      }
    }
    return { layoutKey: `cv_movie_${yTop}_c${activeColor}`, rows }
  }

  // When Dim Own Voice is OFF in normal ClearVoice, use the clean single-container layout
  if (!cv.dimOwnVoice) return null

  const activeColor = getDisplayTextColor()
  const dimColor = getOwnVoiceDimTextColor()
  const wrapped = buildFlowingClearVoiceLines(cv.entries)

  const offlineSuffix = cv.engine === 'local' ? ' · OFFLINE' : ''
  const baseFooter = cv.frozen
    ? `PAUSED · "Hey Omega resume" · 2tap: exit${offlineSuffix}`
    : `say "Hey Omega stop" · 2tap: exit${offlineSuffix}`
  const footerText = cv.statusFlash ? truncate(cv.statusFlash, FULL_COLS) : baseFooter
  const W = 576

  if (cv.clearView) {
    // 4 tightly stacked caption rows at native 28px line pitch + 1 footer (5 containers total)
    const VISIBLE = 4
    const rowY = [144, 172, 200, 228]
    const rows: ClearVoiceRowSpec[] = []
    if (wrapped.length === 0) {
      const waitTxt = cv.micError ? cv.micError : cv.blinkOn ? '[Listening...]' : ' '
      rows.push({
        id: 10,
        name: 'cv_r0',
        x: 0,
        y: 116,
        w: W,
        h: 32,
        content: centerHudLine(waitTxt),
        textColor: activeColor,
        isEventCapture: 0,
      })
    } else {
      const slice = wrapped.slice(-VISIBLE)
      while (slice.length < VISIBLE) slice.unshift({ text: ' ', isSelf: false })
      for (let i = 0; i < VISIBLE; i++) {
        const item = slice[i]!
        rows.push({
          id: 10 + i,
          name: `cv_r${i}`,
          x: 0,
          y: rowY[i]!,
          w: W,
          h: 28,
          content: item.text,
          textColor: item.isSelf ? dimColor : activeColor,
          isEventCapture: 0,
        })
      }
    }
    rows.push({
      id: 14,
      name: 'cv_ftr',
      x: 0,
      y: 260,
      w: W,
      h: 28,
      content: footerText,
      textColor: cv.statusFlash ? activeColor : Math.max(0, activeColor - 1),
      isEventCapture: 1,
    })
    return { layoutKey: 'cv_clearview_tight_5', rows }
  }

  // Full Screen: 1 header (y=0..28) + up to 6 speaker-grouped blocks filling 8 tight 28px lines (y=32..256) + 1 footer (y=260..288)
  const leftHdr = (cv.frozen
    ? '❄ PAUSED'
    : cv.transcribing
      ? '◐ CLEAR VOICE'
      : '◆ CLEAR VOICE') + offlineSuffix
  const VISIBLE = 8
  const TOP_Y = 32
  const ROW_H = 28
  const rows: ClearVoiceRowSpec[] = [
    {
      id: 10,
      name: 'cv_hdr',
      x: 0,
      y: 0,
      w: W,
      h: 28,
      content: fitHeader(leftHdr, currentClock()),
      textColor: activeColor,
      isEventCapture: 1,
    },
  ]

  let sig = 'wait'
  if (wrapped.length === 0) {
    const waitTxt = cv.micError
      ? cv.micError
      : cv.blinkOn
        ? '[Listening for speaker...]'
        : ' '
    rows.push({
      id: 11,
      name: 'cv_r0',
      x: 0,
      y: TOP_Y,
      w: W,
      h: VISIBLE * ROW_H,
      content: `\n\n\n${centerHudLine(waitTxt)}`,
      textColor: activeColor,
      isEventCapture: 0,
    })
  } else {
    const slice = wrapped.slice(-VISIBLE)
    const firstSelf = slice[0]?.isSelf ?? false
    while (slice.length < VISIBLE) slice.unshift({ text: ' ', isSelf: firstSelf })

    type CvRun = { start: number; lines: string[]; isSelf: boolean }
    const runs: CvRun[] = []
    for (let i = 0; i < slice.length; i++) {
      const item = slice[i]!
      const prev = runs[runs.length - 1]
      if (prev && prev.isSelf === item.isSelf) {
        prev.lines.push(item.text)
      } else {
        runs.push({ start: i, lines: [item.text], isSelf: item.isSelf })
      }
    }
    // Stay within the G2 hardware cap of 8 containers total (header + up to 6 speaker runs + footer)
    while (runs.length > 6) {
      const a = runs[0]!
      const b = runs[1]!
      runs.splice(0, 2, {
        start: a.start,
        lines: [...a.lines, ...b.lines],
        isSelf: a.isSelf && b.isSelf,
      })
    }

    sig = runs.map((r) => `${r.start}x${r.lines.length}${r.isSelf ? 'd' : 'b'}`).join('_')
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i]!
      rows.push({
        id: 11 + i,
        name: `cv_r${i}`,
        x: 0,
        y: TOP_Y + r.start * ROW_H,
        w: W,
        h: r.lines.length * ROW_H,
        content: r.lines.join('\n'),
        textColor: r.isSelf ? dimColor : activeColor,
        isEventCapture: 0,
      })
    }
  }

  rows.push({
    id: 17,
    name: 'cv_ftr',
    x: 0,
    y: 260,
    w: W,
    h: 28,
    content: footerText,
    textColor: cv.statusFlash ? activeColor : Math.max(1, activeColor - 1),
    isEventCapture: 0,
  })
  return { layoutKey: `cv_full_8grp_${sig}`, rows }
}

if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__om3gaGetClearVoiceRows = buildClearVoiceMultiRows
}

function renderClearVoiceScreen() {
  const cv = getClearVoiceState()
  const allLines = buildFlowingClearVoiceLines(cv.entries).map((x) => x.text)
  const engTag = cv.engine === 'local' ? 'LOCAL' : 'PC'
  const footer = cv.statusFlash
    ? truncate(cv.statusFlash, FULL_COLS)
    : cv.movieMode
      ? cv.frozen
        ? `MOVIE CC PAUSED · 2tap: exit`
        : `MOVIE CC · 2tap: exit`
      : cv.frozen
        ? `PAUSED · "Hey Omega resume" · 2tap: exit`
        : `say "Hey Omega stop" · 2tap: exit`

  if (cv.clearView || cv.movieMode) {
    const VISIBLE = 4
    const lines: ReturnType<typeof line>[] = []
    if (allLines.length === 0) {
      const waitTxt = cv.micError
        ? cv.micError
        : cv.blinkOn
          ? cv.movieMode
            ? '[Movie CC Ready]'
            : '[Listening...]'
          : ' '
      lines.push(
        line(' '),
        line(' '),
        line(' '),
        line(' '),
        line(centerHudLine(waitTxt)),
        line(' '),
        line(' '),
        line(' '),
        line(' ')
      )
    } else {
      lines.push(line(' '), line(' '), line(' '), line(' '), line(' '))
      const slice = allLines.slice(-VISIBLE)
      while (slice.length < VISIBLE) slice.unshift(' ')
      for (const txt of slice) lines.push(line(txt))
    }
    lines.push(line(footer, 'meta'))
    return { lines }
  }

  const gateTag = getClearVoiceGateLabel(cv.gate)
  const leftHdr = cv.frozen
    ? `❄ PAUSED`
    : cv.transcribing
      ? `◐ CLEAR VOICE`
      : `◆ CLEAR VOICE`
  const VISIBLE = 8
  const lines = [line(fitHeader(leftHdr, currentClock()))]
  if (allLines.length === 0) {
    const waitTxt = cv.micError ? cv.micError : cv.blinkOn ? '[Listening for speaker...]' : ' '
    lines.push(
      line(' '), line(' '), line(' '), line(centerHudLine(waitTxt)),
      line(' '), line(' '), line(' '), line(' ')
    )
  } else {
    const slice = allLines.slice(-VISIBLE)
    while (slice.length < VISIBLE) slice.unshift(' ')
    for (const s of slice) lines.push(line(s))
  }
  lines.push(line(footer, 'meta'))
  return { lines }
}

function renderWidgetShade(widgets: ShadeWidgetId[]) {
  const model = buildShadeModel(widgets)
  const idx = Math.max(0, Math.min(shadeRowIdx, model.items.length - 1))
  const hdr = fitHeader(model.headerLeft, headerStatus())
  const lines = [line(hdr), ...model.infoLines.map((t) => line(t))]
  const maxVis = Math.max(2, 8 - model.infoLines.length)
  const start = idx >= maxVis ? idx - maxVis + 1 : 0

  for (let i = 0; i < maxVis; i++) {
    const ai = start + i
    if (ai >= model.items.length) break
    const lbl = truncate(model.items[ai]!.label, ai === idx ? 39 : 41)
    lines.push(line(ai === idx ? `[${lbl}]` : ` ${lbl}`))
  }
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: controls · 2tap: select/close', 'meta'))
  return { lines }
}

function renderDetail(
  title: string,
  body: string,
  prefix: string,
  footer: string
) {
  const wrapped = wrapText(body, FULL_COLS, prefix)
  const VISIBLE = 8
  const clamped = Math.max(
    0,
    Math.min(detailScrollOffset, Math.max(0, wrapped.length - VISIBLE))
  )
  const visible = wrapped.slice(clamped, clamped + VISIBLE)
  const pos =
    wrapped.length > VISIBLE
      ? ` (${clamped + 1}-${Math.min(clamped + VISIBLE, wrapped.length)}/${wrapped.length})`
      : ''
  const hdr = fitHeader(`◆ ${title}${pos}`, currentClock())
  const lines = [
    line(hdr),
    ...visible.map((l) => line(l)),
    line(footer, 'meta'),
  ]
  return { lines }
}

function renderO3View() {
  const st = getO3Status()
  const turn = getLatestO3Turn()
  const busy = isO3Busy()
  const isMock = (turn?.mode ?? st?.mode ?? 'mock') === 'mock'
  const title = isMock ? 'O3 MOCK' : 'O3'

  const portShort =
    st == null ? 'Chk' : st.clientReachable ? 'Up' : 'Off'

  const pageCount = Math.max(1, turn?.pages?.length ?? 1)
  const cur = Math.max(0, Math.min(getO3Cursor(), pageCount))
  const onBack = cur === pageCount
  const pageIdx = Math.min(cur, pageCount - 1)
  const clock = currentClock()

  const pgSuffix =
    turn && pageCount > 1 ? ` · P.${pageIdx + 1}/${pageCount}` : ''
  const hdr = fitHeader(`◆ ${title} · :8910 ${portShort}${pgSuffix}`, clock)

  const lines = [line(hdr)]

  if (busy) {
    lines.push(line('◐ Thinking (' + String(getO3BusySec()) + 's)…'))
  } else if (turn) {
    const pg = turn.pages[pageIdx] ?? []
    for (const r of pg.slice(0, 8)) {
      lines.push(line(r))
    }
  }

  while (lines.length < 9) lines.push(line(''))

  const pNum = pageIdx + 1
  let footer = ''
  const o3BackTxt = isSubAppInCategory('o3') || launchedFromHome ? 'back' : 'exit to hub'
  if (busy) {
    footer = onBack
      ? `[← 2tap: ${o3BackTxt}] · swipe up: wait`
      : '◐ Waiting on O3… · swipe dn: exit'
  } else if (onBack) {
    footer =
      turn && pageCount > 1
        ? `[← 2tap: ${o3BackTxt}] · swipe up: p.` + String(pageCount)
        : `[← 2tap: ${o3BackTxt}] · swipe up: speak`
  } else if (!turn || pageCount <= 1) {
    footer = '[2tap: speak] · swipe dn: exit'
  } else if (pNum === 1) {
    footer = '[2tap: speak] · swipe dn: page 2'
  } else if (pNum < pageCount) {
    footer =
      '[2tap: speak] · up: p.' +
      String(pNum - 1) +
      ' · dn: p.' +
      String(pNum + 1)
  } else {
    footer = '[2tap: speak] · up: p.' + String(pNum - 1) + ' · dn: exit'
  }

  lines.push(line(footer, 'meta'))
  return { lines }
}

function renderSearchView() {
  const turn = getLatestSearchTurn()
  const busy = isSearchBusy()
  const pageCount = Math.max(1, turn?.pages?.length ?? 1)
  const cur = Math.max(0, Math.min(getSearchCursor(), pageCount))
  const onBack = cur === pageCount
  const pageIdx = Math.min(cur, pageCount - 1)
  const clock = currentClock()

  const titleText = busy
    ? 'SEARCHING'
    : turn?.query
      ? truncate(turn.query, 20)
      : 'OMEGA SEARCH'
  const pgSuffix = !busy && turn && pageCount > 1 ? ` · P.${pageIdx + 1}/${pageCount}` : ''
  const hdr = fitHeader(`◆ ${titleText}${pgSuffix}`, clock)
  const lines = [line(hdr)]

  if (busy) {
    const q = getSearchBusyQuery()
    const qShort = q.length > 34 ? q.slice(0, 33) + '…' : q
    lines.push(line(`◐ Searching (${getSearchBusySec()}s)…`))
    if (qShort) lines.push(line(qShort))
  } else if (turn) {
    const pg = turn.pages[pageIdx] ?? []
    for (const r of pg.slice(0, 7)) {
      lines.push(line(r))
    }
  } else {
    lines.push(line('Say "Omega, search <question>"'))
    lines.push(line('or double-tap to speak a search.'))
  }

  while (lines.length < 8) lines.push(line(''))

  const pNum = pageIdx + 1
  let footer = ''
  if (busy) {
    footer = onBack
      ? '[← 2tap: back] · swipe up: wait'
      : '◐ Searching web… · swipe dn: back'
  } else if (onBack) {
    footer =
      turn && pageCount > 1
        ? `[← 2tap: back] · swipe up: p.${pageCount}`
        : '[← 2tap: back] · swipe up: search'
  } else if (!turn || pageCount <= 1) {
    footer = '[2tap: search] · swipe dn: back'
  } else if (pNum === 1) {
    footer = '[2tap: search] · swipe dn: page 2'
  } else if (pNum < pageCount) {
    footer = `[2tap: search] · up: p.${pNum - 1} · dn: p.${pNum + 1}`
  } else {
    footer = `[2tap: search] · up: p.${pNum - 1} · dn: back`
  }

  lines.push(line(footer, 'meta'))
  return { lines }
}

function renderAiProviderPicker(highlightedIndex: number) {
  const wired = getWiredAiSlots()
  const totalItems = wired.length + 1
  const idx = Math.max(0, Math.min(highlightedIndex, totalItems - 1))
  const hdr = fitHeader('◆ AI CHAT', headerStatus())
  const lines = [line(hdr)]
  for (let i = 0; i < totalItems; i++) {
    const isSel = i === idx
    if (i === 0) {
      const b = moduleBackLabel('grok')
      lines.push(line(isSel ? `[${b}]` : ` ${b}`))
    } else {
      const slot = wired[i - 1]!
      const name = getAiSlotDisplayName(slot).toUpperCase()
      const row = truncate(`› ${name}`, isSel ? 39 : 41)
      lines.push(line(isSel ? `[${row}]` : ` ${row}`))
    }
  }
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: choose AI · 2tap: open', 'meta'))
  return { lines }
}

function renderGrokSessionsList(
  sessions: GrokSessionSummary[],
  highlightedIndex: number
) {
  const wired = getWiredAiSlots()
  const activeSlotId = getActiveAiSlotId()
  if (wired.length > 1 && !activeSlotId) {
    return renderAiProviderPicker(highlightedIndex)
  }
  const providerName = getActiveAiDisplayName()
  const provUpper = providerName.toUpperCase()
  const totalItems = sessions.length + 2
  const idx = Math.max(0, Math.min(highlightedIndex, totalItems - 1))
  const VISIBLE_ROWS = 8
  const startRow = idx >= VISIBLE_ROWS ? idx - VISIBLE_ROWS + 1 : 0
  const hdr = fitHeader(`◆ ${provUpper} (${sessions.length})`, headerStatus())
  const backLbl = wired.length > 1 ? '‹ BACK TO AI CHAT' : moduleBackLabel('grok')
  const lines = [line(hdr)]
  for (let r = 0; r < VISIBLE_ROWS; r++) {
    const itemIdx = startRow + r
    if (itemIdx >= totalItems) break
    const isSel = itemIdx === idx
    if (itemIdx === 0) {
      lines.push(line(isSel ? `[${backLbl}]` : ` ${backLbl}`))
    } else if (itemIdx === 1) {
      const newLbl = truncate(`+ NEW ${provUpper} CHAT`, isSel ? 39 : 41)
      lines.push(line(isSel ? `[${newLbl}]` : ` ${newLbl}`))
    } else {
      const s = sessions.at(itemIdx - 2)!
      const label = truncate(`• ${s.title}`, isSel ? 39 : 41)
      lines.push(line(isSel ? `[${label}]` : ` ${label}`))
    }
  }
  if (sessions.length === 0) {
    lines.push(line(truncate(`  Double-tap + NEW to ask ${providerName}`, FULL_COLS)))
  }
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: choose · 2tap: new/open/back', 'meta'))
  return { lines }
}

function renderGrokChatDetail() {
  const active = getActiveGrokSession()
  const pages = getGrokDisplayPages()
  const busy = isGrokBusy()
  const pageCount = Math.max(1, pages?.length ?? 1)
  const canDelete = Boolean(active) && !busy
  const maxCur = canDelete ? pageCount + 1 : pageCount
  const cur = Math.max(0, Math.min(getGrokCursor(), maxCur))
  const onBack = cur === pageCount
  const onDelete = canDelete && cur === pageCount + 1
  const pageIdx = Math.min(cur, pageCount - 1)
  const clock = currentClock()

  const activeProvName = getActiveAiDisplayName()
  const chatTitle = active ? truncate(active.title, 20) : `${activeProvName.toUpperCase()} CHAT`
  const pgTag =
    pages && pageCount > 1
      ? ` · P.${String(pageIdx + 1)}/${String(pageCount)}`
      : ''
  const hdr = fitHeader(`◆ ${chatTitle}${pgTag}`, clock)
  const lines = [line(hdr)]

  if (busy) {
    lines.push(line(`◐ Asking ${activeProvName} (${String(getGrokBusySec())}s)…`))
  } else if (pages && pages.length > 0) {
    const pg = pages[pageIdx] ?? []
    for (const r of pg.slice(0, 8)) {
      lines.push(line(r))
    }
  } else {
    lines.push(line('  Double-tap to ask a follow-up question.'))
  }

  while (lines.length < 9) lines.push(line(''))

  const pNum = pageIdx + 1
  let footer = ''
  if (busy) {
    footer = onBack
      ? '[‹ 2tap: all grok chats] · up: wait'
      : '◐ Waiting on AI… · swipe dn: back'
  } else if (onDelete) {
    footer = '[✕ 2tap: delete chat] · swipe up: back'
  } else if (onBack) {
    footer = canDelete
      ? '[‹ 2tap: all grok chats] · up: read · dn: del'
      : '[‹ 2tap: all grok chats] · swipe up: read'
  } else if (!pages || pageCount <= 1) {
    footer = '[2tap: ask follow-up] · swipe dn: chats'
  } else if (pNum === 1) {
    footer = '[2tap: ask follow-up] · swipe dn: page 2'
  } else if (pNum < pageCount) {
    footer = `[2tap: ask follow-up] · up: p.${pNum - 1} · dn: p.${pNum + 1}`
  } else {
    footer = `[2tap: ask follow-up] · up: p.${pNum - 1} · dn: chats`
  }

  lines.push(line(footer, 'meta'))
  return { lines }
}

function renderEmailView(highlightedIndex: number) {
  const busy = isEmailBusy()
  const banner = getEmailBanner()
  const activeAcct = getActiveEmailAccount()
  const activeAcctId = getActiveEmailAccountId()
  const detail = getActiveEmailMessage()
  const clock = currentClock()

  if (detail && activeAcctId) {
    const pageCount = Math.max(1, detail.pages.length)
    const cur = Math.max(0, Math.min(getEmailCursor(), pageCount))
    const onBack = cur === pageCount
    const pageIdx = Math.min(cur, pageCount - 1)
    const pgTag = pageCount > 1 ? ` · P.${pageIdx + 1}/${pageCount}` : ''
    const hdr = fitHeader(`◆ ${truncate(detail.subject, 20)}${pgTag}`, clock)
    const lines = [line(hdr)]
    if (busy) {
      lines.push(line('◐ ' + getEmailBusyLabel()))
    } else {
      for (const r of (detail.pages[pageIdx] ?? []).slice(0, 8)) {
        lines.push(line(r))
      }
    }
    while (lines.length < 9) lines.push(line(''))
    const pNum = pageIdx + 1
    const footer = busy
      ? '◐ Working… · swipe dn: back'
      : onBack
        ? '[‹ 2tap: back to inbox] · up: read'
        : pageCount <= 1
          ? '[2tap: voice reply] · swipe dn: back'
          : pNum < pageCount
            ? `[2tap: voice reply] · dn: p.${pNum + 1}`
            : `[2tap: voice reply] · dn: inbox`
    lines.push(line(footer, 'meta'))
    return { lines }
  }

  if (activeAcctId) {
    const msgs = getEmailInbox()
    const total = msgs.length + 1
    const idx = Math.max(0, Math.min(highlightedIndex, total - 1))
    const startRow = idx >= 8 ? idx - 7 : 0
    const label = activeAcct?.email || activeAcct?.label || 'INBOX'
    const hdr = fitHeader(`◆ ${truncate(label, 27)}`, clock)
    const lines = [line(hdr)]
    if (busy) {
      lines.push(line(idx === 0 ? '[‹ ALL ACCOUNTS]' : ' ‹ ALL ACCOUNTS'))
      lines.push(line('◐ ' + getEmailBusyLabel()))
    } else {
      for (let r = 0; r < 8; r++) {
        const i = startRow + r
        if (i >= total) break
        const sel = i === idx
        if (i === 0) {
          lines.push(line(sel ? '[‹ ALL ACCOUNTS]' : ' ‹ ALL ACCOUNTS'))
        } else {
          const m = msgs[i - 1]!
          const rowTxt = truncate(`${m.from}: ${m.subject}`, sel ? 39 : 41)
          lines.push(line(sel ? `[${rowTxt}]` : ` ${rowTxt}`))
        }
      }
      if (banner) lines.push(line('  ' + truncate(banner, 41)))
      else if (msgs.length === 0) lines.push(line('  Inbox empty'))
    }
    while (lines.length < 9) lines.push(line(''))
    lines.push(line('swipe: scroll · 2tap: read/back', 'meta'))
    return { lines }
  }

  const accts = getEmailAccounts()
  const total = accts.length + 1
  const idx = Math.max(0, Math.min(highlightedIndex, total - 1))
  const hdr = fitHeader('◆ EMAIL', headerStatus())
  const lines = [line(hdr)]
  for (let i = 0; i < Math.min(8, total); i++) {
    const sel = i === idx
    if (i === 0) {
      const b = moduleBackLabel('email')
      lines.push(line(sel ? `[${b}]` : ` ${b}`))
    } else {
      const a = accts[i - 1]!
      const lbl = truncate(`› ${a.email || a.label}`, sel ? 39 : 41)
      lines.push(line(sel ? `[${lbl}]` : ` ${lbl}`))
    }
  }
  if (busy) lines.push(line('◐ ' + getEmailBusyLabel()))
  else if (banner) lines.push(line('  ' + truncate(banner, 41)))
  else if (accts.length === 0) lines.push(line('  Add ~/.cc-g2/email-accounts.json'))
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: choose · 2tap: open inbox', 'meta'))
  return { lines }
}

type CryptoMenuRow =
  | { kind: 'back' }
  | { kind: 'portfolio-toggle' }
  | { kind: 'portfolio-account'; label: string; usdTotal: number }
  | { kind: 'portfolio-coin'; symbol: string; amount: number; usdValue: number; isLast: boolean }
  | { kind: 'portfolio-empty' }
  | { kind: 'refresh' }
  | { kind: 'settings' }
  | { kind: 'coin'; symbol: string }

function buildCryptoMenuRows(): CryptoMenuRow[] {
  const coins = getTrackedCoins()
  const pSum = computePortfolioSummary((sym) => getCoinQuote(sym))
  const rows: CryptoMenuRow[] = [
    { kind: 'back' },
    { kind: 'portfolio-toggle' },
  ]
  if (cryptoPortfolioOpen) {
    if (pSum.accounts.length === 0) {
      rows.push({ kind: 'portfolio-empty' })
    } else {
      for (const acct of pSum.accounts) {
        rows.push({
          kind: 'portfolio-account',
          label: acct.label.toUpperCase(),
          usdTotal: acct.usdTotal,
        })
        acct.items.forEach((item, idx) => {
          rows.push({
            kind: 'portfolio-coin',
            symbol: item.symbol,
            amount: item.amount,
            usdValue: item.usdValue,
            isLast: idx === acct.items.length - 1,
          })
        })
      }
    }
  }
  if (coins.length === 0) {
    rows.push({ kind: 'settings' })
  } else {
    rows.push({ kind: 'refresh' })
    for (const c of coins) {
      rows.push({ kind: 'coin', symbol: c.symbol })
    }
  }
  return rows
}

function renderCryptoView(highlightedIndex: number) {
  const coins = getTrackedCoins()
  const clock = currentClock()
  const pSum = computePortfolioSummary((sym) => getCoinQuote(sym))

  if (activeCryptoSymbol) {
    const coin =
      coins.find((c) => c.symbol === activeCryptoSymbol) ?? {
        symbol: activeCryptoSymbol,
        name: activeCryptoSymbol,
        summary: `${activeCryptoSymbol}/USD spot market feed.`,
      }
    const q = getCoinQuote(coin.symbol)
    const hdr = fitHeader(`◆ ${coin.symbol} · ${coin.name.toUpperCase()}`, clock)
    const priceStr = formatPriceShort(q?.price)
    const pctStr = formatPctShort(q?.pct24h)
    const hlLine =
      q?.high24h != null && q?.low24h != null
        ? `24h High: ${formatPriceShort(q.high24h)} · Low: ${formatPriceShort(q.low24h)}`
        : isCryptoBusy()
          ? '◐ Refreshing live market data…'
          : '24h range updating…'
    const lines = [
      line(hdr),
      line(`Spot: ${priceStr}${pctStr ? '  (' + pctStr + ' 24h)' : ''}`),
      line(hlLine),
      line(''),
      ...wrapText(coin.summary, FULL_COLS).slice(0, 4).map((t) => line(t)),
    ]
    while (lines.length < 9) lines.push(line(''))
    lines.push(line('[‹ 2tap: back to crypto]', 'meta'))
    return { lines }
  }

  const menuRows = buildCryptoMenuRows()
  const total = menuRows.length
  const idx = Math.max(0, Math.min(highlightedIndex, total - 1))
  const startRow = idx >= 8 ? idx - 7 : 0
  const hdr = fitHeader('◆ CRYPTO', clock)
  const lines = [line(hdr)]

  for (let r = 0; r < 8; r++) {
    const i = startRow + r
    if (i >= total) break
    const sel = i === idx
    const row = menuRows[i]!

    if (row.kind === 'back') {
      lines.push(line(sel ? '[‹ BACK TO OM3GA HUB]' : ' ‹ BACK TO OM3GA HUB'))
    } else if (row.kind === 'portfolio-toggle') {
      const arrow = cryptoPortfolioOpen ? '▲' : '▼'
      const totStr = pSum.hasSources ? formatUsdTotal(pSum.totalUsd) : '$0'
      const pTxt = truncate(`› PORTFOLIO: ${totStr} ${arrow}`, sel ? 39 : 41)
      lines.push(line(sel ? `[${pTxt}]` : ` ${pTxt}`))
    } else if (row.kind === 'portfolio-empty') {
      const emptyTxt = truncate('▸ Add Kraken/Nexo in Even App', sel ? 39 : 41)
      lines.push(line(sel ? `[${emptyTxt}]` : ` ${emptyTxt}`))
    } else if (row.kind === 'portfolio-account') {
      const aTxt = truncate(
        `▸ ${row.label} (${formatUsdTotal(row.usdTotal)})`,
        sel ? 39 : 41
      )
      lines.push(line(sel ? `[${aTxt}]` : ` ${aTxt}`))
    } else if (row.kind === 'portfolio-coin') {
      const branch = row.isLast ? '└' : '├'
      const cTxt = truncate(
        `⠀⠀⠀${branch} ${row.symbol}: ${formatCoinAmount(row.amount)} (${formatUsdTotal(row.usdValue)})`,
        sel ? 39 : 41
      )
      lines.push(line(sel ? `[${cTxt}]` : ` ${cTxt}`))
    } else if (row.kind === 'refresh') {
      const refTxt = isCryptoBusy() ? '◐ REFRESHING PRICES…' : '↻ REFRESH LIVE PRICES'
      lines.push(line(sel ? `[${refTxt}]` : ` ${refTxt}`))
    } else if (row.kind === 'settings') {
      lines.push(line(sel ? '[› OPEN CRYPTO SETTINGS]' : ' › OPEN CRYPTO SETTINGS'))
    } else if (row.kind === 'coin') {
      const q = getCoinQuote(row.symbol)
      const pTxt = formatPriceShort(q?.price)
      const pctTxt = formatPctShort(q?.pct24h)
      const symPad = row.symbol.padEnd(5, ' ')
      const rowTxt = truncate(
        `› ${symPad} ${pTxt.padEnd(9, ' ')} ${pctTxt}`.trimEnd(),
        sel ? 39 : 41
      )
      lines.push(line(sel ? `[${rowTxt}]` : ` ${rowTxt}`))
    }
  }

  while (lines.length < 9) lines.push(line(''))
  lines.push(
    line(
      cryptoPortfolioOpen
        ? 'swipe: scroll · 2tap: close / view'
        : 'swipe: choose · 2tap: toggle / view',
      'meta'
    )
  )
  return { lines }
}

type DriveNavMenuRow =
  | { kind: 'back' }
  | { kind: 'voice' }
  | { kind: 'place'; label: string; query: string }
  | { kind: 'recent'; label: string; query: string }

function buildDriveNavIdleRows(): DriveNavMenuRow[] {
  const rows: DriveNavMenuRow[] = [
    { kind: 'back' },
    { kind: 'voice' },
  ]
  for (const p of getSavedNavPlaces()) {
    rows.push({ kind: 'place', label: p.label, query: p.query })
  }
  for (const r of getRecentNavDests().slice(0, 4)) {
    rows.push({ kind: 'recent', label: r.label, query: r.query })
  }
  return rows
}

const ACTIVE_NAV_ACTIONS = [
  '‹ HUB MENU (KEEP NAV)',
  '✕ END NAVIGATION',
  '› VOICE DESTINATION',
  '↻ RECALCULATE ROUTE',
] as const

function buildCalendarDetailActions(ev: CalendarEvent): Array<{ id: 'back' | 'nav' | 'delete'; label: string }> {
  const acts: Array<{ id: 'back' | 'nav' | 'delete'; label: string }> = [
    { id: 'back', label: '‹ BACK TO AGENDA' },
  ]
  if (ev.location.trim()) {
    acts.push({ id: 'nav', label: '→ NAVIGATE TO LOCATION' })
  }
  if (ev.canDelete) {
    acts.push({ id: 'delete', label: 'X DELETE EVENT' })
  }
  return acts
}

function formatRangeSelectorRow(): string {
  const r = getCalendarRange()
  const d = r === 'day' ? '✓ DAY' : '○ DAY'
  const w = r === 'week' ? '✓ WEEK' : '○ WEEK'
  const m = r === 'month' ? '✓ MONTH' : '○ MONTH'
  return `VIEW: ${d}  ${w}  ${m}`
}

function renderCalendarView(highlightedIndex: number) {
  const clock = currentClock()
  const range = getCalendarRange()
  const hdrTitle =
    range === 'day'
      ? '◆ CALENDAR · DAY'
      : range === 'week'
        ? '◆ CALENDAR · WEEK'
        : '◆ CALENDAR · MONTH'
  const hdr = fitHeader(hdrTitle, clock)
  const activeEv = getActiveCalendarEvent()

  if (activeEv) {
    const acts = buildCalendarDetailActions(activeEv)
    const sel = Math.max(0, Math.min(highlightedIndex, acts.length - 1))
    const dObj = new Date(activeEv.startTs)
    const md = `${dObj.getMonth() + 1}/${dObj.getDate()}`
    const lines = [
      line(hdr),
      line(truncate(activeEv.title, FULL_COLS)),
      line(truncate(`⠀⠀${formatEventWindowFull(activeEv)} (${md})`, FULL_COLS)),
    ]
    if (activeEv.location) {
      lines.push(line(truncate(`⠀⠀@ ${activeEv.location}`, FULL_COLS)))
    } else {
      lines.push(line(truncate(`⠀⠀Calendar: ${activeEv.sourceLabel}`, FULL_COLS)))
    }
    if (activeEv.description) {
      const descWrapped = wrapText(activeEv.description.replace(/\s+/g, ' '), FULL_COLS - 2, '⠀⠀')
      for (const dl of descWrapped.slice(0, 2)) lines.push(line(dl))
    }

    while (lines.length < 9 - acts.length) lines.push(line(''))
    for (let i = 0; i < acts.length; i++) {
      const lbl = acts[i]!.label
      lines.push(line(i === sel ? `[${lbl}]` : ` ${lbl}`))
    }
    while (lines.length < 9) lines.push(line(''))
    lines.push(line('swipe: choose · 2tap: select', 'meta'))
    return { lines }
  }

  const events = getEventsForRange(range)
  // Rows: 0=Back, 1=View (Day/Week/Month), 2=Add Event by Voice, 3..N=All Events (unlimited scroll)
  const totalRows = 3 + events.length
  const idx = Math.max(0, Math.min(highlightedIndex, totalRows - 1))
  const maxVis = 8
  const startRow = Math.max(0, Math.min(idx - (maxVis - 2), Math.max(0, totalRows - maxVis)))
  const endRow = Math.min(totalRows, startRow + maxVis)
  const lines = [line(hdr)]

  for (let i = startRow; i < endRow; i++) {
    const isSel = i === idx
    let txt = ''
    if (i === 0) txt = moduleBackLabel('calendar')
    else if (i === 1) txt = formatRangeSelectorRow()
    else if (i === 2) txt = '+ ADD EVENT BY VOICE'
    else {
      const ev = events[i - 3]!
      const dPref = formatEventDayPrefix(ev.startTs)
      const tStr = formatEventTimeShort(ev.startTs, ev.allDay)
      const when = range === 'day' ? tStr : dPref === 'TODAY' ? `TODAY ${tStr}` : `${dPref} ${tStr}`
      const navDot = ev.location ? ' →' : ''
      txt = truncate(`${when} · ${ev.title}${navDot}`, isSel ? 39 : 41)
    }
    lines.push(line(isSel ? `[${txt}]` : ` ${txt}`))
  }

  const connectedCalNames = getConnectedCalendarNames()
  if (events.length === 0 && lines.length < 8) {
    if (connectedCalNames.length === 0) {
      lines.push(line('⠀⠀No calendar connected'))
      if (lines.length < 8) lines.push(line('⠀⠀Connect a feed in phone app'))
      if (lines.length < 8) lines.push(line('⠀⠀(Voice events save locally)'))
    } else {
      const emptyMsg =
        range === 'day'
          ? '⠀⠀Nothing scheduled for today'
          : range === 'week'
            ? '⠀⠀Nothing scheduled in next 7 days'
            : '⠀⠀Nothing scheduled in next 45 days'
      lines.push(line(emptyMsg))
      if (lines.length < 8) {
        lines.push(line(truncate(`⠀⠀Source: ${connectedCalNames.join(', ')}`, FULL_COLS)))
      }
    }
  }

  while (lines.length < 9) lines.push(line(''))
  const moreBelow = Math.max(0, totalRows - endRow)
  const evPos = idx >= 3 ? `Ev ${idx - 2}/${events.length}` : `${events.length} ev`
  const scrollHint = moreBelow > 0 ? `▼ +${moreBelow} more` : startRow > 0 ? '▲ top above' : 'all shown'
  lines.push(line(`${evPos} · ${scrollHint} · 2tap: open`, 'meta'))
  return { lines }
}

function renderDriveNavView(highlightedIndex: number) {
  const clock = currentClock()
  const hdr = fitHeader('◆ NAVIGATION', clock)
  const route = getActiveNavRoute()
  const busy = isNavBusy()
  const err = getNavError()

  if (busy && !route) {
    const lines = [
      line(hdr),
      line('◐ Calculating driving route…'),
      line('⠀⠀Checking GPS & OSRM street network'),
    ]
    while (lines.length < 9) lines.push(line(''))
    lines.push(line('2tap: cancel / back', 'meta'))
    return { lines }
  }

  if (route) {
    void ACTIVE_NAV_ACTIONS
    void formatNavSpeed
    void formatNavRemainingShort
    void formatNavEta
    const curStep = route.steps[route.currentStepIndex] ?? route.steps[0]!
    const step2 = route.steps[route.currentStepIndex + 1]
    const step3 = route.steps[route.currentStepIndex + 2]

    // Non-interrupting bottom flash for incoming calls, voice action confirmation, or fresh SMS
    let alertBanner = ''
    const activeCall = getLiveCallAlert()
    if (activeCall) {
      alertBanner = truncate(`☎ CALL: ${activeCall.call.caller} · "Omega, answer"`, FULL_COLS)
    } else {
      const wakeFlash = getVoiceWakeHudBanner()
      if (wakeFlash) {
        alertBanner = truncate(wakeFlash, FULL_COLS)
      } else {
        const now = Date.now()
        const latestSms = getCachedSms().find(
          (m) =>
            m.direction !== 'out' &&
            now - m.ts >= 0 &&
            now - m.ts <= 8000 &&
            isVerifiedContactRecord(m.sender, m.address, m.isContact)
        )
        if (latestSms) {
          alertBanner = truncate(`✉ ${latestSms.sender}: ${latestSms.body}`, FULL_COLS)
        } else {
          const recBadge = getDictationHudBadge()
          if (recBadge) alertBanner = truncate(`${recBadge} · "Omega, stop dictation"`, FULL_COLS)
        }
      }
    }

    if (route.arrived) {
      const lines = [
        line(truncate(`◎ ARRIVED: ${route.destinationLabel.toUpperCase()}`, FULL_COLS)),
        line(''),
        line(''),
        line(''),
        line(''),
        line(''),
        line(''),
        line(''),
        line(''),
        line(alertBanner, alertBanner ? 'meta' : undefined),
      ]
      return { lines }
    }

    const distStr =
      route.distanceToNextMeters <= 45
        ? 'NOW'
        : formatNavDistance(route.distanceToNextMeters)

    // Default (Drive Visual OFF): Ultra-clean max 3 upcoming directions, zero clutter
    const lines = [
      line(truncate(`${curStep.glyph} ${curStep.cueShort} · ${distStr}`, FULL_COLS)),
      line(truncate(`   ${curStep.roadName}`, FULL_COLS)),
      line(''),
    ]
    if (step2) {
      lines.push(line(truncate(`${step2.glyph} ${step2.cueShort} · ${formatNavDistance(step2.distanceMeters)}`, FULL_COLS)))
      lines.push(line(truncate(`   ${step2.roadName}`, FULL_COLS)))
      lines.push(line(''))
    }
    if (step3) {
      lines.push(line(truncate(`${step3.glyph} ${step3.cueShort} · ${formatNavDistance(step3.distanceMeters)}`, FULL_COLS)))
      lines.push(line(truncate(`   ${step3.roadName}`, FULL_COLS)))
    }
    while (lines.length < 9) lines.push(line(''))
    lines.push(line(alertBanner, alertBanner ? 'meta' : undefined))
    return { lines }
  }

  const idleRows = buildDriveNavIdleRows()
  const total = idleRows.length
  const idx = Math.max(0, Math.min(highlightedIndex, total - 1))
  const maxVis = err ? 7 : 8
  const startRow = idx >= maxVis ? idx - (maxVis - 1) : 0
  const lines = [line(hdr)]

  if (err) {
    lines.push(line(truncate(`! ${err}`, FULL_COLS)))
  }

  for (let r = 0; r < maxVis; r++) {
    const i = startRow + r
    if (i >= total) break
    const isSel = i === idx
    const item = idleRows[i]!
    let txt = ''
    if (item.kind === 'back') txt = '‹ BACK TO OM3GA HUB'
    else if (item.kind === 'voice') txt = '› SPEAK DESTINATION'
    else if (item.kind === 'place') txt = truncate(`★ ${item.label.toUpperCase()}`, isSel ? 39 : 41)
    else if (item.kind === 'recent') txt = truncate(`↺ ${item.label}`, isSel ? 39 : 41)
    lines.push(line(isSel ? `[${txt}]` : ` ${txt}`))
  }

  if (idleRows.length <= 2 && lines.length < 8) {
    lines.push(line('⠀⠀Enter any address in Even App -> Navigation'))
  }

  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: choose · 2tap: navigate', 'meta'))
  return { lines }
}

function renderAdvancedView(highlightedIndex: number) {
  const prefs = getHubPrefs()
  const idx = Math.max(0, Math.min(highlightedIndex, 2))
  const ovTag = prefs.connectionOverridesEnabled ? 'ON' : 'OFF'
  const hdr = fitHeader('◆ ADVANCED', currentClock())
  const rows = [
    idx === 0 ? '[‹ BACK TO OM3GA HUB]' : ' ‹ BACK TO OM3GA HUB',
    idx === 1 ? '[› CRYPTO SETTINGS]' : ' › CRYPTO SETTINGS',
    idx === 2
      ? `[› CONNECTION OVERRIDES: ${ovTag}]`
      : ` › CONNECTION OVERRIDES: ${ovTag}`,
    '',
    '  Phone UI: Open Even App -> OM3GA HUB',
    '  to reorder Hub, add custom cryptos,',
    '  or configure gesture & header prefs.',
  ]
  const lines = [line(hdr), ...rows.map((r) => line(r))]
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: choose · 2tap: open', 'meta'))
  return { lines }
}

function renderAdvCryptoView(highlightedIndex: number) {
  const catalog = getAllCatalogCoins()
  const selectableCount = catalog.length + 1
  const idx = Math.max(0, Math.min(highlightedIndex, selectableCount - 1))
  const displayRows = [
    idx === 0 ? '[‹ BACK TO ADVANCED]' : ' ‹ BACK TO ADVANCED',
    ...catalog.map((c, i) => {
      const sel = idx === i + 1
      const on = isCryptoSymbolEnabled(c.symbol)
      const txt = `${on ? '✓' : '○'} ${c.symbol} (${c.name}): ${on ? 'ON' : 'OFF'}`
      const clean = truncate(txt, sel ? 39 : 41)
      return sel ? `[${clean}]` : ` ${clean}`
    }),
    '  + Add coins: Even App -> OM3GA HUB',
  ]
  let start = 0
  if (displayRows.length > 8) {
    if (idx === selectableCount - 1) {
      start = displayRows.length - 8
    } else if (idx >= 7) {
      start = idx - 6
    }
  }
  const hdr = fitHeader('◆ CRYPTO SETTINGS', currentClock())
  const lines = [
    line(hdr),
    ...displayRows.slice(start, start + 8).map((r) => line(r)),
  ]
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: choose · 2tap: toggle ON/OFF', 'meta'))
  return { lines }
}

function renderAdvConnView(highlightedIndex: number) {
  const prefs = getHubPrefs()
  const enabled = prefs.connectionOverridesEnabled
  const maxIdx = enabled ? 2 : 1
  const idx = Math.max(0, Math.min(highlightedIndex, maxIdx))
  const hdr = fitHeader('◆ CONN OVERRIDES', currentClock())
  const lines = [
    line(hdr),
    line(idx === 0 ? '[‹ BACK TO ADVANCED]' : ' ‹ BACK TO ADVANCED'),
    line(
      idx === 1
        ? `[› ENABLE OVERRIDES: ${enabled ? 'ON' : 'OFF'}]`
        : ` › ENABLE OVERRIDES: ${enabled ? 'ON' : 'OFF'}`
    ),
  ]
  if (enabled) {
    const modeRow = truncate(`› MODE: ${getDetailedOverrideLabel()}`, idx === 2 ? 39 : 41)
    lines.push(line(idx === 2 ? `[${modeRow}]` : ` ${modeRow}`))
    lines.push(line('  Phone Only: local AI for weak cell.'))
    lines.push(line('  Server Only: saves phone RAM/batt.'))
    lines.push(line('  Turn OFF above to reset to Auto.'))
  } else {
    lines.push(line('  Auto uses Online server & falls back'))
    lines.push(line('  to Phone AI when offline.'))
    lines.push(line('  Enable to unlock Phone Only (weak'))
    lines.push(line('  signal) & Server Only (saves batt).'))
  }
  while (lines.length < 9) lines.push(line(''))
  lines.push(line('swipe: choose · 2tap: toggle/cycle', 'meta'))
  return { lines }
}

function renderMainScreenInner(snapshot: AppSnapshot, nav: { highlightedIndex: number }) {
    if (consumePendingGlassesAutoOpen()) {
      currentView = 'nav'
      shadeOpen = false
      shadeTabArmed = false
    }
    if (currentView === 'home') {
      return renderHomeTextFallback()
    }
    if (currentView === 'hub') {
      return renderHubMenu(nav.highlightedIndex, snapshot.sessions.length)
    }
    if (currentView === 'category') {
      return renderCategoryView(nav.highlightedIndex, snapshot.sessions.length)
    }
    if (store.getState().hostedMode && !store.hasCompanionBridge() && isHostedUnlinkedModule(currentView)) {
      return renderHostedUnlinkedView(currentView)
    }
    if (currentView === 'o3') {
      return renderO3View()
    }
    if (currentView === 'search') {
      return renderSearchView()
    }
    if (currentView === 'grok') {
      if (getActiveGrokSessionId() || isGrokBusy()) {
        return renderGrokChatDetail()
      }
      return renderGrokSessionsList(getGrokSessions(), nav.highlightedIndex)
    }
    if (currentView === 'terminals') {
      return renderTerminalsList(snapshot, nav.highlightedIndex)
    }
    if (currentView === 'messages') {
      const threads = buildThreads()
      if (activeThreadContact) {
        const thread = threads.find((t) => t.id === activeThreadContact || t.contact === activeThreadContact)
        if (thread) return renderConversationThread(thread, snapshot.error)
        activeThreadContact = null
      }
      return renderSmsThreads(threads, nav.highlightedIndex)
    }
    if (currentView === 'voice-commands') {
      return renderVoiceCommandsView()
    }
    if (currentView === 'calls') {
      return renderCallsList(buildVerifiedCalls(), nav.highlightedIndex)
    }
    if (currentView === 'email') {
      return renderEmailView(nav.highlightedIndex)
    }
    if (currentView === 'calendar') {
      return renderCalendarView(nav.highlightedIndex)
    }
    if (currentView === 'crypto') {
      return renderCryptoView(nav.highlightedIndex)
    }
    if (currentView === 'nav') {
      return renderDriveNavView(nav.highlightedIndex)
    }
    if (currentView === 'advanced') {
      return renderAdvancedView(nav.highlightedIndex)
    }
    if (currentView === 'adv-crypto') {
      return renderAdvCryptoView(nav.highlightedIndex)
    }
    if (currentView === 'adv-conn') {
      return renderAdvConnView(nav.highlightedIndex)
    }
    if (currentView === 'notes') {
      const notes = getCachedNotes()
      if (activeNoteId) {
        const found = notes.find((n) => n.id === activeNoteId)
        if (found) return renderNoteDetail(found)
        activeNoteId = null
      }
      return renderNotesList(notes, nav.highlightedIndex)
    }
    if (currentView === 'spanish') {
      return renderSpanishView(nav.highlightedIndex)
    }
    const messages = parseMessages(snapshot.transcript)
    if (expandedMsg) {
      return renderDetail(
        expandedMsg.role === 'user' ? 'PROMPT' : 'OUTPUT',
        expandedMsg.full,
        expandedMsg.role === 'user' ? '> ' : '│ ',
        'swipe: scroll · 2tap: back'
      )
    }
    const curSess = snapshot.sessions.find(
      (s) => s.id === snapshot.activeSessionId
    )
    return renderHeadlineList(
      messages,
      nav.highlightedIndex,
      curSess?.busy ?? snapshot.activeBusy,
      curSess?.title ?? 'TERMINAL'
    )
}

export const mainScreen: GlassScreen<AppSnapshot, AppActions> = {
  display(snapshot, nav) {
    const wakeModel = getVoiceWakeOverlayModel()
    if (wakeModel.state !== 'off') {
      return renderVoiceWakeOverlay(wakeModel)
    }
    const liveCall = getLiveCallAlert()
    if (liveCall && !(currentView === 'nav' && isNavActive())) {
      return renderLiveCallAlertOverlay(liveCall)
    }
    if (shouldShowFirstRunWelcome()) {
      return renderFirstRunWelcome()
    }
    if (isClearVoiceActive()) {
      return renderClearVoiceScreen()
    }
    if (isCopilotConversationActive()) {
      return renderCopilotConversationScreen()
    }
    const shadeWidgets = getActiveShadeWidgets()
    if (shadeWidgets.length === 0) {
      shadeOpen = false
      shadeTabArmed = false
    }
    if (shadeOpen && shadeWidgets.length > 0) {
      return renderWidgetShade(shadeWidgets)
    }
    const base = renderMainScreenInner(snapshot, nav)
    if (shadeTabArmed && shadeWidgets.length > 0 && base.lines.length > 0) {
      const ms = getMediaStatus()
      const tabLbl =
        ms.playing && ms.title
          ? `[▾ 2TAP: ▶ ${truncate(ms.title, 16)}]`
          : '[▾ 2TAP: OPEN WIDGETS]'
      return {
        lines: [
          line(fitHeader(tabLbl, currentClock())),
          ...base.lines.slice(1),
        ],
      }
    }
    const recBadge = getDictationHudBadge()
    if (recBadge && !(currentView === 'nav' && isNavActive()) && base.lines.length > 0) {
      const first = base.lines[0]!
      const fRec = first as { text?: unknown; content?: unknown }
      const rawText = typeof fRec.text === 'string' ? fRec.text : typeof fRec.content === 'string' ? fRec.content : ''
      const leftText = rawText.replace(/\s+\d{1,2}:\d{2}(?:\s*[AP]M)?$/i, '').trim()
      return {
        lines: [
          line(fitHeader(leftText || 'OM3GA', recBadge)),
          ...base.lines.slice(1),
        ],
      }
    }
    return base
  },

  action(action, nav, snapshot, ctx) {
    if (isDisplayOff()) {
      const act = action as { type?: string }
      if (act.type === 'SINGLE_TAP' || act.type === 'SELECT_HIGHLIGHTED' || act.type === 'GO_BACK') {
        setDisplayOff(false)
      }
      return { ...nav }
    }
    const wakeState = getVoiceWakeOverlayState()
    if (wakeState !== 'off') {
      const act = action as { type?: string; direction?: 'up' | 'down' }
      if (wakeState === 'confirm-contact' || wakeState === 'confirm-message') {
        if (act.type === 'HIGHLIGHT_MOVE') {
          moveVoiceWakeOption(applyScrollDirection(act.direction ?? 'down') === 'up' ? -1 : 1)
        } else if (act.type === 'SELECT_HIGHLIGHTED') {
          void selectVoiceWakeOption()
        } else if (act.type === 'GO_BACK') {
          cancelVoiceWakeArm()
        }
        return { ...nav }
      }
      if (act.type === 'SELECT_HIGHLIGHTED' || act.type === 'GO_BACK') {
        cancelVoiceWakeArm()
      }
      return { ...nav }
    }
    const liveCall = getLiveCallAlert()
    if (liveCall) {
      const act = action as { type?: string; direction?: 'up' | 'down' }
      if (act.type === 'HIGHLIGHT_MOVE') {
        moveLiveCallOption(applyScrollDirection(act.direction ?? 'down') === 'up' ? -1 : 1)
      } else if (act.type === 'SELECT_HIGHLIGHTED') {
        if (liveCall.selectedOption === 1) {
          const picked = liveCall.call
          dismissLiveCallAlert()
          setCustomVoiceIntent(null)
          setActiveSmsRecipient({
            name: picked.caller,
            address: picked.address || picked.caller,
          })
          ctx.startTurnRecording()
        } else {
          dismissLiveCallAlert()
        }
      } else if (act.type === 'GO_BACK') {
        dismissLiveCallAlert()
      }
      return { ...nav }
    }
    if (shouldShowFirstRunWelcome()) {
      const act = action as { type?: string }
      if (act.type === 'SINGLE_TAP') {
        dismissFirstRunWelcome()
      } else if (act.type === 'SELECT_HIGHLIGHTED' || act.type === 'GO_BACK') {
        triggerExitOm3gaHub()
      }
      return { ...nav, highlightedIndex: 0 }
    }
    if (isClearVoiceActive()) {
      const act = action as { type?: string }
      if (act.type === 'SELECT_HIGHLIGHTED' || act.type === 'GO_BACK') {
        void stopClearVoice()
      }
      return { ...nav }
    }
    if (isCopilotConversationActive()) {
      const act = action as { type?: string; direction?: 'up' | 'down' }
      if (act.type === 'HIGHLIGHT_MOVE' && act.direction) {
        const dir = applyScrollDirection(act.direction)
        if (dir === 'up') copilotConvScrollOffset += 2
        else copilotConvScrollOffset = Math.max(0, copilotConvScrollOffset - 2)
        return { ...nav }
      }
      if (act.type === 'SELECT_HIGHLIGHTED' || act.type === 'GO_BACK') {
        copilotConvScrollOffset = 0
        void stopCopilotConversation()
      }
      return { ...nav }
    }
    const shadeWidgets = getActiveShadeWidgets()
    if (shadeWidgets.length === 0) {
      shadeOpen = false
      shadeTabArmed = false
    }
    if ((action as { type?: string }).type === 'SINGLE_TAP') {
      if (isWithinCancelCooldown()) return nav
      const sc = getHubPrefs().singleTapAction
      if (currentView === 'home' && !shadeOpen) {
        if (homeFavIndex === -2 || homeFavIndex >= 0 || sc === 'off') {
          setCustomVoiceIntent(null)
          const favs = getFilledHomeFavorites()
          if (homeFavIndex >= 0 && homeFavIndex < favs.length) {
            const pickedFav = favs[homeFavIndex]!
            if (pickedFav === 'clearvoice') {
              void startClearVoice()
              return { ...nav }
            }
            if (pickedFav !== 'none') {
              launchedFromHome = true
              activeCategory = null
              const nextIdx = openModuleScreen(pickedFav, snapshot.sessions.length)
              return { ...nav, highlightedIndex: nextIdx }
            }
          }
          launchedFromHome = false
          activeCategory = null
          homeFavIndex = -1
          currentView = 'hub'
          const entries = buildRootHubEntries()
          const startIdx = entries.length > 1 && entries[0]?.kind === 'home' ? 1 : 0
          return { ...nav, highlightedIndex: startIdx }
        }
      }
      if (sc === 'off') return nav
      if (sc === 'home') {
        activeCategory = null
        currentView = 'home'
        return { ...nav, highlightedIndex: 0 }
      } else if (sc === 'back') {
        if (currentView === 'home') return nav
        action = { type: 'GO_BACK' } as typeof action
      } else if (sc === 'o3') {
        currentView = 'o3'
        setO3Cursor(0)
        void notifyO3GlassesConnected()
        if (!isO3Busy()) {
          setActiveSmsRecipient(null)
          setCustomVoiceIntent({ kind: 'o3-ask' })
          ctx.startNewRecording()
        }
        return { ...nav, highlightedIndex: 0 }
      } else if (sc === 'grok-new') {
        currentView = 'grok'
        setActiveGrokSessionId(null)
        if (!isGrokBusy()) {
          setActiveSmsRecipient(null)
          setCustomVoiceIntent({ kind: 'grok-ask', sessionId: null })
          ctx.startNewRecording()
        }
        return { ...nav, highlightedIndex: 1 }
      } else if (sc === 'note-new') {
        currentView = 'notes'
        activeNoteId = null
        noteActionMode = 'add'
        setActiveSmsRecipient(null)
        setCustomVoiceIntent({ kind: 'note-subject' })
        ctx.startNewRecording()
        return { ...nav, highlightedIndex: 1 }
      } else if (sc === 'crypto') {
        currentView = 'crypto'
        activeCryptoSymbol = null
        void refreshCryptoPrices()
        return { ...nav, highlightedIndex: 2 }
      } else if (sc === 'nav') {
        currentView = 'nav'
        return { ...nav, highlightedIndex: isNavActive() ? 0 : 1 }
      } else if (sc === 'calendar') {
        currentView = 'calendar'
        setActiveCalendarEventId(null)
        void refreshCalendarAgenda(true)
        return { ...nav, highlightedIndex: getEventsForRange().length > 0 ? 3 : 1 }
      } else if (sc === 'spanish') {
        currentView = 'spanish'
        spanishScrollOffset = 0
        return { ...nav, highlightedIndex: 2 }
      }
    }
    if (shadeOpen && shadeWidgets.length > 0) {
      const model = buildShadeModel(shadeWidgets)
      const maxRow = Math.max(0, model.items.length - 1)
      shadeRowIdx = Math.max(0, Math.min(shadeRowIdx, maxRow))
      if (action.type === 'HIGHLIGHT_MOVE') {
        shadeRowIdx = moveWithAccel(shadeRowIdx, action.direction, maxRow, 1)
        return { ...nav }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (isWithinCancelCooldown()) return nav
        const item = model.items[shadeRowIdx]
        if (!item) return nav
        if (item.kind === 'cycle-widget') {
          activeShadeWidgetIdx = (activeShadeWidgetIdx + 1) % shadeWidgets.length
          shadeRowIdx = 0
          const nextWid = shadeWidgets[activeShadeWidgetIdx]
          if (nextWid === 'media') void refreshMediaStatus()
          else if (nextWid === 'crypto') void refreshCryptoPrices()
          else if (nextWid === 'calendar') void refreshCalendarAgenda(false)
          return { ...nav }
        }
        if (item.kind === 'media-play') void sendMediaAction('play-pause')
        else if (item.kind === 'media-next') void sendMediaAction('next')
        else if (item.kind === 'media-prev') void sendMediaAction('prev')
        else if (item.kind === 'media-vol-up') void sendMediaAction('vol-up')
        else if (item.kind === 'media-vol-down') void sendMediaAction('vol-down')
        else if (item.kind === 'crypto-refresh') void refreshCryptoPrices()
        else if (item.kind === 'cal-open') {
          shadeOpen = false
          shadeTabArmed = false
          currentView = 'calendar'
          setActiveCalendarEventId(null)
          void refreshCalendarAgenda(true)
          return { ...nav, highlightedIndex: getEventsForRange().length > 0 ? 3 : 1 }
        } else if (item.kind === 'cal-event' && item.eventId) {
          shadeOpen = false
          shadeTabArmed = false
          currentView = 'calendar'
          setActiveCalendarEventId(item.eventId)
          return { ...nav, highlightedIndex: 0 }
        } else if (item.kind === 'crypto-open') {
          shadeOpen = false
          shadeTabArmed = false
          currentView = 'crypto'
          activeCryptoSymbol = null
          void refreshCryptoPrices()
          return { ...nav, highlightedIndex: getTrackedCoins().length > 0 ? 2 : 1 }
        } else if (item.kind === 'cv-start') {
          shadeOpen = false
          shadeTabArmed = false
          void startClearVoice()
          return { ...nav }
        } else if (item.kind === 'roll-up') {
          shadeOpen = false
          shadeTabArmed = false
          return { ...nav }
        }
        return { ...nav }
      }
      if (action.type === 'GO_BACK') {
        shadeOpen = false
        shadeTabArmed = false
        return { ...nav }
      }
      return nav
    }

    if (shadeWidgets.length > 0) {
      if (shadeTabArmed) {
        if (action.type === 'HIGHLIGHT_MOVE') {
          if (applyScrollDirection(action.direction) === 'down') {
            shadeTabArmed = false
          }
          return { ...nav }
        }
        if (action.type === 'SELECT_HIGHLIGHTED') {
          if (isWithinCancelCooldown()) return nav
          shadeTabArmed = false
          shadeOpen = true
          activeShadeWidgetIdx = activeShadeWidgetIdx % shadeWidgets.length
          shadeRowIdx = shadeWidgets.length > 1 ? 1 : 0
          const wid = shadeWidgets[activeShadeWidgetIdx]
          if (wid === 'media') void refreshMediaStatus()
          else if (wid === 'crypto') void refreshCryptoPrices()
          else if (wid === 'calendar') void refreshCalendarAgenda(false)
          return { ...nav }
        }
        if (action.type === 'GO_BACK') {
          shadeTabArmed = false
          return { ...nav }
        }
        return nav
      }
      if (
        action.type === 'HIGHLIGHT_MOVE' &&
        applyScrollDirection(action.direction) === 'up' &&
        isAtTopRow(nav.highlightedIndex)
      ) {
        shadeTabArmed = true
        return { ...nav }
      }
    }
    if (store.getState().hostedMode && !store.hasCompanionBridge() && isHostedUnlinkedModule(currentView)) {
      if (action.type === 'GO_BACK') {
        const ret = returnFromModule(currentView)
        return { ...nav, highlightedIndex: ret.index }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (isWithinCancelCooldown()) return nav
        const ret = returnFromModule(currentView)
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }
    if (currentView === 'search') {
      const turn = getLatestSearchTurn()
      const pageCount = Math.max(1, turn?.pages?.length ?? 1)
      if (action.type === 'HIGHLIGHT_MOVE') {
        const cur = Math.max(0, Math.min(getSearchCursor(), pageCount))
        const effDir = applyScrollDirection(action.direction)
        const delta = effDir === 'up' ? -1 : 1
        const next = Math.max(0, Math.min(pageCount, cur + delta))
        setSearchCursor(next)
        return { ...nav, highlightedIndex: next }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (isWithinCancelCooldown()) return nav
        const cur = Math.max(0, Math.min(getSearchCursor(), pageCount))
        if (cur === pageCount) {
          goBackGlassView()
          return { ...nav, highlightedIndex: 0 }
        }
        if (!isSearchBusy()) {
          setCustomVoiceIntent({ kind: 'search-ask' })
          ctx.startNewRecording()
        }
        return nav
      }
      if (action.type === 'GO_BACK') {
        goBackGlassView()
        return { ...nav, highlightedIndex: 0 }
      }
      return nav
    }
    if (currentView === 'o3') {
      const turn = getLatestO3Turn()
      const pageCount = Math.max(1, turn?.pages?.length ?? 1)
      if (action.type === 'HIGHLIGHT_MOVE') {
        const cur = Math.max(0, Math.min(getO3Cursor(), pageCount))
        const delta = action.direction === 'up' ? -1 : 1
        const next = Math.max(0, Math.min(pageCount, cur + delta))
        setO3Cursor(next)
        return { ...nav, highlightedIndex: next }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (isWithinCancelCooldown()) return nav
        const cur = Math.max(0, Math.min(getO3Cursor(), pageCount))
        if (cur === pageCount) {
          const ret = returnFromModule('o3')
          return { ...nav, highlightedIndex: ret.index }
        }
        if (!isO3Busy()) {
          setCustomVoiceIntent({ kind: 'o3-ask' })
          ctx.startNewRecording()
        }
        return nav
      }
      if (action.type === 'GO_BACK') {
        const ret = returnFromModule('o3')
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }

    if (currentView === 'grok') {
      const activeId = getActiveGrokSessionId()
      if (activeId || isGrokBusy()) {
        const active = getActiveGrokSession()
        const pages = getGrokDisplayPages()
        const pageCount = Math.max(1, pages?.length ?? 1)
        const canDelete = Boolean(active) && !isGrokBusy()
        const maxCur = canDelete ? pageCount + 1 : pageCount

        if (action.type === 'HIGHLIGHT_MOVE') {
          const cur = Math.max(0, Math.min(getGrokCursor(), maxCur))
          const delta = action.direction === 'up' ? -1 : 1
          const next = Math.max(0, Math.min(maxCur, cur + delta))
          setGrokCursor(next)
          return { ...nav, highlightedIndex: next }
        }
        if (action.type === 'SELECT_HIGHLIGHTED') {
          if (isWithinCancelCooldown()) return nav
          const cur = Math.max(0, Math.min(getGrokCursor(), maxCur))
          if (cur === pageCount) {
            setActiveGrokSessionId(null)
            return { ...nav, highlightedIndex: 1 }
          }
          if (canDelete && active && cur === pageCount + 1) {
            void deleteGrokSession(active.id)
            return { ...nav, highlightedIndex: 1 }
          }
          if (!isGrokBusy()) {
            const sid = active ? active.id : null
            setCustomVoiceIntent({ kind: 'grok-ask', sessionId: sid })
            ctx.startNewRecording()
          }
          return nav
        }
        if (action.type === 'GO_BACK') {
          setActiveGrokSessionId(null)
          return { ...nav, highlightedIndex: 1 }
        }
        return nav
      }

      const wiredSlots = getWiredAiSlots()
      if (wiredSlots.length > 1 && !getActiveAiSlotId()) {
        const totalSlots = wiredSlots.length + 1
        if (action.type === 'HIGHLIGHT_MOVE') {
          return {
            ...nav,
            highlightedIndex: moveWithAccel(
              nav.highlightedIndex,
              action.direction,
              Math.max(0, totalSlots - 1),
              3
            ),
          }
        }
        if (action.type === 'SELECT_HIGHLIGHTED') {
          if (nav.highlightedIndex === 0) {
            setActiveAiSlotId(null)
            const ret = returnFromModule('grok')
            return { ...nav, highlightedIndex: ret.index }
          }
          const chosen = wiredSlots[nav.highlightedIndex - 1]
          if (chosen) {
            setActiveAiSlotId(chosen.id)
            return { ...nav, highlightedIndex: 1 }
          }
          return nav
        }
        if (action.type === 'GO_BACK') {
          setActiveAiSlotId(null)
          const ret = returnFromModule('grok')
          return { ...nav, highlightedIndex: ret.index }
        }
        return nav
      }

      const sessions = getGrokSessions()
      const totalItems = sessions.length + 2
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(
            nav.highlightedIndex,
            action.direction,
            Math.max(0, totalItems - 1),
            3
          ),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          if (wiredSlots.length > 1) {
            setActiveAiSlotId(null)
            return { ...nav, highlightedIndex: 1 }
          }
          setActiveAiSlotId(null)
          const ret = returnFromModule('grok')
          return { ...nav, highlightedIndex: ret.index }
        }
        if (nav.highlightedIndex === 1) {
          if (isWithinCancelCooldown()) return nav
          setActiveSmsRecipient(null)
          setCustomVoiceIntent({ kind: 'grok-ask', sessionId: null })
          ctx.startNewRecording()
          return nav
        }
        const picked = sessions.at(nav.highlightedIndex - 2)
        if (picked) {
          setActiveGrokSessionId(picked.id)
          setGrokCursor(0)
          return { ...nav, highlightedIndex: 0 }
        }
        return nav
      }
      if (action.type === 'GO_BACK') {
        if (wiredSlots.length > 1) {
          setActiveAiSlotId(null)
          return { ...nav, highlightedIndex: 1 }
        }
        setActiveAiSlotId(null)
        const ret = returnFromModule('grok')
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }

    if (currentView === 'email') {
      const activeAcctId = getActiveEmailAccountId()
      const detail = getActiveEmailMessage()
      if (detail && activeAcctId) {
        const pageCount = Math.max(1, detail.pages.length)
        if (action.type === 'HIGHLIGHT_MOVE') {
          const cur = Math.max(0, Math.min(getEmailCursor(), pageCount))
          const next = Math.max(0, Math.min(pageCount, cur + (action.direction === 'up' ? -1 : 1)))
          setEmailCursor(next)
          return { ...nav, highlightedIndex: next }
        }
        if (action.type === 'SELECT_HIGHLIGHTED') {
          if (isWithinCancelCooldown()) return nav
          const cur = Math.max(0, Math.min(getEmailCursor(), pageCount))
          if (cur === pageCount) {
            closeActiveEmailMessage()
            return { ...nav, highlightedIndex: 1 }
          }
          if (!isEmailBusy()) {
            setCustomVoiceIntent({
              kind: 'email-reply',
              accountId: activeAcctId,
              to: detail.replyToAddress || detail.fromAddress,
              subject: detail.subject,
              messageId: detail.messageId,
              references: detail.references,
            })
            ctx.startNewRecording()
          }
          return nav
        }
        if (action.type === 'GO_BACK') {
          closeActiveEmailMessage()
          return { ...nav, highlightedIndex: 1 }
        }
        return nav
      }

      if (activeAcctId) {
        const msgs = getEmailInbox()
        const total = msgs.length + 1
        if (action.type === 'HIGHLIGHT_MOVE') {
          return { ...nav, highlightedIndex: moveWithAccel(nav.highlightedIndex, action.direction, Math.max(0, total - 1), 3) }
        }
        if (action.type === 'SELECT_HIGHLIGHTED') {
          if (nav.highlightedIndex === 0) {
            closeActiveEmailAccount()
            return { ...nav, highlightedIndex: 1 }
          }
          const picked = msgs[nav.highlightedIndex - 1]
          if (picked && !isEmailBusy()) {
            void openEmailMessageDetail(activeAcctId, picked.uid)
          }
          return nav
        }
        if (action.type === 'GO_BACK') {
          closeActiveEmailAccount()
          return { ...nav, highlightedIndex: 1 }
        }
        return nav
      }

      const accts = getEmailAccounts()
      const total = accts.length + 1
      if (action.type === 'HIGHLIGHT_MOVE') {
        return { ...nav, highlightedIndex: moveWithAccel(nav.highlightedIndex, action.direction, Math.max(0, total - 1), 1) }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          const ret = returnFromModule('email')
          return { ...nav, highlightedIndex: ret.index }
        }
        const picked = accts[nav.highlightedIndex - 1]
        if (picked && !isEmailBusy()) {
          void openEmailAccountInbox(picked.id)
          return { ...nav, highlightedIndex: 1 }
        }
        return nav
      }
      if (action.type === 'GO_BACK') {
        const ret = returnFromModule('email')
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }

    if (currentView === 'home') {
      const favs = getFilledHomeFavorites()
      if (favs.length === 0) {
        if (homeFavIndex >= 0) homeFavIndex = -1
      } else if (homeFavIndex >= favs.length) {
        homeFavIndex = favs.length - 1
      }
      if (action.type === 'HIGHLIGHT_MOVE') {
        const dir = applyScrollDirection(action.direction)
        if (dir === 'down') {
          if (homeFavIndex === -2) {
            homeFavIndex = -1
          } else if (favs.length > 0) {
            homeFavIndex = homeFavIndex < 0 ? 0 : Math.min(favs.length - 1, homeFavIndex + 1)
          }
        } else {
          if (homeFavIndex > 0) {
            homeFavIndex = homeFavIndex - 1
          } else if (homeFavIndex === 0) {
            homeFavIndex = -1
          } else if (homeFavIndex === -1) {
            homeFavIndex = -2
          }
        }
        return { ...nav }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (isWithinCancelCooldown()) return nav
        setCustomVoiceIntent(null)
        triggerExitOm3gaHub()
        return { ...nav }
      }
      if (action.type === 'GO_BACK') {
        triggerExitOm3gaHub()
        return { ...nav }
      }
      return nav
    }

    if (currentView === 'hub') {
      const entries = buildRootHubEntries()
      const maxIdx = Math.max(0, entries.length - 1)
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(
            Math.min(nav.highlightedIndex, maxIdx),
            action.direction,
            maxIdx,
            1
          ),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (isWithinCancelCooldown()) return nav
        setCustomVoiceIntent(null)
        const clamped = Math.max(0, Math.min(nav.highlightedIndex, maxIdx))
        const entry = entries[clamped]
        if (!entry) return nav
        if (entry.kind === 'home') {
          launchedFromHome = false
          activeCategory = null
          currentView = 'home'
          homeFavIndex = -1
          return { ...nav, highlightedIndex: 0 }
        }
        if (entry.kind === 'advanced') {
          launchedFromHome = false
          activeCategory = null
          currentView = 'advanced'
          return { ...nav, highlightedIndex: 1 }
        }
        if (entry.kind === 'exit') {
          triggerExitOm3gaHub()
          return { ...nav }
        }
        if (entry.kind === 'category') {
          launchedFromHome = false
          activeCategory = entry.catId
          currentView = 'category'
          return { ...nav, highlightedIndex: 1 }
        }
        launchedFromHome = false
        activeCategory = null
        const nextIdx = openModuleScreen(entry.modId, snapshot.sessions.length)
        return { ...nav, highlightedIndex: nextIdx }
      }
      if (action.type === 'GO_BACK') {
        launchedFromHome = false
        activeCategory = null
        currentView = 'home'
        homeFavIndex = -1
        return { ...nav, highlightedIndex: 0 }
      }
      return nav
    }

    if (currentView === 'category') {
      if (!activeCategory) {
        currentView = 'hub'
        return { ...nav, highlightedIndex: 0 }
      }
      const members = getVisibleCategoryMembers(activeCategory)
      const maxIdx = members.length
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(
            Math.min(nav.highlightedIndex, maxIdx),
            action.direction,
            maxIdx,
            1
          ),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (isWithinCancelCooldown()) return nav
        setCustomVoiceIntent(null)
        const clamped = Math.max(0, Math.min(nav.highlightedIndex, maxIdx))
        if (clamped === 0) {
          const catToFind = activeCategory
          activeCategory = null
          currentView = 'hub'
          const rootEntries = buildRootHubEntries()
          const rIdx = rootEntries.findIndex(
            (e) => e.kind === 'category' && e.catId === catToFind
          )
          return { ...nav, highlightedIndex: rIdx >= 0 ? rIdx : 0 }
        }
        const pickedMod = members[clamped - 1]
        if (pickedMod) {
          const nextIdx = openModuleScreen(pickedMod, snapshot.sessions.length)
          return { ...nav, highlightedIndex: nextIdx }
        }
      }
      if (action.type === 'GO_BACK') {
        const catToFind = activeCategory
        activeCategory = null
        currentView = 'hub'
        const rootEntries = buildRootHubEntries()
        const rIdx = rootEntries.findIndex(
          (e) => e.kind === 'category' && e.catId === catToFind
        )
        return { ...nav, highlightedIndex: rIdx >= 0 ? rIdx : 0 }
      }
      return nav
    }

    if (currentView === 'calendar') {
      const activeEv = getActiveCalendarEvent()
      if (activeEv) {
        const acts = buildCalendarDetailActions(activeEv)
        const maxAct = Math.max(0, acts.length - 1)
        if (action.type === 'HIGHLIGHT_MOVE') {
          return {
            ...nav,
            highlightedIndex: moveWithAccel(nav.highlightedIndex, action.direction, maxAct, 1),
          }
        }
        if (action.type === 'SELECT_HIGHLIGHTED') {
          if (isWithinCancelCooldown()) return nav
          const pickedAct = acts[Math.max(0, Math.min(nav.highlightedIndex, maxAct))]
          if (!pickedAct || pickedAct.id === 'back') {
            setActiveCalendarEventId(null)
            return { ...nav, highlightedIndex: 3 }
          }
          if (pickedAct.id === 'nav' && activeEv.location) {
            setActiveCalendarEventId(null)
            currentView = 'nav'
            void startDriveNavigation(activeEv.location)
            return { ...nav, highlightedIndex: 0 }
          }
          if (pickedAct.id === 'delete') {
            const delId = activeEv.id
            setActiveCalendarEventId(null)
            void deleteCalendarEvent(delId)
            return { ...nav, highlightedIndex: 1 }
          }
        }
        if (action.type === 'GO_BACK') {
          setActiveCalendarEventId(null)
          return { ...nav, highlightedIndex: 3 }
        }
        return nav
      }

      const events = getEventsForRange()
      const maxRow = 2 + events.length
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(nav.highlightedIndex, action.direction, maxRow, 2),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (isWithinCancelCooldown()) return nav
        const idx = Math.max(0, Math.min(nav.highlightedIndex, maxRow))
        if (idx === 0) {
          const ret = returnFromModule('calendar')
          return { ...nav, highlightedIndex: ret.index }
        }
        if (idx === 1) {
          cycleCalendarRange()
          return { ...nav, highlightedIndex: 1 }
        }
        if (idx === 2) {
          setActiveSmsRecipient(null)
          setCustomVoiceIntent({ kind: 'cal-add' })
          ctx.startNewRecording()
          return nav
        }
        const pickedEv = events[idx - 3]
        if (pickedEv) {
          setActiveCalendarEventId(pickedEv.id)
          return { ...nav, highlightedIndex: pickedEv.location ? 1 : 0 }
        }
      }
      if (action.type === 'GO_BACK') {
        const ret = returnFromModule('calendar')
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }

    if (currentView === 'nav') {
      if (isNavBusy() && !isNavActive()) {
        if (action.type === 'SELECT_HIGHLIGHTED' || action.type === 'GO_BACK') {
          stopDriveNavigation()
          const ret = returnFromModule('nav')
          return { ...nav, highlightedIndex: ret.index }
        }
        return nav
      }

      if (isNavActive()) {
        if (action.type === 'GO_BACK') {
          const ret = returnFromModule('nav')
          return { ...nav, highlightedIndex: ret.index }
        }
        return nav
      }

      const idleRows = buildDriveNavIdleRows()
      const maxIdle = Math.max(0, idleRows.length - 1)
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(nav.highlightedIndex, action.direction, maxIdle, 2),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (isWithinCancelCooldown()) return nav
        const item = idleRows[Math.max(0, Math.min(nav.highlightedIndex, maxIdle))]
        if (!item || item.kind === 'back') {
          const ret = returnFromModule('nav')
          return { ...nav, highlightedIndex: ret.index }
        }
        if (item.kind === 'voice') {
          setActiveSmsRecipient(null)
          setCustomVoiceIntent({ kind: 'nav-dest' })
          ctx.startNewRecording()
          return nav
        }
        if (item.kind === 'place' || item.kind === 'recent') {
          void startDriveNavigation(item.query)
          return { ...nav, highlightedIndex: 0 }
        }
      }
      if (action.type === 'GO_BACK') {
        const ret = returnFromModule('nav')
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }

    if (currentView === 'advanced') {
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(nav.highlightedIndex, action.direction, 2, 1),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          currentView = 'hub'
          return { ...nav, highlightedIndex: Math.max(0, buildRootHubEntries().length - 1) }
        }
        if (nav.highlightedIndex === 1) {
          currentView = 'adv-crypto'
          return { ...nav, highlightedIndex: 1 }
        }
        if (nav.highlightedIndex === 2) {
          currentView = 'adv-conn'
          return { ...nav, highlightedIndex: 1 }
        }
      }
      if (action.type === 'GO_BACK') {
        currentView = 'hub'
        return { ...nav, highlightedIndex: Math.max(0, buildRootHubEntries().length - 1) }
      }
      return nav
    }

    if (currentView === 'adv-crypto') {
      const catalog = getAllCatalogCoins()
      const maxIdx = catalog.length
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(nav.highlightedIndex, action.direction, maxIdx, 2),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          currentView = 'advanced'
          return { ...nav, highlightedIndex: 1 }
        }
        const coin = catalog[nav.highlightedIndex - 1]
        if (coin) {
          toggleCryptoSymbol(coin.symbol)
          return nav
        }
      }
      if (action.type === 'GO_BACK') {
        currentView = 'advanced'
        return { ...nav, highlightedIndex: 1 }
      }
      return nav
    }

    if (currentView === 'adv-conn') {
      const prefs = getHubPrefs()
      const maxIdx = prefs.connectionOverridesEnabled ? 2 : 1
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(
            Math.min(nav.highlightedIndex, maxIdx),
            action.direction,
            maxIdx,
            1
          ),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          currentView = 'advanced'
          return { ...nav, highlightedIndex: 2 }
        }
        if (nav.highlightedIndex === 1) {
          const nextOn = !prefs.connectionOverridesEnabled
          updateHubPrefs({ connectionOverridesEnabled: nextOn })
          return { ...nav, highlightedIndex: 1 }
        }
        if (nav.highlightedIndex === 2 && prefs.connectionOverridesEnabled) {
          cycleConnMode()
          return nav
        }
      }
      if (action.type === 'GO_BACK') {
        currentView = 'advanced'
        return { ...nav, highlightedIndex: 2 }
      }
      return nav
    }

    if (currentView === 'terminals') {
      const sessions = snapshot.sessions
      const totalItems = sessions.length + 1
      if (action.type === 'HIGHLIGHT_MOVE') {
        const nextIdx = moveWithAccel(
          nav.highlightedIndex,
          action.direction,
          Math.max(0, totalItems - 1),
          3
        )
        return { ...nav, highlightedIndex: nextIdx }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          const ret = returnFromModule('terminals')
          return { ...nav, highlightedIndex: ret.index }
        }
        const picked = sessions.at(nav.highlightedIndex - 1)
        if (picked) {
          currentView = 'terminal'
          expandedMsg = null
          setActiveSmsRecipient(null)
          ctx.openSessionById(picked.id)
          ctx.hideSidebar()
          return { ...nav, highlightedIndex: 1 }
        }
      }
      return nav
    }

    if (currentView === 'crypto') {
      const menuRows = buildCryptoMenuRows()

      if (activeCryptoSymbol) {
        if (action.type === 'SELECT_HIGHLIGHTED' || action.type === 'GO_BACK') {
          const prevIdx = Math.max(
            2,
            menuRows.findIndex(
              (r) => r.kind === 'coin' && r.symbol === activeCryptoSymbol
            )
          )
          activeCryptoSymbol = null
          return { ...nav, highlightedIndex: prevIdx }
        }
        return nav
      }

      const maxIdx = Math.max(0, menuRows.length - 1)
      const curIdx = Math.max(0, Math.min(nav.highlightedIndex, maxIdx))

      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(curIdx, action.direction, maxIdx, 2),
        }
      }

      if (action.type === 'SELECT_HIGHLIGHTED') {
        const picked = menuRows[curIdx]
        if (!picked) return nav
        if (picked.kind === 'back') {
          const ret = returnFromModule('crypto')
          return { ...nav, highlightedIndex: ret.index }
        }
        if (
          picked.kind === 'portfolio-toggle' ||
          picked.kind === 'portfolio-account' ||
          picked.kind === 'portfolio-coin' ||
          picked.kind === 'portfolio-empty'
        ) {
          cryptoPortfolioOpen = !cryptoPortfolioOpen
          return { ...nav, highlightedIndex: 1 }
        }
        if (picked.kind === 'settings') {
          currentView = 'adv-crypto'
          return { ...nav, highlightedIndex: 1 }
        }
        if (picked.kind === 'refresh') {
          void refreshCryptoPrices()
          void syncAllPortfolioSources(true)
          return nav
        }
        if (picked.kind === 'coin') {
          activeCryptoSymbol = picked.symbol
          return { ...nav, highlightedIndex: 0 }
        }
      }

      if (action.type === 'GO_BACK') {
        if (cryptoPortfolioOpen) {
          cryptoPortfolioOpen = false
          return { ...nav, highlightedIndex: 1 }
        }
        const ret = returnFromModule('crypto')
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }

    if (currentView === 'notes') {
      const notes = getCachedNotes()
      const totalItems = notes.length + 2
      if (activeNoteId) {
        const curNote = notes.find((n) => n.id === activeNoteId)
        const wrappedLen = curNote
          ? wrapText(curNote.body, FULL_COLS, '│ ').length
          : 0
        const maxOff = Math.max(0, wrappedLen - 6)
        if (action.type === 'HIGHLIGHT_MOVE') {
          if (action.direction === 'down') {
            if (noteActionMode === 'back') {
              noteActionMode = 'add'
            } else if (noteActionMode === 'add') {
              if (detailScrollOffset < maxOff) {
                detailScrollOffset = Math.min(maxOff, detailScrollOffset + 3)
              } else {
                noteActionMode = 'delete'
              }
            }
          } else {
            if (noteActionMode === 'delete') {
              noteActionMode = 'add'
            } else if (noteActionMode === 'add') {
              if (detailScrollOffset > 0) {
                detailScrollOffset = Math.max(0, detailScrollOffset - 3)
              } else {
                noteActionMode = 'back'
              }
            }
          }
          const hIdx =
            noteActionMode === 'back' ? 0 : noteActionMode === 'add' ? 1 : 2
          return { ...nav, highlightedIndex: hIdx }
        }
        if (action.type === 'SELECT_HIGHLIGHTED') {
          if (noteActionMode === 'add') {
            if (isWithinCancelCooldown() || !curNote) return nav
            setActiveSmsRecipient(null)
            setCustomVoiceIntent({
              kind: 'note-append',
              noteId: curNote.id,
              subject: curNote.subject,
            })
            ctx.startNewRecording()
            return nav
          }
          if (noteActionMode === 'delete') {
            const idToDel = activeNoteId
            activeNoteId = null
            noteActionMode = 'add'
            detailScrollOffset = 0
            void removeNoteItem(idToDel)
            return { ...nav, highlightedIndex: 1 }
          }
          activeNoteId = null
          noteActionMode = 'add'
          detailScrollOffset = 0
          return { ...nav, highlightedIndex: 1 }
        }
        return nav
      }

      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(
            nav.highlightedIndex,
            action.direction,
            Math.max(0, totalItems - 1),
            4
          ),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          const ret = returnFromModule('notes')
          return { ...nav, highlightedIndex: ret.index }
        }
        if (nav.highlightedIndex === 1) {
          if (isWithinCancelCooldown()) return nav
          setActiveSmsRecipient(null)
          setCustomVoiceIntent({ kind: 'note-subject' })
          ctx.startNewRecording()
          return nav
        }
        const picked = notes.at(nav.highlightedIndex - 2)
        if (picked) {
          activeNoteId = picked.id
          noteActionMode = 'add'
          detailScrollOffset = 0
          return { ...nav, highlightedIndex: 0 }
        }
        return nav
      }
      return nav
    }

    if (currentView === 'spanish') {
      const bodyLen = buildCopilotBodyLines().length
      const maxScroll = Math.max(0, bodyLen - 4)

      if (action.type === 'HIGHLIGHT_MOVE') {
        const dir = applyScrollDirection(action.direction)
        if (dir === 'down') {
          if (nav.highlightedIndex < 3) {
            return { ...nav, highlightedIndex: nav.highlightedIndex + 1 }
          }
          if (spanishScrollOffset < maxScroll) {
            spanishScrollOffset = Math.min(maxScroll, spanishScrollOffset + 2)
          }
          return { ...nav, highlightedIndex: 3 }
        } else {
          if (nav.highlightedIndex === 3 && spanishScrollOffset > 0) {
            spanishScrollOffset = Math.max(0, spanishScrollOffset - 2)
            return { ...nav, highlightedIndex: 3 }
          }
          return { ...nav, highlightedIndex: Math.max(0, nav.highlightedIndex - 1) }
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          setCustomVoiceIntent(null)
          const ret = returnFromModule('spanish')
          return { ...nav, highlightedIndex: ret.index }
        }
        if (nav.highlightedIndex === 1) {
          spanishScrollOffset = 0
          cycleCopilotLang()
          return { ...nav, highlightedIndex: 1 }
        }
        if (isWithinCancelCooldown()) return nav
        setActiveSmsRecipient(null)
        spanishScrollOffset = 0
        if (nav.highlightedIndex === 2) {
          setCustomVoiceIntent({ kind: 'spanish-them' })
          ctx.startNewRecording()
          return nav
        }
        if (nav.highlightedIndex === 3) {
          setCustomVoiceIntent({ kind: 'spanish-say' })
          ctx.startNewRecording()
          return nav
        }
      }
      if (action.type === 'GO_BACK') {
        setCustomVoiceIntent(null)
        const ret = returnFromModule('spanish')
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }

    if (currentView === 'messages') {
      const threads = buildThreads()
      const totalItems = threads.length + 1
      if (activeThreadContact) {
        const thread = threads.find((t) => t.id === activeThreadContact || t.contact === activeThreadContact)
        if (action.type === 'HIGHLIGHT_MOVE') {
          threadErrDismissed = true
          const dir = applyScrollDirection(action.direction)
          const step = calcStep(dir, 3)
          if (dir === 'up') {
            if (lastThreadMaxScroll > 0 && threadScrollOffset < lastThreadMaxScroll) {
              threadScrollOffset = Math.min(lastThreadMaxScroll, threadScrollOffset + step)
            }
            threadReplyArmed = false
          } else {
            if (threadScrollOffset > 0) {
              threadScrollOffset = Math.max(0, threadScrollOffset - step)
              threadReplyArmed = threadScrollOffset === 0
            } else {
              threadReplyArmed = true
            }
          }
          return { ...nav, highlightedIndex: threadReplyArmed ? 1 : 0 }
        }
        if (action.type === 'SELECT_HIGHLIGHTED') {
          threadErrDismissed = true
          if (!threadReplyArmed) {
            activeThreadContact = null
            threadReplyArmed = true
            threadScrollOffset = 0
            return { ...nav, highlightedIndex: 0 }
          }
          if (isWithinCancelCooldown()) return nav
          if (thread) {
            setCustomVoiceIntent(null)
            setActiveSmsRecipient({
              name: thread.contact,
              address: thread.replyAddress,
            })
            ctx.startTurnRecording()
          }
          return { ...nav }
        }
        if (action.type === 'GO_BACK') {
          threadErrDismissed = true
          activeThreadContact = null
          threadReplyArmed = true
          threadScrollOffset = 0
          return { ...nav, highlightedIndex: 0 }
        }
        return nav
      }
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(
            nav.highlightedIndex,
            action.direction,
            Math.max(0, totalItems - 1),
            4
          ),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          const ret = returnFromModule('messages')
          return { ...nav, highlightedIndex: ret.index }
        }
        const picked = threads.at(nav.highlightedIndex - 1)
        if (picked) {
          activeThreadContact = picked.id
          threadReplyArmed = true
          threadScrollOffset = 0
          return { ...nav, highlightedIndex: 1 }
        }
        return nav
      }
      if (action.type === 'GO_BACK') {
        const ret = returnFromModule('messages')
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }

    if (currentView === 'voice-commands') {
      const VISIBLE_ROWS = 8
      const maxScroll = Math.max(0, VOICE_COMMANDS_LIST.length - VISIBLE_ROWS)
      if (action.type === 'HIGHLIGHT_MOVE') {
        const step = Math.max(1, calcStep(action.direction, 3))
        voiceCmdsScrollOffset = Math.max(
          0,
          Math.min(
            maxScroll,
            voiceCmdsScrollOffset + (action.direction === 'down' ? step : -step)
          )
        )
        return { ...nav, highlightedIndex: voiceCmdsScrollOffset }
      }
      if (action.type === 'SELECT_HIGHLIGHTED' || action.type === 'GO_BACK') {
        currentView = voiceCmdsReturnView
        voiceCmdsScrollOffset = 0
        return { ...nav, highlightedIndex: 0 }
      }
      return nav
    }
    if (currentView === 'calls') {
      const calls = buildVerifiedCalls()
      const totalItems = calls.length + 1
      if (action.type === 'HIGHLIGHT_MOVE') {
        return {
          ...nav,
          highlightedIndex: moveWithAccel(
            nav.highlightedIndex,
            action.direction,
            Math.max(0, totalItems - 1),
            4
          ),
        }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        if (nav.highlightedIndex === 0) {
          const ret = returnFromModule('calls')
          return { ...nav, highlightedIndex: ret.index }
        }
        if (isWithinCancelCooldown()) return nav
        const picked = calls.at(nav.highlightedIndex - 1)
        if (picked) {
          setCustomVoiceIntent(null)
          setActiveSmsRecipient({
            name: picked.caller,
            address: picked.address || picked.caller,
          })
          ctx.startTurnRecording()
        }
        return { ...nav }
      }
      if (action.type === 'GO_BACK') {
        const ret = returnFromModule('calls')
        return { ...nav, highlightedIndex: ret.index }
      }
      return nav
    }
    const messages = parseMessages(snapshot.transcript)
    const totalItems = messages.length + 2
    if (expandedMsg) {
      if (action.type === 'HIGHLIGHT_MOVE') {
        const step = calcStep(action.direction, 3) * 5
        detailScrollOffset = Math.max(
          0,
          detailScrollOffset + (action.direction === 'down' ? step : -step)
        )
        return { ...nav, highlightedIndex: detailScrollOffset }
      }
      if (action.type === 'SELECT_HIGHLIGHTED') {
        expandedMsg = null
        detailScrollOffset = 0
        return { ...nav, highlightedIndex: 2 }
      }
      return nav
    }
    if (action.type === 'HIGHLIGHT_MOVE') {
      return {
        ...nav,
        highlightedIndex: moveWithAccel(
          nav.highlightedIndex,
          action.direction,
          Math.max(0, totalItems - 1),
          4
        ),
      }
    }
    if (action.type === 'SELECT_HIGHLIGHTED') {
      if (nav.highlightedIndex === 0) {
        currentView = 'terminals'
        const idx = snapshot.sessions.findIndex(
          (s) => s.id === snapshot.activeSessionId
        )
        return { ...nav, highlightedIndex: idx >= 0 ? idx + 1 : 1 }
      }
      if (nav.highlightedIndex === 1) {
        if (isWithinCancelCooldown()) return nav
        setCustomVoiceIntent(null)
        setActiveSmsRecipient(null)
        ctx.startTurnRecording()
        return nav
      }
      if (nav.highlightedIndex >= 2) {
        const picked = [...messages].reverse().at(nav.highlightedIndex - 2)
        if (picked) {
          expandedMsg = picked
          detailScrollOffset = 0
          return { ...nav, highlightedIndex: 0 }
        }
      }
      return nav
    }
    return nav
  },
}

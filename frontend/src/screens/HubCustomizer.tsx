import { MovieModeFullScreenHost, openMovieModeController } from './MovieModeController'
import { useAppState } from '../store'
import { useEffect, useState, useRef } from 'react'
import { Badge, Button, Select, Divider, type SelectOption } from 'even-toolkit/web'
import { CalendarManagerCard } from './CalendarManagerCard'
import { MarkdownSyncCard } from './MarkdownSyncCard'
import { NavManagerCard } from './NavManagerCard'
import { PortfolioManagerCard } from './PortfolioManagerCard'
import {
  ALL_HUB_MODULES, ALL_SHADE_WIDGETS, HUB_CATEGORIES,
  getHubPrefs, updateHubPrefs, resetHubPrefs, subscribeHubConfig,
  formatBatteryPill, buildAiInstallerPrompt,
  type HubModuleId, type ShadeWidgetId, type HubLayoutMode,
  type HeaderPillMode, type BatteryDisplayMode, type TempUnit,
  type InputProfile, type SingleTapShortcut,
  HOME_FAVORITE_OPTIONS,
  getHomeFavoriteShortLabel,
  type HomeFavoriteId,
} from '../hubConfig'
import {
  subscribeMedia, refreshMediaStatus, getMediaStatus, setMediaTarget, type MediaTargetPref,
} from '../mediaClient'
import {
  subscribeVoiceWake, getVoiceWakeStatus, toggleVoiceWakeFromUi, VOICE_COMMANDS_LIST,
} from '../voiceWakeClient'
import {
  getClearVoiceState,
  subscribeClearVoice,
  setClearVoiceGate,
  toggleClearVoiceSelfFilter,
  toggleClearVoiceDimOwnVoice,
  setClearVoicePrintThreshold,
  refreshVoiceprintStatus,
  enrollSelfVoiceprint,
  clearSelfVoiceprint,
  toggleClearVoiceClearView,
  toggleClearVoiceSaveOnExit,
  startClearVoice,
  startMovieMode,
  stopClearVoice,
  clearClearVoiceTranscript,
  type ClearVoiceGate,
} from '../clearVoiceClient'
import {
  getAllCatalogCoins,
  getEnabledSymbols,
  toggleCryptoSymbol,
  addCustomCryptoCoin,
  removeCustomCryptoCoin,
  getCoinQuote,
  formatPriceShort,
  formatPctShort,
  refreshCryptoPrices,
  subscribeCrypto,
} from '../cryptoClient'
import {
  getConnMode,
  setConnMode,
  isPcOnline,
  subscribeOffline,
  type ConnMode,
} from '../offlineEngine'
import {
  COPILOT_LANGS,
  getCopilotLang,
  setCopilotLang,
  getCopilotLangMeta,
  getEnabledCopilotLangs,
  setEnabledCopilotLangs,
  toggleCopilotLang,
  subscribeCopilotLangs,
  getLatestSpanishResult,
  getCopilotHistory,
  clearLatestSpanish,
  isSpanishBusy,
  translateSpanish,
  type CopilotLang,
  type SpanishResult,
} from '../hubExtrasClient'
import {
  speakCopilotText,
  stopCopilotSpeech,
  unlockCopilotAudio,
  getCopilotTtsState,
  subscribeCopilotTts,
} from '../copilotTts'
import {
  startCopilotConversation,
  stopCopilotConversation,
  getCopilotConversationState,
  subscribeCopilotConversation,
  setCopilotConversationLang,
  clearCopilotConversationHistory,
} from '../copilotConversationClient'
import { OM3GA_CONFIG } from '../om3gaConfig'
import { BiometricConsentModal } from './BiometricConsentModal'
import {
  isDisplayOff,
  setDisplayOff,
  getBrightnessError,
  subscribeDisplayState,
  validateBrightnessForClearVoice,
  type DisplayBrightnessLevel,
} from '../displayState'
import { Connect, TerminalSessionsPanel } from './Connect'
import {
  redeemInviteCode,
  getLastInviteNotice,
  clearLastInviteNotice,
  subscribeInviteNotice,
} from '../inviteClient'
import { HostedModuleNotice } from './HostedModuleNotice'
import { SettingsCard } from './Settings'
import { AiAssistantCard } from './AiAssistantCard'
import { VoiceNotesCard } from './VoiceNotesCard'
import { SavedMdFilesCard, HomeSavedFilesBadge, MdAutoSaveBar } from './SavedMdFilesCard'
import { type MdFileSource } from '../mdFilesClient'
import { saveClearVoiceTranscriptToMdNow } from '../clearVoiceClient'
import { saveCopilotConversationToMdNow } from '../copilotConversationClient'
import { PaidServicesCard } from './PaidServicesCard'

type PhoneTab =
  | 'home'
  | 'clearvoice'
  | 'widgets'
  | 'ai'
  | 'copilot'
  | 'nav'
  | 'notes'
  | 'files'
  | 'crypto'
  | 'settings'
  | 'advanced'
  | 'adv-apps'

const EVERYDAY_MENU_MODULES: HubModuleId[] = ['grok', 'spanish', 'nav', 'notes', 'crypto', 'status']
const ADVANCED_APP_MODULES: HubModuleId[] = ['messages', 'calls', 'email', 'calendar']

const VOICE_ENROLL_PROMPTS: Array<{ cue: string; text: string }> = [
  {
    cue: 'Normal tone',
    text: 'The quick brown fox jumped right over the lazy dog near the quiet river bank.',
  },
  {
    cue: 'Ask it like a question',
    text: 'Did you check whether the forecast actually called for freezing rain this morning?',
  },
  {
    cue: 'Clear & slightly louder',
    text: 'Please pack the extra chargers, three backup batteries, and the blue folder before we leave.',
  },
  {
    cue: 'Quick & casual',
    text: "Honestly, I thought we already wrapped that up yesterday, so let's double-check it real quick.",
  },
  {
    cue: 'Crisp numbers',
    text: 'Check gate forty-seven at six fifteen sharp — flight nine zero two boards in twelve minutes.',
  },
]

const BRIGHTNESS_LEVELS: Array<{ level: DisplayBrightnessLevel; pct: string; label: string }> = [
  { level: 1, pct: '20%', label: 'L1' },
  { level: 2, pct: '40%', label: 'L2' },
  { level: 3, pct: '60%', label: 'L3' },
  { level: 4, pct: '80%', label: 'L4' },
  { level: 5, pct: '100%', label: 'L5' },
]

function ClearVoiceDimRow() {
  const [, setTick] = useState(0)
  useEffect(() => {
    return subscribeClearVoice(() => setTick((n) => n + 1))
  }, [])
  const cv = getClearVoiceState()
  return (
    <div className="border-t border-white/10 pt-2">
      <div className="flex items-center justify-between rounded border border-black/15 bg-white px-2 py-1.5">
        <div className="pr-2">
          <div className="text-[11px] font-medium">
            Dim Own Voice (Default ON) · Engine: {cv.engine === 'local' ? 'LOCAL' : 'PC'}
          </div>
          <div className="text-[10px] text-text-dim leading-snug">
            Dims your spoken lines instead of hiding them. Locks minimum brightness to Level 2 (40%) only while Clear Voice is active (unlocked everywhere else &amp; in Movie Mode).
          </div>
        </div>
        <Button
          variant={cv.dimOwnVoice ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => toggleClearVoiceDimOwnVoice()}
        >
          {cv.dimOwnVoice ? 'ON' : 'OFF'}
        </Button>
      </div>
    </div>
  )
}

function HomeBrightnessBar() {
  const appState = useAppState()
  const [, setTick] = useState(0)
  useEffect(() => {
    void refreshVoiceprintStatus()
    const u1 = subscribeHubConfig(() => setTick((n) => n + 1))
    const u2 = subscribeDisplayState(() => setTick((n) => n + 1))
    const u3 = subscribeClearVoice(() => setTick((n) => n + 1))
    return () => { u1(); u2(); u3() }
  }, [appState.hostedMode])

  const prefs = getHubPrefs()
  const cv = getClearVoiceState()
  const dimFloorLocked = cv.active && !cv.movieMode && cv.dimOwnVoice
  const off = isDisplayOff()
  const err = getBrightnessError()
  const pct = prefs.displayBrightness * 20

  function pickLevel(level: DisplayBrightnessLevel) {
    const chk = validateBrightnessForClearVoice(level, dimFloorLocked)
    if (!chk.ok) return
    setDisplayOff(false)
    updateHubPrefs({ displayBrightness: level })
  }

  return (
    <div className="rounded-xl border border-black/15 bg-black/5 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[14px] font-bold">
            Glasses Brightness · {off ? 'OFF' : `Level ${prefs.displayBrightness} (${pct}%)`}
          </div>
          <div className="text-[11px] text-text-dim leading-snug">
            Say &quot;Hey Omega, dim/brighten display&quot; (1 level at a time) or &quot;brighten to level 5&quot;.
          </div>
        </div>
        <Button
          variant={off ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => setDisplayOff(!off)}
        >
          {off ? 'Wake HUD' : 'Display Off'}
        </Button>
      </div>

      <div className="space-y-1">
        <input
          type="range"
          min={1}
          max={5}
          step={1}
          value={prefs.displayBrightness}
          aria-label="Glasses Display Brightness"
          className="w-full accent-neutral-900 cursor-pointer h-6"
          onChange={(e) => pickLevel(Number(e.target.value) as DisplayBrightnessLevel)}
        />
        <div className="flex justify-between text-[10px] text-text-dim px-0.5">
          <span>{dimFloorLocked ? '1 · Lock' : '1 · 20%'}</span>
          <span>2 · 40%</span>
          <span>3 · 60%</span>
          <span>4 · 80%</span>
          <span>5 · 100%</span>
        </div>
      </div>

      {err && (
        <div className="rounded border border-amber-600/50 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
          {err}
        </div>
      )}
    </div>
  )
}

function DisplayBrightnessCard() {
  const appState = useAppState()
  const [, setTick] = useState(0)
  useEffect(() => {
    void refreshVoiceprintStatus()
    const u1 = subscribeHubConfig(() => setTick((n) => n + 1))
    const u2 = subscribeDisplayState(() => setTick((n) => n + 1))
    const u3 = subscribeClearVoice(() => setTick((n) => n + 1))
    return () => { u1(); u2(); u3() }
  }, [appState.hostedMode])

  const prefs = getHubPrefs()
  const cv = getClearVoiceState()
  const dimFloorLocked = cv.active && !cv.movieMode && cv.dimOwnVoice
  const off = isDisplayOff()
  const err = getBrightnessError()

  function pickLevel(level: DisplayBrightnessLevel) {
    const chk = validateBrightnessForClearVoice(level, dimFloorLocked)
    if (!chk.ok) return
    setDisplayOff(false)
    updateHubPrefs({ displayBrightness: level })
  }

  return (
    <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-normal-subtitle">Glasses Display &amp; Brightness</div>
          <div className="text-[11px] text-text-dim leading-snug">
            Levels 1–5 (20%–100%). &quot;Hey Omega, dim/brighten the display&quot; steps 1 level at a time; &quot;Hey Omega, brighten to level 5&quot; or &quot;dim to level 2&quot; jumps directly to that level.
          </div>
        </div>
        <Button
          variant={off ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => setDisplayOff(!off)}
        >
          {off ? 'Wake HUD' : 'Display Off'}
        </Button>
      </div>

      <input
        type="range"
        min={1}
        max={5}
        step={1}
        value={prefs.displayBrightness}
        aria-label="Glasses Display Brightness"
        className="w-full accent-neutral-900 cursor-pointer h-6"
        onChange={(e) => pickLevel(Number(e.target.value) as DisplayBrightnessLevel)}
      />

      <div className="grid grid-cols-5 gap-1.5">
        {BRIGHTNESS_LEVELS.map((b) => {
          const active = !off && prefs.displayBrightness === b.level
          const blockedByDim = b.level === 1 && dimFloorLocked
          return (
            <Button
              key={b.level}
              variant={active ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => pickLevel(b.level)}
              title={blockedByDim ? 'Reserved for Dim Own Voice' : `Level ${b.level} (${b.pct})`}
            >
              {blockedByDim ? `${b.label} · Lock` : `${b.label} · ${b.pct}`}
            </Button>
          )
        })}
      </div>

      {err && (
        <div className="rounded border border-amber-600/50 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
          {err}
        </div>
      )}

      <div className="text-[11px] text-text-dim leading-snug">
        {off
          ? 'Display is OFF (voice wake still listening). Double-tap R1 ring, tap temple, or say "Hey Omega" to wake.'
          : dimFloorLocked
            ? 'Level 1 (20%) is locked while Clear Voice Dim Own Voice is active. Turn off Dim Own Voice or use Movie Mode for Level 1.'
            : 'All 5 brightness levels unlocked (20%–100%).'}
      </div>
    </div>
  )
}

function ReadmeViewerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [content, setContent] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [copiedReadme, setCopiedReadme] = useState(false)
  const [copiedUrl, setCopiedUrl] = useState(false)
  const githubReadmeUrl = 'https://github.com/mind-of-om3ga/om3ga-hub-g2#readme'

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    void fetch('./README.md')
      .then((r) => (r.ok ? r.text() : buildAiInstallerPrompt()))
      .catch(() => buildAiInstallerPrompt())
      .then((txt) => {
        if (!cancelled) {
          setContent(txt)
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [open])

  if (!open) return null

  async function copyText(txt: string, which: 'readme' | 'url') {
    try {
      await navigator.clipboard.writeText(txt)
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = txt
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      } catch {}
    }
    if (which === 'readme') {
      setCopiedReadme(true)
      setTimeout(() => setCopiedReadme(false), 2500)
    } else {
      setCopiedUrl(true)
      setTimeout(() => setCopiedUrl(false), 2500)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[85vh] flex flex-col rounded-xl border border-white/20 bg-neutral-900 text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-white/15">
          <div className="min-w-0">
            <div className="text-[15px] font-bold text-white truncate">
              OM3GA HUB Master README
            </div>
            <div className="text-[11px] text-white/70 truncate font-mono">
              github.com/mind-of-om3ga/om3ga-hub-g2
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>

        <div className="flex flex-wrap gap-1.5 px-3.5 py-2.5 border-b border-white/15 bg-black/30">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void copyText(content || buildAiInstallerPrompt(), 'readme')}
          >
            {copiedReadme ? '✓ Copied README!' : 'Copy Full README for AI'}
          </Button>
          <a
            href={githubReadmeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center rounded-md border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white underline"
          >
            Open on GitHub ↗
          </a>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void copyText(githubReadmeUrl, 'url')}
          >
            {copiedUrl ? '✓ URL Copied' : 'Copy Link'}
          </Button>
        </div>

        <div className="overflow-y-auto px-3.5 py-3 text-[12px] text-white/90 font-mono whitespace-pre-wrap leading-relaxed">
          {loading ? 'Loading README…' : content}
        </div>
      </div>
    </div>
  )
}

function UserNotesCard({ onOpenReadme }: { onOpenReadme: () => void }) {
  const [open, setOpen] = useState(false)
  const cardRef = useRef<HTMLDivElement | null>(null)
  function toggleOpen() {
    const next = !open
    setOpen(next)
    if (next) {
      setTimeout(() => {
        try {
          cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
        } catch {}
      }, 80)
    }
  }
  return (
    <div ref={cardRef} className="rounded border border-black/15 bg-black/5 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-normal-subtitle">Quick Reference &amp; Status Icons</div>
          <div className="text-[11px] text-text-dim">
            Glasses status dots, brightness Level 1 rule &amp; link to full Setup README.
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={toggleOpen}>
          {open ? 'Hide' : 'Open'}
        </Button>
      </div>
      {open && (
        <div className="border-t border-black/15 pt-2.5 space-y-2 text-xs text-text-dim leading-relaxed">
          <div>
            <strong className="text-text">Status Icons:</strong> ● = Online &amp; listening, ◐ = transcribing/working, ○ = Offline (Phone AI fallback).
          </div>
          <div>
            <strong className="text-text">Brightness Level 1 (20%):</strong> Reserved for own-voice dimming while Clear Voice &quot;Dim Own Voice&quot; is ON. Use Movie Mode or turn Dim Own Voice OFF to unlock Level 1.
          </div>
          <div>
            <strong className="text-text">Display Off Wake:</strong> Keeps &quot;Hey Omega&quot; listening; wake anytime by voice, temple tap, or R1 ring double-tap.
          </div>
          <div className="pt-1">
            <Button variant="secondary" size="sm" onClick={onOpenReadme}>
              Open Complete Setup README (iPhone, Android, Mac Relay, Server &amp; Terminals)
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

const LAYOUT_OPTS: SelectOption[] = [
  { value: 'categorized', label: 'Categorized 5-Row Menu (Recommended)' },
  { value: 'flat', label: 'Classic Flat List (All Modules)' },
]

const PILL_OPTS: SelectOption[] = [
  { value: 'off', label: 'Clean (Battery + Date/Time)' },
  { value: 'weather', label: 'Local Weather + Battery + Time' },
]

const UNIT_OPTS: SelectOption[] = [
  { value: 'F', label: 'Fahrenheit (°F)' },
  { value: 'C', label: 'Celsius (°C)' },
]

const BAT_OPTS: SelectOption[] = [
  { value: 'always', label: 'Always Show (G:XX%)' },
  { value: 'low', label: 'Low Battery Only (<25%)' },
  { value: 'off', label: 'Hidden' },
]

const PROFILE_OPTS: SelectOption[] = [
  { value: 'ring', label: 'R1 Ring (Fast Flick)' },
  { value: 'balanced', label: 'Balanced (Ring + Temple)' },
  { value: 'temple', label: 'Temple Touch (Anti-Misfire)' },
]

const SCROLL_OPTS: SelectOption[] = [
  { value: 'natural', label: 'Standard Scroll' },
  { value: 'inverted', label: 'Inverted Scroll' },
]

const ALERTS_FILTER_OPTS: SelectOption[] = [
  { value: 'contacts', label: 'Contacts Only (Recommended)' },
  { value: 'all', label: 'All Callers & Texts (Include Unknown)' },
]

const SHORTCUT_OPTS: SelectOption[] = [
  { value: 'off', label: 'Disabled (Recommended)' },
  { value: 'home', label: '1-Tap -> Go Home (Clock)' },
  { value: 'back', label: '1-Tap -> Go Back / Hub' },
  { value: 'o3', label: '1-Tap -> Ask O3' },
  { value: 'grok-new', label: '1-Tap -> + New AI Chat' },
  { value: 'crypto', label: '1-Tap -> Crypto Tracker' },
  { value: 'nav', label: '1-Tap -> Navigation' },
  { value: 'calendar', label: '1-Tap -> Calendar & Agenda' },
  { value: 'note-new', label: '1-Tap -> + New Voice Note' },
  { value: 'spanish', label: '1-Tap -> Language Co-Pilot' },
]


const OM3GA_READABLE_CSS = `
.om3ga-large-ui {
  font-size: 16px;
  line-height: 1.45;
}
.om3ga-large-ui .text-\\[10px\\],
.om3ga-large-ui .text-\\[11px\\] {
  font-size: 14px !important;
  line-height: 1.45 !important;
}
.om3ga-large-ui .text-xs,
.om3ga-large-ui .text-normal-detail {
  font-size: 15px !important;
  line-height: 1.45 !important;
}
.om3ga-large-ui .text-normal-subtitle {
  font-size: 18px !important;
  font-weight: 700 !important;
  line-height: 1.3 !important;
}
.om3ga-large-ui .text-text-dim {
  opacity: 0.92;
}
.om3ga-large-ui button:not([role="switch"]):not(.om3ga-pill-btn) {
  min-height: 44px;
  font-size: 15px !important;
}
.om3ga-large-ui button[role="switch"] {
  min-height: 0 !important;
  padding: 0 !important;
}
.om3ga-large-ui button.om3ga-pill-btn {
  min-height: 26px !important;
  font-size: 12px !important;
  line-height: 1.2 !important;
}
`


function VoiceCommandsButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        View All Commands
      </Button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[82vh] flex flex-col rounded-xl border border-white/20 bg-[#141416] text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/15 px-4 py-3">
              <div className="text-[16px] font-bold">&quot;Hey Omega&quot; Voice Commands</div>
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Close
              </Button>
            </div>
            <div className="overflow-y-auto px-4 py-3 space-y-1.5 text-[13px] leading-snug">
              {VOICE_COMMANDS_LIST.map((line, i) =>
                line.startsWith('──') ? (
                  <div
                    key={i}
                    className="pt-2.5 pb-0.5 text-[11px] font-bold tracking-wide text-white/60 uppercase"
                  >
                    {line.replace(/──/g, '').trim()}
                  </div>
                ) : i === 0 ? (
                  <div key={i} className="pb-1 text-[12px] text-white/75">
                    {line}
                  </div>
                ) : (
                  <div key={i} className="text-white/95 pl-2">
                    • {line}
                  </div>
                ),
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function HomeClearVoiceStatus() {
  const appState = useAppState()
  const [, setTick] = useState(0)
  useEffect(() => {
    void refreshVoiceprintStatus()
    return subscribeClearVoice(() => setTick((n) => n + 1))
  }, [appState.connection, appState.backendUrl, appState.hostedMode])
  const cv = getClearVoiceState()
  return (
    <div className="flex flex-wrap items-center gap-2 mt-1">
      <Badge>{cv.active ? (cv.movieMode ? '● MOVIE CC' : '● LIVE') : '○ Ready'}</Badge>
      <Badge>
        {cv.voiceprintSamples > 0 ? `Voice ${cv.voiceprintSamples}/5` : 'Voice Not Set'}
      </Badge>
      {cv.clearView && <Badge>ClearView ON</Badge>}
    </div>
  )
}

function ClearVoiceFullScreen({ onOpenMdFiles }: { onOpenMdFiles: (src: MdFileSource, fileId?: string) => void }) {
  const appState = useAppState()
  const [, setTick] = useState(0)
  const [showAdv, setShowAdv] = useState(false)
  const [showVpConsent, setShowVpConsent] = useState(false)
  useEffect(() => {
    void refreshVoiceprintStatus()
    const unsubCv = subscribeClearVoice(() => setTick((n) => n + 1))
    const unsubCfg = subscribeHubConfig(() => setTick((n) => n + 1))
    return () => { unsubCv(); unsubCfg() }
  }, [appState.connection, appState.backendUrl, appState.hostedMode])
  const cv = getClearVoiceState()
  const quickCmd = getHubPrefs().quickOmegaCommands
  const gates: { id: ClearVoiceGate; label: string }[] = [
    { id: 'wide', label: 'Quiet' },
    { id: 'table', label: 'Normal' },
    { id: 'tight', label: 'Loud' },
  ]
  return (
    <div className="space-y-4">
      {/* Primary Start / Stop (Clear Voice only — independent of Movie Mode) */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[18px] font-bold">
            {cv.active && !cv.movieMode ? '● Clear Voice Live' : 'Clear Voice Stopped'}
          </div>
          <Badge>{cv.engine === 'local' ? 'Offline Phone' : 'Online'}</Badge>
        </div>
        <Button
          variant={cv.active && !cv.movieMode ? 'secondary' : 'highlight'}
          size="default"
          className="w-full min-h-[52px] text-[17px] font-bold"
          onClick={() => void (cv.active && !cv.movieMode ? stopClearVoice() : startClearVoice())}
        >
          {cv.active && !cv.movieMode ? 'Stop Clear Voice' : 'Start Clear Voice'}
        </Button>

        <Divider />

        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[16px] font-bold">ClearView</div>
            <div className="text-[14px] text-text-dim leading-snug mt-0.5">
              Keeps live captions on the lower half of your lenses so you can see the speaker&apos;s eyes clearly.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cv.clearView}
            aria-label="Toggle ClearView"
            onClick={() => toggleClearVoiceClearView()}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors ${
              cv.clearView
                ? 'bg-emerald-500 border-emerald-400'
                : 'bg-black/25 border-black/20'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                cv.clearView ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Movie Mode (Dark-Theater Closed Captioning v2) */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[17px] font-bold">
            {cv.active && cv.movieMode ? '● Movie Mode Live (CC)' : 'Movie Mode (Closed Captions)'}
          </div>
          <Badge>{cv.active && cv.movieMode ? '● LIVE · L3' : 'Theater Ready'}</Badge>
        </div>
        <div className="text-[14px] text-text-dim leading-snug">
          Opens a dark full-screen theater controller with live brightness (default Level 3), top-to-bottom caption placement, Phone/G2 mic toggle, and boosted dialogue sensitivity.
        </div>
        {cv.active && cv.movieMode ? (
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="highlight"
              size="default"
              className="w-full min-h-[48px] text-[15px] font-semibold"
              onClick={() => openMovieModeController()}
            >
              Open Controls
            </Button>
            <Button
              variant="secondary"
              size="default"
              className="w-full min-h-[48px] text-[15px] font-semibold"
              onClick={() => void stopClearVoice()}
            >
              Stop Movie Mode
            </Button>
          </div>
        ) : (
          <Button
            variant="highlight"
            size="default"
            className="w-full min-h-[48px] text-[16px] font-semibold"
            onClick={() => void startMovieMode()}
          >
            Start Movie Mode (Level 3)
          </Button>
        )}
      </div>

      {/* Dim Own Voice */}
      <ClearVoiceDimRow />

      {/* Own-Voice Voiceprint */}
      {appState.hostedMode && !cv.voiceprintRegionAllowed ? (
        <div className="rounded-xl border border-black/15 bg-black/5 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[18px] font-bold">Your Voice Profile</div>
            <Badge>Not Available in Your Region</Badge>
          </div>
          <div className="text-[14px] text-text-dim leading-snug">
            Voice Profile is not available in your region. ClearVoice live captions work normally without it.
          </div>
        </div>
      ) : appState.hostedMode && !cv.voiceprintConsentAt ? (
        <div className="rounded-xl border border-black/15 bg-black/5 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[18px] font-bold">Your Voice Profile</div>
            <Badge>Consent Required</Badge>
          </div>
          <div className="text-[14px] text-text-dim leading-snug">
            Own-voice dimming is available on the hosted server with your explicit biometric consent.
            A mathematical voiceprint is created from short samples you record; the raw audio is never
            stored, your voiceprint is never sold, shared, or used to train AI, and you can permanently
            delete it at any time.
          </div>
          <Button
            variant="highlight"
            size="default"
            className="w-full min-h-[48px] text-[16px] font-semibold"
            onClick={() => setShowVpConsent(true)}
          >
            Review &amp; Sign Biometric Consent
          </Button>
        </div>
      ) : (
      <div className="rounded-xl border border-black/15 bg-black/5 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[18px] font-bold">Your Voice Profile</div>
          <Badge>
            {cv.voiceprintSamples > 0 ? `${cv.voiceprintSamples} of 5 Samples` : 'Not Enrolled'}
          </Badge>
        </div>

        <div className="grid grid-cols-5 gap-1.5" aria-label="Voiceprint sample count">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className={`h-2.5 rounded-full ${
                n <= cv.voiceprintSamples ? 'bg-black/80' : 'bg-black/15'
              }`}
            />
          ))}
        </div>

        <div className="rounded-lg border border-black/15 bg-black/5 px-3 py-2.5 space-y-1">
          <div className="text-[14px] font-bold">Wear your G2 glasses while enrolling.</div>
          <div className="text-[13px] text-text-dim leading-snug">
            ClearVoice records through your glasses microphone to match how your voice sounds in everyday use.
            Find a quiet spot, keep your glasses on, and read each of the 5 prompts naturally using the cue shown.
          </div>
        </div>

        {(() => {
          const nextIdx = Math.min(cv.voiceprintSamples, VOICE_ENROLL_PROMPTS.length - 1)
          const prompt = VOICE_ENROLL_PROMPTS[nextIdx]!
          return cv.voiceprintSamples < VOICE_ENROLL_PROMPTS.length ? (
            <div className="rounded-lg border border-black/20 bg-white/10 px-3 py-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold uppercase tracking-wide text-text-dim">
                  Prompt {cv.voiceprintSamples + 1} of 5 · {prompt.cue}
                </span>
              </div>
              <div className="text-[15px] font-medium italic leading-snug">
                &ldquo;{prompt.text}&rdquo;
              </div>
            </div>
          ) : (
            <div className="text-[14px] text-text-dim leading-snug">
              All 5 dynamic voice samples saved. You can add another sample or delete and re-enroll anytime.
            </div>
          )
        })()}

        {appState.hostedMode && (
          <div className="text-[13px] text-text-dim leading-snug">
            {cv.voiceprintSamples > 0 && cv.voiceprintEnrolledAt
              ? `Enrolled ${new Date(cv.voiceprintEnrolledAt).toLocaleDateString()} · `
              : ''}
            Biometric consent signed{cv.voiceprintConsentAt ? ` ${new Date(cv.voiceprintConsentAt).toLocaleDateString()}` : ''} · stored encrypted · never shared or used for AI training
          </div>
        )}

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="default"
            className="flex-1 min-h-[48px] text-[16px] font-semibold"
            disabled={cv.voiceprintEnrolling || (appState.hostedMode && !cv.voiceprintHostedEnabled)}
            onClick={() => void enrollSelfVoiceprint(false)}
          >
            {appState.hostedMode && !cv.voiceprintHostedEnabled
              ? 'Enrollment Opening Soon'
              : cv.voiceprintEnrolling
                ? `Recording ${cv.voiceprintCountdown}s...`
                : cv.voiceprintSamples > 0
                  ? 'Add Sample (+6s)'
                  : 'Enroll Voice (6s)'}
          </Button>
          {cv.voiceprintSamples > 0 && !cv.voiceprintEnrolling && (
            <Button
              variant="danger"
              size="default"
              className="min-h-[48px]"
              onClick={() => void clearSelfVoiceprint()}
            >
              Delete Voice Profile
            </Button>
          )}
        </div>

        {cv.voiceprintMessage && (
          <div className="text-[15px] font-medium leading-snug rounded-lg bg-black/10 px-3 py-2">
            {cv.voiceprintMessage}
          </div>
        )}

        {cv.voiceprintSamples > 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-[15px] font-semibold">Match Strictness</div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Loose', sub: '0.40', v: 0.40 },
                { label: 'Balanced', sub: '0.48', v: 0.48 },
                { label: 'Strict', sub: '0.56', v: 0.56 },
              ].map((p) => (
                <Button
                  key={p.label}
                  variant={Math.abs(cv.voiceprintThreshold - p.v) < 0.01 ? 'secondary' : 'ghost'}
                  size="default"
                  className="min-h-[48px]"
                  onClick={() => setClearVoicePrintThreshold(p.v)}
                >
                  {p.label} ({p.sub})
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
      )}

      <BiometricConsentModal
        open={showVpConsent}
        onClose={(signed) => {
          setShowVpConsent(false)
          if (signed) void refreshVoiceprintStatus()
        }}
      />

      {/* Room Noise & Display Options */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-4 space-y-3">
        <div className="text-[18px] font-bold">Room Noise</div>
        <div className="grid grid-cols-3 gap-2">
          {gates.map((g) => (
            <Button
              key={g.id}
              variant={cv.gate === g.id ? 'secondary' : 'ghost'}
              size="default"
              className="min-h-[48px]"
              onClick={() => setClearVoiceGate(g.id)}
            >
              {g.label}
            </Button>
          ))}
        </div>

        <Divider />

        <div className="text-[18px] font-bold">Transcript Options</div>
        <MdAutoSaveBar
          source="clearvoice"
          description="Automatically saves finished Clear Voice transcripts as .md files you can open, copy, share, or save to Files."
          onOpenFiles={(src) => onOpenMdFiles(src)}
          extraAction={{
            label: 'Save Latest (.md)',
            disabled: cv.entries.length === 0,
            onClick: () => {
              const saved = saveClearVoiceTranscriptToMdNow()
              if (saved) onOpenMdFiles('clearvoice', saved.id)
            },
          }}
        />
        <Button
          variant={cv.saveOnExit ? 'secondary' : 'ghost'}
          size="default"
          className="w-full min-h-[48px]"
          onClick={() => toggleClearVoiceSaveOnExit()}
        >
          Also Save to Voice Notes on Exit: {cv.saveOnExit ? 'ON' : 'OFF'}
        </Button>
      </div>

      {/* Voice Commands */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-4 space-y-1.5 text-[15px]">
        <div className="text-[17px] font-bold">Voice Commands</div>
        <div><strong>&quot;Hey Omega, start Clear Voice&quot;</strong> — start</div>
        <div><strong>&quot;{quickCmd ? 'Omega pause' : 'Hey Omega, pause'}&quot;</strong> / <strong>&quot;{quickCmd ? 'Omega resume' : 'Hey Omega, resume'}&quot;</strong> — freeze text</div>
        <div><strong>&quot;{quickCmd ? 'Omega stop' : 'Hey Omega, stop'}&quot;</strong> or double-tap temple — exit</div>
        {!quickCmd && (
          <div className="text-[13px] text-text-dim pt-1">
            Want to drop &quot;Hey&quot; while active? Turn on <strong>Quick &quot;Omega&quot; Commands</strong> under &quot;Hey Omega&quot; Hands-Free Voice.
          </div>
        )}
      </div>

      {/* Collapsed Advanced & Diagnostics */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-4 space-y-3">
        <Button
          variant="ghost"
          size="default"
          className="w-full justify-between min-h-[48px] text-[16px] font-semibold"
          onClick={() => setShowAdv((v) => !v)}
        >
          {showAdv ? '▾ Hide Advanced & Diagnostics' : '▸ Advanced & Diagnostics'}
        </Button>

        {showAdv && (
          <div className="space-y-3 border-t border-black/10 pt-3">
            <div className="space-y-1.5">
              <Button
                variant={cv.filterSelf ? 'secondary' : 'ghost'}
                size="default"
                className="w-full min-h-[48px]"
                onClick={() => toggleClearVoiceSelfFilter()}
              >
                Ignore Own Voice: {cv.filterSelf ? 'ON' : 'OFF'}
              </Button>
              <div className="text-[14px] text-text-dim">
                When ON, hides your own spoken lines completely instead of dimming them. Keep OFF for normal use.
              </div>
            </div>

            {cv.entries.length > 0 && (
              <Button
                variant="ghost"
                size="default"
                className="w-full min-h-[48px]"
                onClick={() => clearClearVoiceTranscript()}
              >
                Clear Transcript ({cv.entries.length} lines)
              </Button>
            )}

            <div className="text-[14px] font-mono text-text-dim leading-relaxed rounded-lg bg-black/10 p-3">
              Sim: {cv.lastSpeakerSim !== null ? cv.lastSpeakerSim.toFixed(2) : '—'} · Tag: {cv.lastRole} ({cv.lastDimmed ? 'DIM' : 'BRIGHT'})
              <br />
              Floor: {cv.ambientFloor.toFixed(4)} · Skipped: {cv.selfSkippedCount}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function CopilotPhoneScreen() {
  const [prefs, setPrefs] = useState(getHubPrefs)
  const [tts, setTts] = useState(getCopilotTtsState)
  const [conv, setConv] = useState(getCopilotConversationState)
  const [, setTick] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [showInstructions, setShowInstructions] = useState(false)
  const [draft, setDraft] = useState('')
  const [quickLang, setQuickLang] = useState<CopilotLang>(() => getCopilotLang())
  const [quickDir, setQuickDir] = useState<'en-to-lang' | 'lang-to-en'>('en-to-lang')
  const [quickMuted, setQuickMuted] = useState(false)
  const [userScrolledUp, setUserScrolledUp] = useState(false)
  const feedRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const u1 = subscribeHubConfig(() => setPrefs(getHubPrefs()))
    const u2 = subscribeCopilotLangs(() => setTick((n) => n + 1))
    const u3 = subscribeCopilotTts(() => setTts(getCopilotTtsState()))
    const u4 = subscribeCopilotConversation(() => setConv(getCopilotConversationState()))
    return () => {
      u1()
      u2()
      u3()
      u4()
    }
  }, [])

  const outgoingEntries = conv.entries.filter((e) => e.speaker === 'me' && e.target)
  const latestOutgoingKey = outgoingEntries.length > 0
    ? `${outgoingEntries.length}|${outgoingEntries[outgoingEntries.length - 1]?.target ?? ''}`
    : ''

  useEffect(() => {
    if (!conv.active) {
      setUserScrolledUp(false)
      return
    }
    if (userScrolledUp) return
    const el = feedRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [conv.active, latestOutgoingKey, userScrolledUp])

  const activeLang = getCopilotLang()
  const activeMeta = getCopilotLangMeta(activeLang)
  const latestManual = getLatestSpanishResult()
  const quickMeta = getCopilotLangMeta(quickLang)
  const history = getCopilotHistory().filter(
    (r) => (r.mode === 'say' && r.spanishPhrase) || (r.mode === 'them' && r.english),
  )
  const busy = isSpanishBusy() || conv.busy

  const convOutgoing = conv.latestOutgoing
  const useConvCard = conv.active || (convOutgoing && (!latestManual || convOutgoing.ts >= latestManual.ts))

  const displayLang = conv.active
    ? conv.lang
    : useConvCard
      ? (convOutgoing?.lang ?? activeLang)
      : (latestManual?.lang ?? activeLang)
  const displayMeta = getCopilotLangMeta(displayLang)

  const primaryText = useConvCard
    ? (convOutgoing?.target ?? '')
    : latestManual
      ? latestManual.mode === 'say'
        ? latestManual.spanishPhrase
        : latestManual.english
      : ''

  const subEnglish = useConvCard
    ? (convOutgoing?.english ?? '')
    : latestManual
      ? latestManual.mode === 'say'
        ? latestManual.english || latestManual.heard
        : latestManual.heard
      : ''

  const canSpeak = Boolean(primaryText && (useConvCard ? convOutgoing : latestManual?.mode === 'say'))

  async function handleToggleConversation() {
    if (conv.active) {
      await stopCopilotConversation()
    } else {
      setShowInstructions(false)
      if (prefs.copilotSpeakAloud) unlockCopilotAudio()
      await startCopilotConversation(activeLang)
    }
  }

  function handleToggleSpeaker() {
    const next = !prefs.copilotSpeakAloud
    if (next) unlockCopilotAudio()
    else stopCopilotSpeech()
    updateHubPrefs({ copilotSpeakAloud: next })
  }

  async function handleQuickSend(e: React.FormEvent) {
    e.preventDefault()
    const clean = draft.trim()
    if (!clean || busy) return
    if (!quickMuted) unlockCopilotAudio()
    setDraft('')
    await translateSpanish(quickDir === 'en-to-lang' ? 'say' : 'them', clean, {
      lang: quickLang,
      autoSpeak: !quickMuted,
    })
  }

  function handleReplay(text?: string, lang?: CopilotLang | 'en') {
    const t = text ?? primaryText
    const l = lang ?? displayLang
    if (!t) return
    unlockCopilotAudio()
    void speakCopilotText(t, l)
  }

  const instructionsPanel = showInstructions ? (
    <div className="rounded-xl border border-neutral-700 bg-neutral-900 p-3.5 space-y-2 text-[13px] text-white/90 leading-relaxed">
      <div className="flex items-center justify-between">
        <span className="font-bold text-white">How Conversation Mode Works</span>
        <Button variant="ghost" size="sm" onClick={() => setShowInstructions(false)}>
          Close
        </Button>
      </div>
      <ul className="list-disc pl-4 space-y-1 text-[12px] text-white/80">
        <li>Pick the other person&apos;s language (<strong>ES / RU / ZH</strong>) and tap <strong>Start</strong> — your phone opens a full-screen live translation view and your glasses switch straight into live conversation mode.</li>
        <li><strong>When you speak English:</strong> Each translated sentence streams onto the full phone screen so the other person can read at their own pace without lines disappearing. Tap <strong>✕</strong> at the top-right to stop and return to the app.</li>
        <li><strong>When they speak:</strong> Their English translation appears below on your glasses under <strong>THEM:</strong>.</li>
        <li><strong>Text Only is default</strong> for loud spaces. Toggle <strong>Speaker ON</strong> anytime to speak aloud (includes a 450 ms mic echo-gate so the glasses never loop the phone back).</li>
        <li>Use <strong>Flip 180°</strong> when setting the phone on a table. Swipe on the ring/temple to scroll, or double-tap / tap <strong>Stop</strong> / say <strong>&quot;Hey Omega, stop&quot;</strong> to exit.</li>
      </ul>
    </div>
  ) : null

  const manualLang = latestManual?.lang ?? quickLang
  const manualMeta = getCopilotLangMeta(manualLang)
  const manualIsReverse = latestManual?.mode === 'them'
  const manualPrimary = latestManual
    ? manualIsReverse
      ? latestManual.english
      : latestManual.spanishPhrase
    : ''
  const manualSub = latestManual
    ? manualIsReverse
      ? latestManual.heard
      : latestManual.english || latestManual.heard
    : ''
  const manualPronunciation =
    latestManual && !manualIsReverse ? (latestManual.pronunciation || '').trim() : ''
  const manualSpeakLang: CopilotLang | 'en' = manualIsReverse ? 'en' : manualLang
  const manualSpeakText =
    false
      ? manualPronunciation
      : manualPrimary
  const manualDirectionLabel = manualIsReverse
    ? `${manualMeta.upper} → ENGLISH`
    : `ENGLISH → ${manualMeta.upper}`

  const manualResultCard = !conv.active && latestManual && manualPrimary ? (
    <div className="rounded-xl border border-neutral-700 bg-neutral-900 p-4 space-y-2.5 text-white">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-bold tracking-wide text-white/80">
          {manualDirectionLabel}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            variant={tts.speaking ? 'danger' : 'secondary'}
            size="sm"
            disabled={!manualSpeakText && !tts.speaking}
            onClick={() => {
              if (tts.speaking) stopCopilotSpeech()
              else handleReplay(manualSpeakText, manualSpeakLang)
            }}
          >
            {tts.speaking ? '■ Stop' : '🔊 Replay'}
          </Button>
          <button
            type="button"
            onClick={() => {
              stopCopilotSpeech()
              clearLatestSpanish()
            }}
            className="rounded-lg px-3 py-2 text-[14px] font-bold hover:opacity-90 active:opacity-75 disabled:opacity-45 transition-opacity"
            style={{ backgroundColor: '#27272a', color: '#ffffff', border: '1.5px solid #d4d4d8' }}
          >
            Clear
          </button>
        </div>
      </div>
      <div className="text-[24px] sm:text-[28px] font-bold leading-snug text-white break-words">
        {manualPrimary}
      </div>
      {manualPronunciation && (
        <div className="rounded-lg bg-white/10 px-3 py-2 text-[14px] text-amber-200 leading-snug break-words">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300/80 mr-1.5">
            Phonetic:
          </span>
          {manualPronunciation}
        </div>
      )}
      {manualSub && (
        <div className="text-[13px] text-white/65 leading-snug">{manualSub}</div>
      )}
    </div>
    ) : null

  if (conv.active) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0a0a0c] text-white flex flex-col">
        <div
          className={`flex flex-col flex-1 min-h-0 transition-transform duration-200 ${
            flipped ? 'rotate-180' : ''
          }`}
          style={{
            paddingTop: 'max(12px, env(safe-area-inset-top))',
            paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
          }}
        >
          {/* Top Full-Screen Bar */}
          <div className="flex items-center justify-between gap-2 px-3 pb-2.5 border-b border-white/15 shrink-0">
            <div className="min-w-0">
              <div className="text-[15px] font-bold tracking-wide leading-tight truncate">
                {displayMeta.upper}
              </div>
              <div className="text-[11px] font-medium text-white/65 leading-tight">
                {busy
                  ? 'Translating…'
                  : tts.speaking
                    ? tts.engine === 'phone'
                      ? '🔊 Speaking (Phone)'
                      : '🔊 Speaking'
                    : conv.listening
                      ? '● Live'
                      : 'Connecting…'}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant={flipped ? 'highlight' : 'secondary'}
                size="sm"
                className="whitespace-nowrap"
                onClick={() => setFlipped((v) => !v)}
              >
                {flipped ? '⇅ Flipped' : '⇅ Flip'}
              </Button>
              <button
                type="button"
                onClick={handleToggleSpeaker}
                className={`whitespace-nowrap min-h-[34px] px-3 rounded-lg border-2 text-[12px] font-extrabold tracking-tight shadow-sm transition-colors ${
                  prefs.copilotSpeakAloud
                    ? 'bg-emerald-400 border-emerald-200 text-black active:bg-emerald-300'
                    : 'bg-white border-white text-black active:bg-neutral-200'
                }`}
              >
                {prefs.copilotSpeakAloud ? '🔊 Speak ON' : '🔇 Speak OFF'}
              </button>
              <button
                type="button"
                disabled={outgoingEntries.length === 0}
                onClick={() => {
                  stopCopilotSpeech()
                  clearLatestSpanish()
                  clearCopilotConversationHistory()
                  setUserScrolledUp(false)
                }}
                className="whitespace-nowrap min-h-[34px] px-3 rounded-lg text-[12px] font-extrabold tracking-tight shadow-sm hover:opacity-90 active:opacity-75 disabled:opacity-55 transition-opacity"
                style={{ backgroundColor: '#27272a', color: '#ffffff', border: '1.5px solid #e4e4e7' }}
              >
                Clear
              </button>
              <button
                type="button"
                aria-label="Close full-screen translation"
                onClick={() => void handleToggleConversation()}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 bg-white/10 text-[18px] font-bold text-white active:bg-white/20"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Full-Height Multi-Sentence Translation Stream (-20% font size for multi-sentence reading) */}
          <div className="relative flex-1 min-h-0">
            <div
              ref={feedRef}
              onScroll={(e) => {
                const el = e.currentTarget
                const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48
                setUserScrolledUp(!nearBottom)
              }}
              className="h-full overflow-y-auto px-4 py-4 space-y-4"
            >
              {outgoingEntries.length > 0 ? (
                outgoingEntries.map((entry, idx) => {
                  const isLatest = idx === outgoingEntries.length - 1
                  return (
                    <div
                      key={entry.id}
                      className={`pb-3.5 ${
                        isLatest ? '' : 'border-b border-white/10'
                      }`}
                    >
                      <div
                        className={`text-[24px] sm:text-[28px] font-bold leading-snug break-words ${
                          isLatest ? 'text-white' : 'text-white/75'
                        }`}
                      >
                        {entry.target}
                      </div>
                      {prefs.copilotShowEnglishSub && entry.english && (
                        <div className="mt-1.5 text-[13px] text-white/50 leading-snug">
                          {entry.english}
                        </div>
                      )}
                    </div>
                  )
                })
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center px-4">
                  <div className="text-[20px] font-semibold text-white/75">
                    {conv.listening ? '● Listening…' : 'Connecting…'}
                  </div>
                  <div className="mt-2 text-[13px] text-white/45">
                    Speak English naturally — translations stream here in full screen.
                  </div>
                </div>
              )}
            </div>

            {userScrolledUp && outgoingEntries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setUserScrolledUp(false)
                  if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight
                }}
                className="absolute bottom-3 right-3 rounded-full bg-white/90 px-3 py-1.5 text-[12px] font-bold text-black shadow-lg"
              >
                ↓ Latest
              </button>
            )}
          </div>

          {/* Compact Bottom Bar */}
          <div className="px-3 pt-2 border-t border-white/15 shrink-0 space-y-1.5">
            {(tts.autoplayBlocked || tts.lastError || conv.lastError) && (
              <div className="text-[12px] text-amber-300 leading-snug">
                {conv.lastError || tts.lastError || 'Tap Replay once to allow speaker audio.'}
              </div>
            )}
            <Button
              variant={tts.speaking ? 'danger' : 'secondary'}
              size="default"
              className="w-full min-h-[44px]"
              disabled={!canSpeak && !tts.speaking}
              onClick={() => {
                if (tts.speaking) stopCopilotSpeech()
                else handleReplay()
              }}
            >
              {tts.speaking ? '■ Stop Audio' : '🔊 Replay Latest'}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* STANDBY: Compact Start Controls (full-screen opens on Start) */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[16px] font-bold">Conversation Mode</div>
          <Button
            variant={showInstructions ? 'highlight' : 'ghost'}
            size="sm"
            onClick={() => setShowInstructions((v) => !v)}
          >
            Instructions
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-black/15 bg-white p-2.5">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-text-dim">Me</div>
            <div className="text-[15px] font-semibold text-black mt-0.5">English</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-text-dim">Them</div>
            <div className="flex flex-wrap gap-1 mt-0.5">
              {COPILOT_LANGS.map((lang) => (
                <Button
                  key={lang.id}
                  variant={activeLang === lang.id ? 'highlight' : 'ghost'}
                  size="sm"
                  onClick={() => setCopilotConversationLang(lang.id)}
                >
                  {lang.short}
                </Button>
              ))}
            </div>
          </div>
        </div>

        <Button
          variant="highlight"
          size="default"
          className="w-full min-h-[48px] text-[16px] font-bold"
          onClick={() => void handleToggleConversation()}
        >
          ▶ Start Conversation ({activeMeta.name})
        </Button>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/10">
          <div className="text-[13px] font-medium">
            Output: {prefs.copilotSpeakAloud ? 'Text + Speaker' : 'Text Only'}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleSpeaker}
              className={`whitespace-nowrap min-h-[36px] px-3 rounded-lg border-2 text-[13px] font-extrabold tracking-tight shadow-sm transition-colors ${
                prefs.copilotSpeakAloud
                  ? 'bg-emerald-400 border-emerald-200 text-black active:bg-emerald-300'
                  : 'bg-white border-white text-black active:bg-neutral-200'
              }`}
            >
              {prefs.copilotSpeakAloud ? '🔊 Speaker ON' : '🔇 Speaker OFF'}
            </button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => updateHubPrefs({ copilotShowEnglishSub: !prefs.copilotShowEnglishSub })}
            >
              {prefs.copilotShowEnglishSub ? 'Sub: ON' : 'Sub: OFF'}
            </Button>
          </div>
        </div>
      </div>
      {instructionsPanel}

      {/* Live Audit Log */}
      {conv.entries.length > 0 && (
        <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2">
          <div className="text-[13px] font-semibold text-text-dim">Conversation Log</div>
          <div className="space-y-1.5 max-h-[220px] overflow-y-auto">
            {[...conv.entries].reverse().slice(0, 10).map((e) => (
              <div
                key={e.id}
                className="rounded border border-black/15 bg-white px-3 py-2 text-[13px] space-y-0.5"
              >
                {e.speaker === 'them' ? (
                  <div className="font-semibold text-emerald-800">THEM: {e.english}</div>
                ) : (
                  <div className="font-semibold text-black">YOU: {e.english}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Type Translator (Manual) */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[15px] font-bold text-black">Quick Type Translator</div>
          <button
            type="button"
            onClick={() => {
              const nextMuted = !quickMuted
              if (nextMuted) stopCopilotSpeech()
              else unlockCopilotAudio()
              setQuickMuted(nextMuted)
            }}
            className={`whitespace-nowrap min-h-[32px] px-2.5 rounded-lg border text-[12px] font-bold transition-colors ${
              quickMuted
                ? 'bg-white border-black/25 text-neutral-700 active:bg-neutral-100'
                : 'bg-emerald-400 border-emerald-700 text-black active:bg-emerald-300'
            }`}
          >
            {quickMuted ? '🔇 Muted' : '🔊 Auto-Speak'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/15 bg-white p-2">
          <div className="flex flex-wrap gap-1">
            {COPILOT_LANGS.map((lang) => (
              <Button
                key={lang.id}
                variant={quickLang === lang.id ? 'highlight' : 'ghost'}
                size="sm"
                onClick={() => setQuickLang(lang.id)}
              >
                {lang.short}
              </Button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setQuickDir((d) => (d === 'en-to-lang' ? 'lang-to-en' : 'en-to-lang'))}
            className="rounded-lg border border-black/25 bg-neutral-100 hover:bg-neutral-200 active:bg-neutral-300 px-2.5 py-1.5 text-[12px] font-bold text-black whitespace-nowrap"
          >
            {quickDir === 'en-to-lang'
              ? `English → ${quickMeta.name} ⇄`
              : `${quickMeta.name} → English ⇄`}
          </button>
        </div>

        <form onSubmit={(e) => void handleQuickSend(e)} className="flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              quickDir === 'en-to-lang'
                ? `Type English → ${quickMeta.name}…`
                : `Type ${quickMeta.name} → English…`
            }
            className="flex-1 rounded border border-black/25 bg-white px-3 py-2 text-[14px] text-black placeholder:text-neutral-600"
          />
          <Button type="submit" variant="highlight" size="default" disabled={busy || !draft.trim()}>
            {busy ? '…' : 'Translate'}
          </Button>
        </form>

        {manualResultCard}
      </div>

      {history.length > 0 && !conv.active && (
        <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2">
          <div className="text-[13px] font-semibold text-text-dim">Recent Phrases</div>
          <div className="space-y-1.5">
            {history.slice(0, 5).map((item) => {
              const isRev = item.mode === 'them'
              const iLang = item.lang ?? activeLang
              const iMeta = getCopilotLangMeta(iLang)
              const primary = isRev ? item.english : item.spanishPhrase
              const secondary = isRev ? item.heard : item.english || item.heard
              const phonetic = !isRev ? (item.pronunciation || '').trim() : ''
              const speakLang: CopilotLang | 'en' = isRev ? 'en' : iLang
              const speakTxt = primary
              return (
                <button
                  key={item.ts}
                  type="button"
                  onClick={() => handleReplay(speakTxt, speakLang)}
                  className="w-full text-left rounded border border-black/15 bg-white hover:bg-black/5 px-3 py-2 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[14px] font-semibold text-black">{primary}</div>
                    <span className="text-[10px] font-bold uppercase tracking-wide text-text-dim shrink-0">
                      {isRev ? `${iMeta.short}→EN` : `EN→${iMeta.short}`}
                    </span>
                  </div>
                  {phonetic && (
                    <div className="text-[12px] font-medium text-amber-900">{phonetic}</div>
                  )}
                  <div className="text-[11px] text-text-dim">{secondary}</div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function UnconfiguredHomeBanner({ onOpenSettings }: { onOpenSettings: () => void }) {
  const app = useAppState()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [notice, setNotice] = useState(getLastInviteNotice)

  useEffect(() => {
    return subscribeInviteNotice(() => setNotice(getLastInviteNotice()))
  }, [])

  async function handleActivate() {
    if (!code.trim() || busy) return
    setBusy(true)
    setErr(null)
    try {
      const res = await redeemInviteCode(code)
      if (!res.ok) {
        setErr(res.error || 'Could not activate invite code.')
      } else {
        setCode('')
      }
    } finally {
      setBusy(false)
    }
  }

  if (app.backendUrl && app.token) {
    if (!notice) return null
    return (
      <div className="rounded-xl border border-emerald-600/40 bg-emerald-500/10 p-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[14px] font-bold text-text">
            ✓ {notice.reclaimed ? 'Restored' : 'Activated'} for {notice.label}
          </div>
          <Button variant="ghost" size="sm" onClick={() => clearLastInviteNotice()}>
            Dismiss
          </Button>
        </div>
        <div className="text-[12px] text-text-dim leading-snug">
          Connected to <span className="font-mono text-text">api.om3ga.ai</span>.{' '}
          {notice.includeAi
            ? 'Voice Wake, Clear Voice, Navigation, and bundled AI Chat are all ready on your G2 glasses.'
            : 'Voice Wake, Clear Voice, and Navigation are ready on your G2 glasses.'}
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-black/20 bg-black/5 p-3.5 space-y-3">
      <div className="space-y-0.5">
        <div className="text-[15px] font-bold text-text">Have a Beta Invite Code?</div>
        <div className="text-[12px] text-text-dim leading-snug">
          Enter the short code texted to you and tap <strong>Activate</strong> — everything connects automatically.
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleActivate()
          }}
          placeholder="OM3GA-XXXXXX"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          className="flex-1 min-w-0 rounded-lg border border-black/25 bg-input-bg text-text px-3 py-2 text-[14px] font-mono tracking-wider uppercase"
        />
        <Button
          variant="highlight"
          size="default"
          disabled={busy || !code.trim()}
          onClick={() => void handleActivate()}
        >
          {busy ? 'Activating…' : 'Activate'}
        </Button>
      </div>

      {err && (
        <div className="rounded border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[12px] text-red-700">
          {err}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-black/10 pt-2.5">
        <div className="text-[11px] text-text-dim leading-snug">
          Have a bearer token or self-hosting? Crypto, Drive Nav &amp; local Calendar work offline now.
        </div>
        <Button variant="secondary" size="sm" onClick={onOpenSettings} className="shrink-0">
          Server Setup
        </Button>
      </div>
    </div>
  )
}

export function HubCustomizerCard() {
  const [tab, setTab] = useState<PhoneTab>('home')
  const [mdFilter, setMdFilter] = useState<MdFileSource | 'all'>('all')
  const [mdOpenFileId, setMdOpenFileId] = useState<string | null>(null)
  function openTab(next: PhoneTab) {
    setTab(next)
    if (next === 'files') {
      setMdFilter('all')
      setMdOpenFileId(null)
    }
    try { window.scrollTo(0, 0) } catch {}
  }

  function openSavedMdFiles(src: MdFileSource | 'all' = 'all', fileId?: string) {
    setMdFilter(src)
    setMdOpenFileId(fileId ?? null)
    setTab('files')
    try { window.scrollTo(0, 0) } catch {}
  }

  function openVoiceCommandsSection() {
    setTab('settings')
    setTimeout(() => {
      try {
        document
          .getElementById('om3ga-voice-commands-section')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      } catch {}
    }, 80)
  }

  // Keep user on Language Co-Pilot when starting Conversation Mode (no forced ClearVoice jump)
  const [showReadmeModal, setShowReadmeModal] = useState(false)
  function openMasterReadmeSection() {
    setTab('advanced')
    setTimeout(() => {
      try {
        document
          .getElementById('om3ga-master-readme')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      } catch {}
    }, 90)
  }
  const [prefs, setPrefs] = useState(getHubPrefs)
  const [, setTick] = useState(0)
  const [newCoin, setNewCoin] = useState('')
  const [copiedAi, setCopiedAi] = useState(false)
  const [copiedGuideLink, setCopiedGuideLink] = useState(false)
  const lastCopilotTsRef = useRef<number>(getLatestSpanishResult()?.ts ?? 0)
  const [langOffNotice, setLangOffNotice] = useState(false)

  useEffect(() => {
    const u1 = subscribeHubConfig(() => setPrefs(getHubPrefs()))
    const u2 = subscribeCrypto(() => setTick((n) => n + 1))
    const u3 = subscribeOffline(() => setTick((n) => n + 1))
    const u4 = subscribeCopilotLangs(() => {
      setTick((n) => n + 1)
      const latest = getLatestSpanishResult()
      if (
        latest &&
        latest.mode === 'say' &&
        latest.spanishPhrase &&
        latest.ts > lastCopilotTsRef.current
      ) {
        lastCopilotTsRef.current = latest.ts
        if (getHubPrefs().copilotShowOnPhone) {
          openTab('copilot')
        }
      }
    })
    const u5 = subscribeVoiceWake(() => setTick((n) => n + 1))
    const u6 = subscribeMedia(() => setTick((n) => n + 1))
    void refreshMediaStatus()
    return () => {
      u1()
      u2()
      u3()
      u4()
      u5()
      u6()
    }
  }, [])

  function moveModule(id: HubModuleId, dir: -1 | 1, visibleList?: HubModuleId[]) {
    const order = [...prefs.moduleOrder]
    if (visibleList && visibleList.length > 1) {
      const vIdx = visibleList.indexOf(id)
      const vTarget = vIdx + dir
      if (vIdx < 0 || vTarget < 0 || vTarget >= visibleList.length) return
      const otherId = visibleList[vTarget]!
      const iA = order.indexOf(id)
      const iB = order.indexOf(otherId)
      if (iA < 0 || iB < 0) return
      order[iA] = otherId
      order[iB] = id
      updateHubPrefs({ moduleOrder: order })
      return
    }
    const idx = order.indexOf(id)
    const target = idx + dir
    if (idx < 0 || target < 0 || target >= order.length) return
    const tmp = order[idx]!
    order[idx] = order[target]!
    order[target] = tmp
    updateHubPrefs({ moduleOrder: order })
  }

  function toggleModule(id: HubModuleId) {
    const hidden = new Set(prefs.hiddenModules)
    if (hidden.has(id)) {
      hidden.delete(id)
      if (id === 'spanish' && getEnabledCopilotLangs().length === 0) {
        setEnabledCopilotLangs(['es'])
      }
    } else {
      hidden.add(id)
    }
    updateHubPrefs({ hiddenModules: Array.from(hidden) })
  }

  function handleToggleLanguage(langId: CopilotLang) {
    const next = toggleCopilotLang(langId)
    if (next.length === 0) {
      const hidden = new Set(prefs.hiddenModules)
      hidden.add('spanish')
      updateHubPrefs({ hiddenModules: Array.from(hidden) })
      setLangOffNotice(true)
    }
  }

  function handleAddCoin() {
    if (!newCoin.trim()) return
    addCustomCryptoCoin(newCoin)
    setNewCoin('')
  }

  const GITHUB_REPO_URL = 'https://github.com/mind-of-om3ga/om3ga-hub-g2'
  const MASTER_README_URL = 'https://github.com/mind-of-om3ga/om3ga-hub-g2#readme'

  async function fetchMasterReadmeText(): Promise<string> {
    try {
      const res = await fetch('./README.md')
      if (res.ok) return await res.text()
    } catch {}
    return buildAiInstallerPrompt()
  }

  async function copyToClipboardSafe(txt: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(txt)
      return true
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = txt
        document.body.appendChild(ta)
        ta.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(ta)
        return ok
      } catch {
        return false
      }
    }
  }

  async function copyAiPrompt() {
    const txt = await fetchMasterReadmeText()
    const ok = await copyToClipboardSafe(txt)
    if (ok) {
      setCopiedAi(true)
      setTimeout(() => setCopiedAi(false), 3000)
    } else {
      setShowReadmeModal(true)
    }
  }

  async function copyGuideLink() {
    const ok = await copyToClipboardSafe(MASTER_README_URL)
    if (ok) {
      setCopiedGuideLink(true)
      setTimeout(() => setCopiedGuideLink(false), 3000)
    } else {
      setShowReadmeModal(true)
    }
  }

  async function downloadAiGuide() {
    const text = await fetchMasterReadmeText()
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'OM3GA_HUB_README.txt'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function handleToggleShadeMaster() {
    if (!prefs.widgetShadeEnabled) {
      const nextList: ShadeWidgetId[] =
        prefs.enabledShadeWidgets.length > 0
          ? prefs.enabledShadeWidgets
          : ['clearvoice', 'media', 'calendar', 'crypto']
      updateHubPrefs({ widgetShadeEnabled: true, enabledShadeWidgets: nextList })
    } else {
      updateHubPrefs({ widgetShadeEnabled: false })
    }
  }

  function handleToggleShadeWidget(wid: ShadeWidgetId) {
    const cur = prefs.enabledShadeWidgets
    if (cur.includes(wid)) {
      const next = cur.filter((x) => x !== wid)
      if (next.length === 0) {
        updateHubPrefs({ enabledShadeWidgets: [], widgetShadeEnabled: false })
      } else {
        updateHubPrefs({ enabledShadeWidgets: next })
      }
    } else {
      updateHubPrefs({ enabledShadeWidgets: [...cur, wid], widgetShadeEnabled: true })
    }
  }

    const batPill = formatBatteryPill()
  const online = isPcOnline()
  const activeMode: ConnMode = getConnMode()
  const catalogCoins = getAllCatalogCoins()
  const enabledSyms = getEnabledSymbols()

  return (
    <div
      className="space-y-4"
      onFocusCapture={(e) => {
        const t = e.target as HTMLElement | null
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
          setTimeout(() => {
            try {
              t.scrollIntoView({ behavior: 'smooth', block: 'center' })
            } catch {}
          }, 260)
        }
      }}
    >
      <MovieModeFullScreenHost />
      {langOffNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-w-sm rounded-lg border border-white/20 bg-neutral-900 p-4 space-y-3 shadow-xl">
            <div className="text-sm font-semibold">Language Co-Pilot Turned Off</div>
            <div className="text-xs text-text-dim leading-relaxed">
              Since all languages were turned off, the Language Co-Pilot module has been turned off automatically. Next time, you can turn the whole module off directly right here if you don&apos;t want any languages on.
            </div>
            <div className="flex justify-end">
              <Button variant="secondary" size="sm" onClick={() => setLangOffNotice(false)}>
                Got it
              </Button>
            </div>
          </div>
        </div>
      )}

      <ReadmeViewerModal open={showReadmeModal} onClose={() => setShowReadmeModal(false)} />
      <style>{OM3GA_READABLE_CSS}</style>

      {/* Top-of-App Master Setup README Banner (jumps directly to unified README section) */}
      <button
        type="button"
        onClick={() => openMasterReadmeSection()}
        className="w-full text-left rounded-xl border border-black/20 bg-black/5 hover:bg-black/10 active:bg-black/15 px-3.5 py-2.5 space-y-0.5 transition-colors"
      >
        <div className="text-[14px] font-bold text-text flex items-center justify-between gap-2">
          <span>Master Setup README &amp; AI Guide</span>
          <span className="underline shrink-0 text-[13px]">Open ↓</span>
        </div>
        <div className="text-[12px] text-text-dim leading-snug">
          One complete guide for iPhone, Android, AI Chat, Crypto, Calendar, Nav, Mac Relay, Server &amp; Terminals — tap to copy, download, or read.
        </div>
      </button>

      {/* Live Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1.5 rounded-xl border border-black/15 bg-black/5 px-3 py-2 min-h-[42px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>{online ? '● Online' : '○ Offline'}</Badge>
          {batPill && <Badge>{batPill}</Badge>}
          <button
            type="button"
            onClick={() => openVoiceCommandsSection()}
            className="om3ga-pill-btn inline-flex items-center gap-1 rounded-full border border-black/15 bg-white/75 hover:bg-white active:bg-black/10 px-2 py-0.5 text-[12px] font-semibold text-text whitespace-nowrap transition-colors"
            title="Tap to view or change Verbal Commands in Settings"
          >
            <span>Verbal Commands:</span>
            <span
              className="font-bold"
              style={{ color: prefs.voiceWakeEnabled ? '#16a34a' : '#dc2626' }}
            >
              {prefs.voiceWakeEnabled ? 'On' : 'Off'}
            </span>
          </button>
        </div>
        <span className="text-[12px] font-mono font-semibold text-text-dim shrink-0">
          v{OM3GA_CONFIG.version}
        </span>
      </div>

      {/* Full-Screen Back Bar (shown inside every app tab) */}
      {tab !== 'home' && (
        <div className="flex items-center gap-3 pb-1">
          <Button
            variant="secondary"
            size="default"
            className="min-h-[46px] px-4 text-[16px] font-bold shrink-0"
            onClick={() => openTab('home')}
          >
            ‹ All Apps
          </Button>
          <div className="text-[20px] font-bold truncate">
            {tab === 'clearvoice'
              ? 'Clear Voice'
              : tab === 'widgets'
                ? 'Widgets'
                : tab === 'ai'
                  ? 'AI Chat'
                  : tab === 'copilot'
                    ? 'Language Co-Pilot'
                    : tab === 'nav'
                      ? 'Drive Nav'
                      : tab === 'notes'
                        ? 'Voice Notes'
                        : tab === 'files'
                          ? 'Saved Files (.md)'
                          : tab === 'crypto'
                          ? 'Crypto'
                          : tab === 'settings'
                            ? 'Settings'
                            : tab === 'advanced'
                              ? 'Advanced Settings'
                              : 'Advanced App Configuration'}
          </div>
        </div>
      )}

      {/* HOME: Clean Card Grid (Apps + Widgets + 3-Tier Settings) */}
      {tab === 'home' && (
        <div className="space-y-3">
          <UnconfiguredHomeBanner onOpenSettings={() => openMasterReadmeSection()} />
          <HomeBrightnessBar />
          {(
            [
              {
                id: 'clearvoice' as PhoneTab,
                title: 'Clear Voice',
                desc: 'Live captions, own-voice dimming & voice profile',
                extra: <HomeClearVoiceStatus />,
              },
              {
                id: 'widgets' as PhoneTab,
                title: 'Widgets',
                desc: 'Top pull-down shade widgets on your glasses',
              },
              {
                id: 'ai' as PhoneTab,
                title: 'AI Chat',
                desc: 'Wire up to 3 AI chats (Grok, Gemini, ChatGPT or Custom)',
              },
              {
                id: 'copilot' as PhoneTab,
                title: 'Language Co-Pilot',
                desc: 'Live translation, phone hand-off & active languages',
              },
              {
                id: 'nav' as PhoneTab,
                title: 'Drive Nav',
                desc: 'Turn-by-turn directions on your glasses',
              },
              {
                id: 'notes' as PhoneTab,
                title: 'Voice Notes',
                desc: 'Hands-free voice capture & saved notes',
              },
              {
                id: 'files' as PhoneTab,
                title: 'Saved Files (.md)',
                desc: 'Open, copy, share, AirDrop, or delete saved Markdown files',
                extra: <HomeSavedFilesBadge />,
              },
              {
                id: 'crypto' as PhoneTab,
                title: 'Crypto',
                desc: 'Portfolio holdings, spot tracker & custom coins',
              },
              {
                id: 'settings' as PhoneTab,
                title: 'Settings',
                desc: 'Display, glasses controls, voice wake & menu order',
              },
              {
                id: 'advanced' as PhoneTab,
                title: 'Advanced Settings',
                desc: 'Server bridge, Terminals, O3 (future) & overrides',
              },
              {
                id: 'adv-apps' as PhoneTab,
                title: 'Advanced App Configuration',
                desc: 'Messages, Call Alerts, Multi-Account Email & Calendar',
              },
            ]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openTab(item.id)}
              className="w-full text-left rounded-xl border border-black/20 bg-black/5 hover:bg-black/10 active:bg-black/15 px-4 py-4 flex items-center justify-between gap-3 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[19px] font-bold leading-snug">{item.title}</div>
                <div className="text-[15px] text-text-dim leading-snug mt-0.5">{item.desc}</div>
                {item.extra}
              </div>
              <div className="text-[24px] font-bold text-text-dim shrink-0">›</div>
            </button>
          ))}
          <PaidServicesCard />
        </div>
      )}


      {/* TAB: CLEAR VOICE */}
      {tab === 'clearvoice' && <ClearVoiceFullScreen onOpenMdFiles={openSavedMdFiles} />}

      {/* TAB: WIDGETS (Top Pull-Down Widgets ONLY) */}
      {tab === 'widgets' && (
        <div className="space-y-4">
          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-normal-subtitle">Top Pull-Down Widgets (▾)</div>
                <div className="text-[11px] text-text-dim leading-snug">
                  Scroll one notch above row 0 on any screen to highlight [▾ 2TAP: OPEN WIDGETS], cycle widgets with ◂ / ▸, and tap (▴ CLOSE WIDGET) at the bottom.
                </div>
              </div>
              <Button
                variant={prefs.widgetShadeEnabled ? 'secondary' : 'ghost'}
                size="sm"
                onClick={handleToggleShadeMaster}
              >
                {prefs.widgetShadeEnabled ? 'ON' : 'OFF'}
              </Button>
            </div>

            {prefs.widgetShadeEnabled && (
              <div className="space-y-1.5 border-t border-white/10 pt-2">
                <div className="text-[11px] font-medium text-text-dim">
                  Active Top Widgets:
                </div>
                {ALL_SHADE_WIDGETS.map((w) => {
                  const wOn = prefs.enabledShadeWidgets.includes(w.id)
                  const curTarget: MediaTargetPref = getMediaStatus().targetPref
                  return (
                    <div
                      key={w.id}
                      className="rounded border border-black/15 bg-white px-2.5 py-2 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="pr-2">
                          <div className="text-xs font-medium">
                            {wOn ? '● ' : '○ '}
                            {w.title}
                          </div>
                          <div className="text-[11px] text-text-dim">{w.desc}</div>
                        </div>
                        <Button
                          variant={wOn ? 'secondary' : 'ghost'}
                          size="sm"
                          onClick={() => handleToggleShadeWidget(w.id)}
                        >
                          {wOn ? 'ON' : 'OFF'}
                        </Button>
                      </div>

                      {w.id === 'clearvoice' && wOn && (
                        <div className="border-t border-black/10 pt-2">
                          <Button variant="secondary" size="default" className="w-full" onClick={() => openTab('clearvoice')}>
                            Open Clear Voice Controls ›
                          </Button>
                        </div>
                      )}

                      {w.id === 'media' && wOn && (
                        <div className="border-t border-white/10 pt-2 space-y-1.5">
                          <div className="text-[11px] text-text-dim leading-snug">
                            Controls active playback in Spotify, YouTube/Chrome, VLC, or Apple Music on your chosen host:
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(['auto', 'linux', 'mac'] as MediaTargetPref[]).map((t) => (
                              <Button
                                key={t}
                                variant={curTarget === t ? 'secondary' : 'ghost'}
                                size="sm"
                                onClick={() => void setMediaTarget(t)}
                              >
                                {t === 'auto' ? 'Auto' : t === 'linux' ? 'Linux PC' : 'Mac'}
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: AI ASSISTANT */}
      {tab === 'ai' && (
        <AiAssistantCard
          enabledOnGlasses={!prefs.hiddenModules.includes('grok')}
          onToggleGlasses={() => toggleModule('grok')}
          onOpenMdFiles={openSavedMdFiles}
        />
      )}

      {/* TAB: LANGUAGE CO-PILOT */}
      {tab === 'copilot' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-[16px] font-bold">Show Language Co-Pilot on Glasses</div>
              <div className="text-[13px] text-text-dim">
                Enable or hide Language Co-Pilot in your glasses menu.
              </div>
            </div>
            <Button
              variant={!prefs.hiddenModules.includes('spanish') ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => toggleModule('spanish')}
            >
              {!prefs.hiddenModules.includes('spanish') ? 'ON' : 'OFF'}
            </Button>
          </div>

          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2">
            <div className="text-normal-subtitle">Active Languages on Glasses</div>
            <div className="text-[11px] text-text-dim">
              Spanish is enabled by default. Toggle which languages appear in Language Co-Pilot:
            </div>
            <div className="space-y-1.5">
              {COPILOT_LANGS.map((lang) => {
                const langOn = getEnabledCopilotLangs().includes(lang.id)
                return (
                  <div
                    key={lang.id}
                    className="rounded border border-black/15 bg-white px-2.5 py-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium">
                        {langOn ? '● ' : '○ '}
                        {lang.name} ({lang.short})
                      </span>
                      <Button
                        variant={langOn ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => handleToggleLanguage(lang.id)}
                      >
                        {langOn ? 'ON' : 'OFF'}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <MdAutoSaveBar
            source="copilot"
            description="Automatically saves finished translation conversations as .md files when you tap ✕ to stop."
            onOpenFiles={(src) => openSavedMdFiles(src)}
            extraAction={{
              label: 'Save Log (.md)',
              disabled: getCopilotConversationState().entries.length === 0,
              onClick: () => {
                const saved = saveCopilotConversationToMdNow()
                if (saved) openSavedMdFiles('copilot', saved.id)
              },
            }}
          />

          <CopilotPhoneScreen />
        </div>
      )}

      {/* TAB: DRIVE NAV */}
      {tab === 'nav' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-[16px] font-bold">Show Navigation on Glasses</div>
              <div className="text-[13px] text-text-dim">
                Say &quot;Hey Omega, navigate to ...&quot; anytime.
              </div>
            </div>
            <Button
              variant={!prefs.hiddenModules.includes('nav') ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => toggleModule('nav')}
            >
              {!prefs.hiddenModules.includes('nav') ? 'ON' : 'OFF'}
            </Button>
          </div>
          <NavManagerCard />
        </div>
      )}

      {/* TAB: VOICE NOTES */}
      {tab === 'notes' && (
        <VoiceNotesCard
          enabledOnGlasses={!prefs.hiddenModules.includes('notes')}
          onToggleGlasses={() => toggleModule('notes')}
          onOpenMdFiles={openSavedMdFiles}
        />
      )}

      {/* TAB: SAVED .MD FILES */}
      {tab === 'files' && (
        <SavedMdFilesCard
          initialFilter={mdFilter}
          initialOpenFileId={mdOpenFileId}
        />
      )}

      {/* TAB: CRYPTO */}
      {tab === 'crypto' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-[16px] font-bold">Show Crypto on Glasses</div>
              <div className="text-[13px] text-text-dim">
                Live spot prices &amp; holdings watchlist (no server or API key needed).
              </div>
            </div>
            <Button
              variant={!prefs.hiddenModules.includes('crypto') ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => toggleModule('crypto')}
            >
              {!prefs.hiddenModules.includes('crypto') ? 'ON' : 'OFF'}
            </Button>
          </div>

          <PortfolioManagerCard />

          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-normal-subtitle">Crypto Watchlist</div>
                <div className="text-[11px] text-text-dim">
                  Toggle coins shown on your glasses
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void refreshCryptoPrices()}
              >
                ↻ Refresh
              </Button>
            </div>

            <div className="space-y-1.5">
              {catalogCoins.map((coin) => {
                const on = enabledSyms.includes(coin.symbol)
                const q = getCoinQuote(coin.symbol)
                const pStr = formatPriceShort(q?.price)
                const pctStr = formatPctShort(q?.pct24h)
                return (
                  <div
                    key={coin.symbol}
                    className="flex items-center justify-between rounded border border-white/10 px-2.5 py-2"
                  >
                    <div>
                      <div className="text-xs font-medium">
                        {on ? '● ' : '○ '}
                        {coin.name} ({coin.symbol})
                      </div>
                      <div className="text-[11px] font-mono text-text-dim">
                        Spot: {pStr} {pctStr ? `(${pctStr})` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {coin.isCustom && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeCustomCryptoCoin(coin.symbol)}
                        >
                          ✕
                        </Button>
                      )}
                      <Button
                        variant={on ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => toggleCryptoSymbol(coin.symbol)}
                      >
                        {on ? 'ON' : 'OFF'}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2">
            <div className="text-normal-subtitle">Add Additional Crypto</div>
            <p className="text-xs text-text-dim">
              Enter any ticker symbol (e.g. <span className="font-mono">HBAR</span>, <span className="font-mono">ADA</span>, <span className="font-mono">DOGE</span>, <span className="font-mono">LINK</span>, <span className="font-mono">AVAX</span>) to add it directly to your glasses watchlist.
            </p>
            <div className="flex gap-1.5">
              <input
                placeholder="Ticker symbol (e.g. HBAR)"
                className="flex-1 rounded border border-black/20 bg-input-bg text-text px-2.5 py-1.5 text-xs font-mono"
                value={newCoin}
                onChange={(e) => setNewCoin(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddCoin()
                }}
              />
              <Button variant="secondary" size="sm" onClick={handleAddCoin}>
                + Add Coin
              </Button>
            </div>
            <div className="pt-1 text-[11px] text-text-dim">
              Need to look up a coin&apos;s ticker symbol?{' '}
              <a
                href="https://coinmarketcap.com/"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                Browse symbols on CoinMarketCap ↗
              </a>
            </div>
          </div>
        </div>
      )}

      {/* TAB: SETTINGS (Everyday User Controls) */}
      {tab === 'settings' && (
        <div className="space-y-4">
          <DisplayBrightnessCard />

          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[15px] font-semibold">Home Screen Favorites</div>
                <div className="text-[12px] text-text-dim">
                  Quick-launch row below clock &amp; status (auto-centered for 1–4 filled slots)
                </div>
              </div>
              <Button
                variant={prefs.homeFavoritesEnabled ? 'highlight' : 'ghost'}
                size="sm"
                onClick={() => updateHubPrefs({ homeFavoritesEnabled: !prefs.homeFavoritesEnabled })}
              >
                {prefs.homeFavoritesEnabled ? 'ON' : 'OFF'}
              </Button>
            </div>
            {prefs.homeFavoritesEnabled && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {[0, 1, 2, 3].map((slot) => (
                    <div key={slot} className="space-y-1">
                      <label className="text-normal-detail text-text-dim">
                        Favorite {slot + 1}
                      </label>
                      <Select
                        value={prefs.homeFavorites[slot] ?? 'none'}
                        options={HOME_FAVORITE_OPTIONS.map((o) => ({
                          value: o.id,
                          label: o.title,
                        }))}
                        onValueChange={(v) => {
                          const next: [HomeFavoriteId, HomeFavoriteId, HomeFavoriteId, HomeFavoriteId] = [
                            ...prefs.homeFavorites,
                          ]
                          next[slot] = v as HomeFavoriteId
                          updateHubPrefs({ homeFavorites: next })
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="text-[12px] text-text-dim">
                  Preview:{' '}
                  <span className="font-mono font-semibold text-black">
                    {prefs.homeFavorites
                      .filter((f) => f !== 'none')
                      .map((f) => getHomeFavoriteShortLabel(f))
                      .join(' / ') || '(hidden — no favorites selected)'}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
            <div className="text-[15px] font-semibold">Header Display</div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-normal-detail text-text-dim">Top Header Style</label>
                <Select
                  value={prefs.headerPill}
                  options={PILL_OPTS}
                  onValueChange={(v) => updateHubPrefs({ headerPill: v as HeaderPillMode })}
                />
              </div>

              <div className="space-y-1">
                <label className="text-normal-detail text-text-dim">Header Battery</label>
                <Select
                  value={prefs.batteryMode}
                  options={BAT_OPTS}
                  onValueChange={(v) => updateHubPrefs({ batteryMode: v as BatteryDisplayMode })}
                />
              </div>
            </div>

            {prefs.headerPill === 'weather' && (
              <div className="space-y-1">
                <label className="text-normal-detail text-text-dim">Temperature Unit</label>
                <Select
                  value={prefs.tempUnit}
                  options={UNIT_OPTS}
                  onValueChange={(v) => updateHubPrefs({ tempUnit: v as TempUnit })}
                />
              </div>
            )}
          </div>

          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-3">
            <div className="text-normal-subtitle">Glasses &amp; Input Controls</div>

            <div className="space-y-1">
              <label className="text-normal-detail text-text-dim">
                Glasses Root Menu Layout
              </label>
              <Select
                value={prefs.hubLayout}
                options={LAYOUT_OPTS}
                onValueChange={(v) => updateHubPrefs({ hubLayout: v as HubLayoutMode })}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-normal-detail text-text-dim">Input Profile (Ring / Temple)</label>
                <Select
                  value={prefs.inputProfile}
                  options={PROFILE_OPTS}
                  onValueChange={(v) => updateHubPrefs({ inputProfile: v as InputProfile })}
                />
              </div>

              <div className="space-y-1">
                <label className="text-normal-detail text-text-dim">Swipe Direction</label>
                <Select
                  value={prefs.invertScroll ? 'inverted' : 'natural'}
                  options={SCROLL_OPTS}
                  onValueChange={(v) => updateHubPrefs({ invertScroll: v === 'inverted' })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded border border-black/15 bg-black/5 p-2.5">
              <div>
                <div className="text-[12px] font-medium">R1 Ring Taps &amp; Swipes</div>
                <div className="text-[11px] text-text-dim leading-snug">
                  ON (default): use both R1 ring controls and voice commands. OFF: ignore all R1 ring input for pure hands-free voice control.
                </div>
              </div>
              <Button
                variant={prefs.ringTapsEnabled ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => updateHubPrefs({ ringTapsEnabled: !prefs.ringTapsEnabled })}
              >
                {prefs.ringTapsEnabled ? 'ON' : 'OFF'}
              </Button>
            </div>

            <div className="space-y-1">
              <label className="text-normal-detail text-text-dim">
                1-Tap Shortcut (Optional — Off by default)
              </label>
              <Select
                value={prefs.singleTapAction}
                options={SHORTCUT_OPTS}
                onValueChange={(v) => updateHubPrefs({ singleTapAction: v as SingleTapShortcut })}
              />
              <p className="text-[11px] text-text-dim leading-snug pt-0.5">
                Off by default because the R1 ring frequently misreads swipes and double-taps as single taps, and adjusting the glasses can trigger accidental temple taps. For reliable silent launches, use Home Favorites, the phone app, or voice wake.
              </p>
            </div>
          </div>

          {(() => {
            const vw = getVoiceWakeStatus()
            const badgeTxt = !vw.enabled
              ? 'OFF'
              : vw.pausedByAppMic
                ? 'PAUSED (APP MIC)'
                : vw.armed
                  ? '● ARMED'
                  : vw.listening && vw.packetsReceived > 0
                    ? '● G2 MIC LIVE'
                    : vw.listening
                      ? '● LISTENING'
                      : 'CONNECTING G2…'
            return (
              <div id="om3ga-voice-commands-section" className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-normal-subtitle">&quot;Hey Omega&quot; Hands-Free Voice</div>
                    <div className="h-[24px] flex items-center">
                      <Badge>{badgeTxt}</Badge>
                    </div>
                    <div className="text-[11px] text-text-dim leading-snug">
                      Hands-free G2 glasses mic listener. Say &quot;Hey Omega, start Clear Voice&quot;, &quot;Hey Omega, open AI Chat&quot;, &quot;Hey Omega, open Terminals&quot;, or &quot;Hey Omega, navigate to...&quot;.
                    </div>
                  </div>
                  <Button
                    variant={vw.enabled ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => void toggleVoiceWakeFromUi()}
                  >
                    {vw.enabled ? 'ON' : 'OFF'}
                  </Button>
                </div>

                <div
                  className={`flex items-center justify-between gap-2 border-t border-white/10 pt-2 ${!vw.enabled ? 'opacity-50' : ''}`}
                >
                  <div>
                    <div className="text-[12px] font-medium">Quick &quot;Omega&quot; Commands</div>
                    <div className="text-[11px] text-text-dim leading-snug">
                      {vw.enabled
                        ? 'OFF (default): always say "Hey Omega, ...". ON: drop "Hey" — say "Omega" to wake or "Omega, <command>" directly.'
                        : 'Requires "Hey Omega" Hands-Free Voice to be ON.'}
                    </div>
                  </div>
                  <Button
                    variant={vw.enabled && prefs.quickOmegaCommands ? 'secondary' : 'ghost'}
                    size="sm"
                    disabled={!vw.enabled}
                    onClick={() => {
                      if (!vw.enabled) return
                      updateHubPrefs({ quickOmegaCommands: !prefs.quickOmegaCommands })
                    }}
                  >
                    {vw.enabled && prefs.quickOmegaCommands ? 'ON' : 'OFF'}
                  </Button>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                  <div className="text-[11px] text-text-dim">
                    Full list of preprogrammed voice commands
                  </div>
                  <VoiceCommandsButton />
                </div>

                {vw.micError && (
                  <div className="text-[11px] text-red-400">
                    Mic error: {vw.micError}
                  </div>
                )}

                {vw.enabled && (
                  <div className="border-t border-white/10 pt-2 space-y-1">
                    <div className="h-[20px] leading-[20px] truncate text-[11px] font-mono text-text-dim">
                      {vw.lastHeard ? `Last heard: "${vw.lastHeard}"` : 'Last heard: —'}
                    </div>
                    <div className="h-[20px] leading-[20px] truncate text-[11px] font-mono text-emerald-700">
                      {vw.lastCommand ? `Last routed: "${vw.lastCommand}"` : 'Last routed: —'}
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-normal-subtitle">Glasses Menu Order</div>
                <div className="text-[11px] text-text-dim">
                  Reorder or toggle apps shown on your glasses (Communications start OFF until you turn them on)
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => resetHubPrefs()}>
                Reset
              </Button>
            </div>

            <div className="space-y-1.5">
              {(() => {
                const visibleMenuIds = prefs.moduleOrder.filter((id) => {
                  if (prefs.hubLayout !== 'flat' && id === 'status') return false
                  const isEveryday = EVERYDAY_MENU_MODULES.includes(id)
                  const isComms = id === 'messages' || id === 'calls' || id === 'email'
                  const isEnabled = !prefs.hiddenModules.includes(id)
                  return isEveryday || isComms || isEnabled
                })
                return visibleMenuIds.map((id, idx) => {
                  const meta = ALL_HUB_MODULES.find((m) => m.id === id)!
                  const isOn = !prefs.hiddenModules.includes(id)
                  const parentCat = HUB_CATEGORIES.find((c) => c.members.includes(id))
                  const catTag = parentCat ? parentCat.title : 'TOP LEVEL'
                  return (
                    <div
                      key={id}
                      className="rounded border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium">
                            {isOn ? '● ' : '○ '}
                            {meta.title}
                          </span>
                          <Badge>{catTag}</Badge>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={idx === 0}
                          onClick={() => moveModule(id, -1, visibleMenuIds)}
                        >
                          ▲
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={idx === visibleMenuIds.length - 1}
                          onClick={() => moveModule(id, 1, visibleMenuIds)}
                        >
                          ▼
                        </Button>
                        <Button
                          variant={isOn ? 'secondary' : 'ghost'}
                          size="sm"
                          onClick={() => toggleModule(id)}
                        >
                          {isOn ? 'ON' : 'OFF'}
                        </Button>
                      </div>
                    </div>
                  )
                })
              })()}
            </div>
          </div>

          <UserNotesCard onOpenReadme={() => openMasterReadmeSection()} />
        </div>
      )}

      {/* Keep Connect mounted so auto-connect runs on app boot; visible inside Advanced Settings */}
      <div className={tab === 'advanced' ? 'space-y-4' : 'hidden'}>
        <Connect />
      </div>

      {/* TAB: ADVANCED SETTINGS (Power Users, Dev Bridge, Terminals, O3) */}
      {tab === 'advanced' && (
        <div className="space-y-4">
          {/* Terminals (Renamed from AI Terminals, OFF by default) */}
          {(() => {
            const meta = ALL_HUB_MODULES.find((m) => m.id === 'terminals')!
            const isOn = !prefs.hiddenModules.includes('terminals')
            return (
              <div className="rounded border border-black/15 bg-black/5 p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-normal-subtitle">{meta.title}</span>
                      <Badge>{meta.requirementBadge}</Badge>
                    </div>
                    <div className="text-[11px] text-text-dim leading-snug">
                      {meta.desc}
                    </div>
                  </div>
                  <Button
                    variant={isOn ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => toggleModule('terminals')}
                  >
                    {isOn ? 'ON' : 'OFF'}
                  </Button>
                </div>
                {isOn && (
                  <>
                    <HostedModuleNotice
                      moduleId="terminals"
                      onOpenSettings={() => openMasterReadmeSection()}
                    />
                    <Divider />
                    <TerminalSessionsPanel />
                    <SettingsCard />
                  </>
                )}
              </div>
            )
          })()}

          {/* O3 (Default OFF — Future Feature) */}
          {(() => {
            const meta = ALL_HUB_MODULES.find((m) => m.id === 'o3')!
            const isOn = !prefs.hiddenModules.includes('o3')
            return (
              <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-normal-subtitle">O3</span>
                      <Badge>FUTURE FEATURE</Badge>
                    </div>
                    <div className="text-[11px] text-text-dim leading-snug">
                      {meta.desc}
                    </div>
                  </div>
                  <Button
                    variant={isOn ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => toggleModule('o3')}
                  >
                    {isOn ? 'ON' : 'OFF'}
                  </Button>
                </div>
                {isOn && (
                  <HostedModuleNotice
                    moduleId="o3"
                    onOpenSettings={() => openMasterReadmeSection()}
                  />
                )}
              </div>
            )
          })()}

          {/* Connection Mode Overrides */}
          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-normal-subtitle">Connection Mode Overrides</span>
              <Button
                variant={prefs.connectionOverridesEnabled ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() =>
                  updateHubPrefs({
                    connectionOverridesEnabled: !prefs.connectionOverridesEnabled,
                  })
                }
              >
                {prefs.connectionOverridesEnabled ? 'Enabled (ON)' : 'Enable Overrides (OFF)'}
              </Button>
            </div>

            <div className="text-xs text-text-dim space-y-1.5 leading-relaxed">
              <p>
                <strong>What this does &amp; when to use it:</strong> By default, OM3GA HUB stays locked in <strong>Auto</strong>—using your live Online companion server when connected and automatically falling back to on-device Phone AI when offline.
              </p>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  <strong>Phone Only (Force Local AI):</strong> Runs speech recognition and translation 100% locally on your phone. Best for airplanes or weak signal (pauses server apps like Email, AI Assistant &amp; Terminals).
                </li>
                <li>
                  <strong>Server Only (Disable Local AI):</strong> Never loads local neural weights into phone memory to save iPhone battery &amp; RAM on reliable Wi-Fi / Tailscale.
                </li>
              </ul>
              <p className="text-[11px]">
                Turning <strong>Enable Overrides</strong> back OFF immediately resets your glasses safely to <strong>Auto</strong>.
              </p>
            </div>

            {prefs.connectionOverridesEnabled && (
              <div className="pt-1 space-y-1.5">
                <div className="text-normal-detail text-text-dim">Active Routing Mode</div>
                <div className="grid grid-cols-3 gap-1.5">
                  <Button
                    variant={activeMode === 'auto' ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => setConnMode('auto')}
                  >
                    Auto
                  </Button>
                  <Button
                    variant={activeMode === 'phone' ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => setConnMode('phone')}
                  >
                    Phone Only
                  </Button>
                  <Button
                    variant={activeMode === 'pc' ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => setConnMode('pc')}
                  >
                    Server Only
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Unified Master Setup README & AI Guide (single source of truth) */}
          <div id="om3ga-master-readme" className="rounded border border-black/15 bg-black/5 p-3 space-y-3 scroll-mt-16">
            <div className="space-y-0.5">
              <div className="text-normal-subtitle">Master Setup README &amp; AI Guide</div>
              <div className="text-xs text-text-dim">One complete file — hand it to any AI for 1-on-1 setup help</div>
            </div>
            <p className="text-xs text-text-dim leading-relaxed">
              Every feature in OM3GA HUB — iPhone, Android, AI Chat, Clear Voice, Language Co-Pilot, Drive Nav, Crypto, Calendar, Email, Mac Relay, Server Bridge, and Terminals — is documented in this single README. Copy it, download it, or copy the link, paste it into <strong>ChatGPT, Gemini, Claude, or Grok</strong>, and tell your AI what you want help with (for example: <em>&quot;I know there&apos;s a lot in here, just walk me through Calendar and Mac Relay&quot;</em>). Your AI will skip everything else and guide you one step at a time.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void copyAiPrompt()}>
                {copiedAi ? '✓ Copied Full README!' : 'Copy Full README for AI'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void copyGuideLink()}>
                {copiedGuideLink ? '✓ Copied README Link!' : 'Copy README Link'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void downloadAiGuide()}>
                Download README (.txt)
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setShowReadmeModal(true)}>
                Read README Here
              </Button>
            </div>
            <div className="text-xs text-text-dim pt-1 space-y-1 border-t border-black/10">
              <div>
                GitHub &amp; Master README:{' '}
                <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer" className="underline font-mono">
                  github.com/mind-of-om3ga/om3ga-hub-g2
                </a>
              </div>
              <div>
                Official Site &amp; Docs:{' '}
                <a href="https://om3ga.ai" target="_blank" rel="noreferrer" className="underline font-mono">
                  https://om3ga.ai
                </a>
              </div>
              <div>
                Support Email:{' '}
                <a href="mailto:support@om3ga.ai" className="underline font-mono">
                  support@om3ga.ai
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: ADVANCED APP CONFIGURATION (Messages, Call Alerts, Email, Calendar, Markdown Sync) */}
      {tab === 'adv-apps' && (
        <div className="space-y-4">
          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2.5">
            <div className="text-normal-subtitle">Heavy &amp; Bridge-Linked Integrations</div>
            <div className="text-xs text-text-dim leading-snug">
              Configure Mac SMS/Call relays, IMAP email accounts, and external calendar sync here. Toggle each integration ON when ready to show it on your glasses.
            </div>

            <div className="space-y-2 pt-1">
              {ADVANCED_APP_MODULES.map((id) => {
                const meta = ALL_HUB_MODULES.find((m) => m.id === id)!
                const isOn = !prefs.hiddenModules.includes(id)
                return (
                  <div
                    key={id}
                    className="rounded border border-black/15 bg-white px-2.5 py-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold">
                            {isOn ? '● ' : '○ '}
                            {meta.title}
                          </span>
                          <Badge>{meta.requirementBadge}</Badge>
                        </div>
                        <div className="text-[11px] text-text-dim leading-snug mt-0.5">
                          {meta.requirementDetail}
                        </div>
                      </div>
                      <Button
                        variant={isOn ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => toggleModule(id)}
                      >
                        {isOn ? 'ON' : 'OFF'}
                      </Button>
                    </div>
                    {isOn && (
                      <HostedModuleNotice
                        moduleId={id}
                        onOpenSettings={() => openMasterReadmeSection()}
                      />
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <div className="rounded border border-black/15 bg-black/5 p-3 space-y-2">
            <div className="text-normal-subtitle">Calls &amp; Text Alerts Filter</div>
            <Select
              value={prefs.contactsOnlyAlerts ? 'contacts' : 'all'}
              options={ALERTS_FILTER_OPTS}
              onValueChange={(v) => updateHubPrefs({ contactsOnlyAlerts: v === 'contacts' })}
            />
            <p className="text-[11px] text-text-dim leading-snug pt-0.5">
              Live call alerts, Call Alerts, and Messages show saved contacts only by default to filter out unknown numbers and spam.
            </p>
          </div>

          <CalendarManagerCard />
          <MarkdownSyncCard />
        </div>
      )}
      <div aria-hidden="true" style={{ display: "block", height: "300px", minHeight: "300px", width: "100%", flexShrink: 0 }} />
    </div>
  )
}

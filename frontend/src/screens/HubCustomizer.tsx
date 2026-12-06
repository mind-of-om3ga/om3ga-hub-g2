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
import { HostedModuleNotice } from './HostedModuleNotice'
import { SettingsCard } from './Settings'

type PhoneTab = 'home' | 'clearvoice' | 'copilot' | 'glasses' | 'widgets' | 'planner' | 'nav' | 'crypto' | 'settings'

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
      <div className="flex items-center justify-between rounded border border-white/10 bg-black/20 px-2 py-1.5">
        <div className="pr-2">
          <div className="text-[11px] font-medium">
            Dim Own Voice (Default ON) · Engine: {cv.engine === 'local' ? 'LOCAL' : 'PC'}
          </div>
          <div className="text-[10px] text-text-dim leading-snug">
            Dims your spoken lines instead of hiding them. Locks minimum brightness to Level 2 (40%).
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
  const off = isDisplayOff()
  const err = getBrightnessError()
  const pct = prefs.displayBrightness * 20

  function pickLevel(level: DisplayBrightnessLevel) {
    const chk = validateBrightnessForClearVoice(level, cv.dimOwnVoice)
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
          <span>{cv.dimOwnVoice ? '1 · Lock' : '1 · 20%'}</span>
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
  const off = isDisplayOff()
  const err = getBrightnessError()

  function pickLevel(level: DisplayBrightnessLevel) {
    const chk = validateBrightnessForClearVoice(level, cv.dimOwnVoice)
    if (!chk.ok) return
    setDisplayOff(false)
    updateHubPrefs({ displayBrightness: level })
  }

  return (
    <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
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
          const blockedByDim = b.level === 1 && cv.dimOwnVoice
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
          : cv.dimOwnVoice
            ? 'Level 1 (20%) is reserved for dimming your own voice in Clear Voice. Turn off "Dim Own Voice" to use Level 1.'
            : 'All 5 brightness levels unlocked.'}
      </div>
    </div>
  )
}

function UserNotesCard() {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-normal-subtitle">User Notes &amp; Quick Guide</div>
          <div className="text-[11px] text-text-dim">
            Status icons, offline capabilities, Tailscale setup, Clear Voice &amp; brightness rules.
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide' : 'Read'}
        </Button>
      </div>
      {open && (
        <div className="border-t border-white/10 pt-2 space-y-2 text-[11px] text-text-dim leading-relaxed">
          <div>
            <span className="font-medium text-white">Status Circle vs. Cell Signal:</span>{' '}
            ● = PC connected/listening, ◐ = actively transcribing/uploading, ○ = PC offline (running local phone fallback where supported).
          </div>
          <div>
            <span className="font-medium text-white">Offline vs. Online Apps:</span>{' '}
            <span className="text-white/90">100% Offline:</span> Clear Voice, Language Co-Pilot, Voice Wake, Local Notes.{' '}
            <span className="text-white/90">Cached Offline Read:</span> Calendar, Messages, Call Alerts, Email, Crypto/Portfolio.{' '}
            <span className="text-white/90">Needs Cell/PC:</span> O3, Grok, Terminals, PC Media, live SMS/email send, new nav routes.
          </div>
          <div>
            <span className="font-medium text-white">Remote Tailscale Tip:</span>{' '}
            Your iPhone needs its own active Tailscale tunnel pointing to your PC&apos;s Tailscale IP/MagicDNS. If Tailscale flaps between Wi-Fi and cellular, disable <em>VPN On Demand</em> in the Tailscale iOS app and toggle the tunnel off/on.
          </div>
          <div>
            <span className="font-medium text-white">Clear Voice &amp; Brightness:</span>{' '}
            Voice commands: &quot;Hey Omega, start Clear Voice&quot;, &quot;Hey Omega, pause/resume/stop&quot;, &quot;Hey Omega, dim/brighten the display&quot; (1 level at a time), &quot;Hey Omega, brighten to level 5&quot; (direct level 1–5), &quot;Hey Omega, turn display off&quot;. Dim Own Voice (ON by default) dims your own captions and reserves Level 1 (20%) for dimming—turn Dim Own Voice OFF to unlock Level 1.
          </div>
          <div>
            <span className="font-medium text-white">Display Off Wake &amp; iOS Notes:</span>{' '}
            Display Off keeps &quot;Hey Omega&quot; listening; wake anytime by voice, temple tap, or R1 ring double-tap. During long sessions keep the phone screen unlocked if iOS throttles background WebView audio, and check <em>Room floor / Last peak</em> under Clear Voice for mic diagnostics.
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
  { value: 'o3', label: '1-Tap -> Ask O3 Agent' },
  { value: 'grok-new', label: '1-Tap -> + New Grok Chat' },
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
.om3ga-large-ui button {
  min-height: 44px;
  font-size: 15px !important;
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
      <Badge>{cv.active ? '● LIVE' : '○ Ready'}</Badge>
      <Badge>
        {cv.voiceprintSamples > 0 ? `Voice ${cv.voiceprintSamples}/5` : 'Voice Not Set'}
      </Badge>
    </div>
  )
}

function ClearVoiceFullScreen() {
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
      {/* Primary Start / Stop */}
      <div className="rounded-xl border border-black/15 bg-black/5 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[18px] font-bold">
            {cv.active ? '● Captions Live' : 'Captions Stopped'}
          </div>
          <Badge>{cv.engine === 'local' ? 'Offline Phone' : 'Online'}</Badge>
        </div>
        <Button
          variant={cv.active ? 'secondary' : 'highlight'}
          size="default"
          className="w-full min-h-[52px] text-[17px] font-bold"
          onClick={() => void (cv.active ? stopClearVoice() : startClearVoice())}
        >
          {cv.active ? 'Stop Clear Voice' : 'Start Clear Voice'}
        </Button>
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

        <div className="text-[15px] text-text-dim leading-snug">
          {cv.voiceprintSamples > 0
            ? `Saved to your profile (${cv.voiceprintSamples} of 5 samples). Record 3–5 samples at different volumes for steady dimming.`
            : 'Record a 6-second sample through your glasses so your own voice dims automatically.'}
        </div>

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

        <div className="text-[18px] font-bold">Display Options</div>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant={cv.clearView ? 'secondary' : 'ghost'}
            size="default"
            className="min-h-[48px]"
            onClick={() => toggleClearVoiceClearView()}
          >
            Clear View: {cv.clearView ? 'ON' : 'OFF'}
          </Button>
          <Button
            variant={cv.saveOnExit ? 'secondary' : 'ghost'}
            size="default"
            className="min-h-[48px]"
            onClick={() => toggleClearVoiceSaveOnExit()}
          >
            Save on Exit: {cv.saveOnExit ? 'ON' : 'OFF'}
          </Button>
        </div>
        <div className="text-[15px] text-text-dim leading-snug">
          Clear View keeps captions on the lower half so you can see the speaker&apos;s eyes clearly.
        </div>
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

  const activeLang = getCopilotLang()
  const activeMeta = getCopilotLangMeta(activeLang)
  const latestManual = getLatestSpanishResult()
  const history = getCopilotHistory().filter((r) => r.mode === 'say' && r.spanishPhrase)
  const busy = isSpanishBusy() || conv.busy

  const convOutgoing = conv.latestOutgoing
  const useConvCard = conv.active || (convOutgoing && (!latestManual || convOutgoing.ts >= latestManual.ts))

  const displayLang = useConvCard
    ? (convOutgoing?.lang ?? conv.lang)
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
    if (prefs.copilotSpeakAloud) unlockCopilotAudio()
    setDraft('')
    await translateSpanish('say', clean)
  }

  function handleReplay(text?: string, lang?: CopilotLang) {
    const t = text ?? primaryText
    const l = lang ?? displayLang
    if (!t) return
    unlockCopilotAudio()
    void speakCopilotText(t, l)
  }

  const instructionsPanel = showInstructions ? (
    <div className="rounded-xl border border-white/20 bg-black/45 p-3.5 space-y-2 text-[13px] text-white/85 leading-relaxed">
      <div className="flex items-center justify-between">
        <span className="font-bold text-white">How Conversation Mode Works</span>
        <Button variant="ghost" size="sm" onClick={() => setShowInstructions(false)}>
          Close
        </Button>
      </div>
      <ul className="list-disc pl-4 space-y-1 text-[12px] text-white/80">
        <li>Pick the other person&apos;s language (<strong>ES / RU / ZH</strong>) and tap <strong>Start</strong> — your glasses switch straight into live full-screen mode.</li>
        <li><strong>When you speak English:</strong> Their translation appears in large print on your phone. Your glasses show <strong>YOU:</strong> (what was heard) and <strong>-&gt;</strong> (what was sent) so you can audit every line.</li>
        <li><strong>When they speak:</strong> Their English translation appears below on your glasses under <strong>THEM:</strong>.</li>
        <li><strong>Text Only is default</strong> for loud spaces. Toggle <strong>Speaker ON</strong> anytime to speak aloud (includes a 450 ms mic echo-gate so the glasses never loop the phone back).</li>
        <li>Use <strong>Flip 180°</strong> when setting the phone on a table. Swipe on the ring/temple to scroll, or double-tap / tap <strong>Stop</strong> / say <strong>&quot;Hey Omega, stop&quot;</strong> to exit.</li>
      </ul>
    </div>
  ) : null

  const handOffCard = (
    <div className="rounded-xl border border-white/20 bg-black/50 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-nowrap">
        <div className="min-w-0 flex flex-col justify-center">
          <span className="text-[14px] font-bold tracking-wide leading-tight truncate">
            {displayMeta.upper}
          </span>
          <span className="text-[11px] font-medium text-text-dim h-[16px] leading-[16px] whitespace-nowrap overflow-hidden text-ellipsis">
            {busy
              ? 'Translating…'
              : tts.speaking
                ? tts.engine === 'phone'
                  ? '🔊 Speaking (Phone)'
                  : '🔊 Speaking'
                : conv.active
                  ? conv.listening
                    ? '● Live'
                    : 'Connecting…'
                  : 'Standby'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant={flipped ? 'highlight' : 'secondary'}
            size="sm"
            className="whitespace-nowrap"
            onClick={() => setFlipped((v) => !v)}
          >
            {flipped ? '⇅ Flipped' : '⇅ Flip 180°'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="whitespace-nowrap"
            disabled={!primaryText && conv.entries.length === 0}
            onClick={() => {
              stopCopilotSpeech()
              clearLatestSpanish()
              clearCopilotConversationHistory()
            }}
          >
            Clear
          </Button>
        </div>
      </div>

      <div
        className={`min-h-[170px] rounded-lg border border-white/15 bg-black/60 p-5 flex flex-col justify-center items-center text-center transition-transform duration-200 ${
          flipped ? 'rotate-180' : ''
        }`}
      >
        {primaryText ? (
          <>
            <div className="text-[30px] sm:text-[36px] font-bold leading-snug text-white break-words w-full">
              {primaryText}
            </div>
            {prefs.copilotShowEnglishSub && subEnglish && (
              <div className="mt-3 text-[14px] text-white/65 leading-snug">
                {subEnglish}
              </div>
            )}
          </>
        ) : (
          <div className="text-[15px] text-text-dim">
            {conv.active ? '● Listening…' : 'Ready'}
          </div>
        )}
      </div>

      {(tts.autoplayBlocked || tts.lastError || conv.lastError) && (
        <div className="text-[12px] text-amber-300 leading-snug">
          {conv.lastError || tts.lastError || 'Tap Replay once to allow speaker audio.'}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button
          variant={tts.speaking ? 'danger' : 'secondary'}
          size="default"
          disabled={!canSpeak && !tts.speaking}
          onClick={() => {
            if (tts.speaking) stopCopilotSpeech()
            else handleReplay()
          }}
        >
          {tts.speaking ? '■ Stop Audio' : '🔊 Replay'}
        </Button>
        <Button
          variant={prefs.copilotSpeakAloud ? 'highlight' : 'ghost'}
          size="default"
          onClick={handleToggleSpeaker}
        >
          {prefs.copilotSpeakAloud ? '🔊 Speaker: ON' : 'Speaker: OFF'}
        </Button>
      </div>
    </div>
  )

  return (
    <div className="space-y-3">
      {/* LIVE MODE: Hand-Off Card right at the top for immediate use */}
      {conv.active ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="danger"
              size="default"
              className="flex-1 min-h-[44px] font-bold"
              onClick={() => void handleToggleConversation()}
            >
              ■ Stop Conversation ({activeMeta.short})
            </Button>
            <Button
              variant={showInstructions ? 'highlight' : 'ghost'}
              size="sm"
              onClick={() => setShowInstructions((v) => !v)}
            >
              Instructions
            </Button>
          </div>
          {instructionsPanel}
          {handOffCard}
        </>
      ) : (
        <>
          {/* STANDBY: Compact Start Controls */}
          <div className="rounded-xl border border-white/20 bg-black/35 p-3.5 space-y-3">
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

            <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-black/30 p-2.5">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-text-dim">Me</div>
                <div className="text-[15px] font-semibold text-white mt-0.5">English</div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-text-dim">Them</div>
                <div className="flex gap-1 mt-0.5">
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
              ▶ Start ({activeMeta.name})
            </Button>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <div className="text-[13px] font-medium">
                Output: {prefs.copilotSpeakAloud ? 'Text + Speaker' : 'Text Only'}
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant={prefs.copilotSpeakAloud ? 'highlight' : 'secondary'}
                  size="sm"
                  onClick={handleToggleSpeaker}
                >
                  {prefs.copilotSpeakAloud ? '🔊 Speaker ON' : 'Speaker OFF'}
                </Button>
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
          {handOffCard}
        </>
      )}

      {/* Live Audit Log */}
      {conv.entries.length > 0 && (
        <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2">
          <div className="text-[13px] font-semibold text-text-dim">Conversation Log</div>
          <div className="space-y-1.5 max-h-[220px] overflow-y-auto">
            {[...conv.entries].reverse().slice(0, 10).map((e) => (
              <div
                key={e.id}
                className="rounded border border-white/10 bg-black/30 px-3 py-2 text-[13px] space-y-0.5"
              >
                {e.speaker === 'them' ? (
                  <>
                    <div className="font-semibold text-emerald-300">THEM: {e.english}</div>
                    {e.target && <div className="text-[11px] text-text-dim">{e.target}</div>}
                  </>
                ) : (
                  <>
                    <div className="font-semibold text-white">YOU: {e.english}</div>
                    <div className="text-[12px] text-sky-300">→ {e.target}</div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Type */}
      <form onSubmit={(e) => void handleQuickSend(e)} className="rounded border border-white/15 bg-black/20 p-3 space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Type English -> ${activeMeta.name}…`}
            className="flex-1 rounded border border-white/15 bg-black/40 px-3 py-2 text-[14px] text-white"
          />
          <Button type="submit" variant="secondary" size="default" disabled={busy || !draft.trim()}>
            {busy ? '…' : 'Send'}
          </Button>
        </div>
      </form>

      {history.length > 0 && !conv.active && (
        <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2">
          <div className="text-[13px] font-semibold text-text-dim">Recent Phrases</div>
          <div className="space-y-1.5">
            {history.slice(0, 5).map((item) => (
              <button
                key={item.ts}
                type="button"
                onClick={() => handleReplay(item.spanishPhrase, item.lang ?? activeLang)}
                className="w-full text-left rounded border border-white/10 bg-black/30 hover:bg-black/50 px-3 py-2 space-y-0.5"
              >
                <div className="text-[14px] font-semibold text-white">{item.spanishPhrase}</div>
                <div className="text-[11px] text-text-dim">{item.english || item.heard}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function UnconfiguredHomeBanner({ onOpenSettings }: { onOpenSettings: () => void }) {
  const app = useAppState()
  if (app.backendUrl && app.token) return null
  return (
    <div className="rounded-lg border border-white/25 bg-white/10 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-semibold text-white">Connect Your OM3GA Backend</div>
        <Button variant="highlight" size="sm" onClick={onOpenSettings}>
          Server Setup
        </Button>
      </div>
      <p className="text-xs text-text-dim leading-relaxed">
        Paste your <span className="font-mono text-text">om3ga_...</span> token to connect to{' '}
        <span className="font-mono text-text">api.om3ga.ai</span> (or enter your own self-hosted server).
        Crypto prices and local Calendar work offline right now.
      </p>
    </div>
  )
}

export function HubCustomizerCard() {
  const [tab, setTab] = useState<PhoneTab>('home')
  function openTab(next: PhoneTab) {
    setTab(next)
    try { window.scrollTo(0, 0) } catch {}
  }

  const wasConvActiveRef = useRef<boolean>(getCopilotConversationState().active)
  useEffect(() => {
    return subscribeCopilotConversation(() => {
      const active = getCopilotConversationState().active
      if (active && !wasConvActiveRef.current) {
        openTab('clearvoice')
      }
      wasConvActiveRef.current = active
    })
  }, [])
  const [prefs, setPrefs] = useState(getHubPrefs)
  const [, setTick] = useState(0)
  const [newCoin, setNewCoin] = useState('')
  const [copiedAi, setCopiedAi] = useState(false)
  const [copiedGuideLink, setCopiedGuideLink] = useState(false)
  const lastCopilotTsRef = useRef<number>(getLatestSpanishResult()?.ts ?? 0)
  const [showPromptBox, setShowPromptBox] = useState(false)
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

  function moveModule(id: HubModuleId, dir: -1 | 1) {
    const order = [...prefs.moduleOrder]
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

  async function copyAiPrompt() {
    const txt = buildAiInstallerPrompt()
    try {
      await navigator.clipboard.writeText(txt)
      setCopiedAi(true)
      setTimeout(() => setCopiedAi(false), 3000)
    } catch {
      setShowPromptBox(true)
    }
  }

  const AI_GUIDE_URL = 'https://raw.githubusercontent.com/mind-of-om3ga/om3ga-hub-g2/main/OM3GA_HUB_AI_GUIDE.txt'
  const GITHUB_REPO_URL = 'https://github.com/mind-of-om3ga/om3ga-hub-g2'

  async function copyGuideLink() {
    try {
      await navigator.clipboard.writeText(AI_GUIDE_URL)
      setCopiedGuideLink(true)
      setTimeout(() => setCopiedGuideLink(false), 3000)
    } catch {
      setShowPromptBox(true)
    }
  }

  async function downloadAiGuide() {
    let text = buildAiInstallerPrompt()
    try {
      const res = await fetch('./OM3GA_HUB_AI_GUIDE.txt')
      if (res.ok) text = await res.text()
    } catch { /* fallback to built-in prompt */ }
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'OM3GA_HUB_AI_GUIDE.txt'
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
      className="space-y-4 pb-56"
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

      <style>{OM3GA_READABLE_CSS}</style>

      {/* Live Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/15 bg-black/5 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Badge>{online ? '● Online' : '○ Offline'}</Badge>
          {batPill && <Badge>{batPill}</Badge>}
        </div>
        <span className="text-[14px] font-mono font-semibold text-text-dim">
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
              : tab === 'copilot'
                ? 'Language Co-Pilot'
                : tab === 'glasses'
                ? 'Display'
                : tab === 'widgets'
                  ? 'Widgets & Menu'
                  : tab === 'planner'
                    ? 'Planner & Notes'
                    : tab === 'nav'
                      ? 'Drive Nav'
                      : tab === 'crypto'
                        ? 'Crypto'
                        : 'Settings'}
          </div>
        </div>
      )}

      {/* HOME: Large-Print Stacked App Tabs */}
      {tab === 'home' && (
        <div className="space-y-3">
          <UnconfiguredHomeBanner onOpenSettings={() => openTab('settings')} />
          <HomeBrightnessBar />
          {(
            [
              {
                id: 'clearvoice' as PhoneTab,
                title: 'Clear Voice',
                desc: 'Live captions, voice dimming & voice profile',
                extra: <HomeClearVoiceStatus />,
              },
              {
                id: 'copilot' as PhoneTab,
                title: 'Language Co-Pilot',
                desc: 'Phone hand-off screen, speak aloud & languages',
              },
              {
                id: 'glasses' as PhoneTab,
                title: 'Display',
                desc: 'Brightness, display power, Home favorites & header',
              },
              {
                id: 'widgets' as PhoneTab,
                title: 'Widgets & Menu',
                desc: 'Top pull-down widgets, menu order & languages',
              },
              {
                id: 'planner' as PhoneTab,
                title: 'Planner & Notes',
                desc: 'Calendar events, agenda & markdown sync',
              },
              {
                id: 'nav' as PhoneTab,
                title: 'Drive Nav',
                desc: 'Turn-by-turn directions on your glasses',
              },
              {
                id: 'crypto' as PhoneTab,
                title: 'Crypto & Portfolio',
                desc: 'Holdings & live ticker coins',
              },
              {
                id: 'settings' as PhoneTab,
                title: 'Settings',
                desc: 'Glasses controls, wake word, server & system',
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
        </div>
      )}

      {/* TAB: CLEAR VOICE (100% FULL SCREEN) */}
      {tab === 'clearvoice' && <ClearVoiceFullScreen />}

      {/* TAB: LANGUAGE CO-PILOT HAND-OFF */}
      {tab === 'copilot' && <CopilotPhoneScreen />}

      {/* TAB: DISPLAY */}
      {tab === 'glasses' && (
        <div className="space-y-3">
          <DisplayBrightnessCard />

          <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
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
                  <span className="font-mono text-white/90">
                    {prefs.homeFavorites
                      .filter((f) => f !== 'none')
                      .map((f) => getHomeFavoriteShortLabel(f))
                      .join(' / ') || '(hidden — no favorites selected)'}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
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
        </div>
      )}

      {/* TAB: WIDGETS & GLASSES MENU */}
      {tab === 'widgets' && (
        <div className="space-y-4">
          <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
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
                      className="rounded border border-white/10 bg-black/20 px-2.5 py-2 space-y-2"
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

          <Divider />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-normal-detail text-text-dim">
                Glasses Hub Menu Order & Visibility (updates glasses live)
              </label>
              <Button variant="ghost" size="sm" onClick={() => resetHubPrefs()}>
                Reset
              </Button>
            </div>

            <div className="space-y-1.5">
              {prefs.moduleOrder
                .filter((id) => prefs.hubLayout === 'flat' || id !== 'status')
                .map((id, idx) => {
                const meta = ALL_HUB_MODULES.find((m) => m.id === id)!
                const isOn = !prefs.hiddenModules.includes(id)
                const parentCat = HUB_CATEGORIES.find((c) => c.members.includes(id))
                const catTag = parentCat ? parentCat.title : 'TOP LEVEL'
                return (
                  <div
                    key={id}
                    className="rounded border border-white/10 px-2.5 py-2 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium">
                            {isOn ? '● ' : '○ '}
                            {meta.title}
                          </span>
                          <Badge>{catTag}</Badge>
                          <Badge>{meta.requirementBadge}</Badge>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={idx === 0}
                          onClick={() => moveModule(id, -1)}
                        >
                          ▲
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={idx === prefs.moduleOrder.length - 1}
                          onClick={() => moveModule(id, 1)}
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
                    <div className="text-[11px] text-text-dim leading-snug">
                      {meta.requirementDetail}
                    </div>
                    {isOn && (
                      <HostedModuleNotice
                        moduleId={id}
                        onOpenSettings={() => setTab('settings')}
                      />
                    )}
                    {id === 'spanish' && isOn && (
                      <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2">
                        <div className="text-[11px] font-medium text-text-dim">
                          Active Languages on Glasses (Spanish enabled by default):
                        </div>
                        {COPILOT_LANGS.map((lang) => {
                          const langOn = getEnabledCopilotLangs().includes(lang.id)
                          return (
                            <div
                              key={lang.id}
                              className="flex items-center justify-between rounded border border-white/10 bg-black/20 px-2 py-1.5"
                            >
                              <span className="text-xs">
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
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <UserNotesCard />
        </div>
      )}

      {/* TAB: CALENDAR & AGENDA */}
      {tab === 'planner' && (
        <div className="space-y-3">
          <CalendarManagerCard />
          <MarkdownSyncCard />
        </div>
      )}

      {/* TAB: DRIVE NAV */}
      {tab === 'nav' && <NavManagerCard />}

      {/* TAB 2: CRYPTO SETTINGS (Standard 5 + Add Custom Coins + Lookup Link) */}
      {tab === 'crypto' && (
        <div className="space-y-3">
          <PortfolioManagerCard />
          <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-normal-subtitle">Crypto Settings</div>
                <div className="text-[11px] text-text-dim">
                  Toggle coins shown on your glasses (mirrors Advanced &gt; Crypto Settings on G2)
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

          <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2">
            <div className="text-normal-subtitle">Add Additional Crypto</div>
            <p className="text-xs text-text-dim">
              Enter any ticker symbol (e.g. <span className="font-mono">HBAR</span>, <span className="font-mono">ADA</span>, <span className="font-mono">DOGE</span>, <span className="font-mono">LINK</span>, <span className="font-mono">AVAX</span>) to add it directly to your glasses watchlist.
            </p>
            <div className="flex gap-1.5">
              <input
                placeholder="Ticker symbol (e.g. HBAR)"
                className="flex-1 rounded border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs font-mono"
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
              Need to look up a coin's ticker symbol?{' '}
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

      <div className={tab === 'settings' ? 'space-y-4' : 'hidden'}>
        <Connect />
      </div>

      {/* TAB 3: ADVANCED (Connection Overrides + Server & Terminal Config) */}
      {tab === 'settings' && (
        <div className="space-y-4">
          <div className="rounded border border-white/15 bg-black/20 p-3 space-y-3">
            <div className="text-normal-subtitle">Glasses &amp; Input Controls</div>

            <div className="space-y-1">
              <label className="text-normal-detail text-text-dim">
                Glasses Root Menu Layout (AI · Comms · Planner · Nav · Crypto)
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

            <div className="space-y-1">
              <label className="text-normal-detail text-text-dim">
                Calls &amp; Text Alerts Filter
              </label>
              <Select
                value={prefs.contactsOnlyAlerts ? 'contacts' : 'all'}
                options={ALERTS_FILTER_OPTS}
                onValueChange={(v) => updateHubPrefs({ contactsOnlyAlerts: v === 'contacts' })}
              />
              <p className="text-[11px] text-text-dim leading-snug pt-0.5">
                Live call alerts, Call Alerts, and Messages show saved contacts only by default to filter out unknown numbers and spam. Switch to All Callers &amp; Texts if you want every call and text to come through.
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
              <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-normal-subtitle">"Hey Omega" Hands-Free Voice</span>
                      <Badge>{badgeTxt}</Badge>
                    </div>
                    <div className="text-[11px] text-text-dim leading-snug">
                      Hands-free G2 glasses mic listener (auto-enables after mic consent). Say "Hey Omega, start Clear Voice", "Hey Omega, open Grok", "Hey Omega, text wife...", or "Hey Omega, navigate to...".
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

                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                  <div>
                    <div className="text-[12px] font-medium">Quick &quot;Omega&quot; Commands</div>
                    <div className="text-[11px] text-text-dim leading-snug">
                      OFF (default): always say &quot;Hey Omega, ...&quot;. ON: say &quot;Hey Omega&quot; to wake, then say &quot;Omega, ...&quot; without &quot;Hey&quot; while active (e.g. &quot;Omega pause&quot;, &quot;Omega open Grok&quot;).
                    </div>
                  </div>
                  <Button
                    variant={prefs.quickOmegaCommands ? 'secondary' : 'ghost'}
                    size="sm"
                    onClick={() => updateHubPrefs({ quickOmegaCommands: !prefs.quickOmegaCommands })}
                  >
                    {prefs.quickOmegaCommands ? 'ON' : 'OFF'}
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
                  <div className="border-t border-white/10 pt-2 space-y-2">
                    {vw.lastHeard && (
                      <div className="text-[11px] font-mono text-text-dim">
                        Last heard: "{vw.lastHeard}"
                      </div>
                    )}
                    {vw.lastCommand && (
                      <div className="text-[11px] font-mono text-emerald-400">
                        Last routed: "{vw.lastCommand}"
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })()}

          <div className="rounded border border-white/15 bg-black/20 p-3 space-y-3">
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
                <strong>What this does &amp; when to use it:</strong> By default, OM3GA Hub stays locked in <strong>Auto</strong>—using your live Online companion server when connected and automatically falling back to on-device Phone AI when offline.
              </p>
              <p>
                Enabling manual overrides unlocks both forced routing modes together:
              </p>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  <strong>Phone Only (Force Local AI):</strong> Runs speech recognition and Spanish translation 100% locally on your phone. Best for airplanes or weak 1-bar cell signal where server requests lag or time out (pauses server apps like Email, Grok &amp; Terminals).
                </li>
                <li>
                  <strong>Server Only (Disable Local AI):</strong> Never loads local neural weights into phone memory to save iPhone battery &amp; RAM when staying on reliable Wi-Fi / Tailscale.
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

        </div>
      )}

      {tab === 'settings' && (
        <div className="space-y-4">
          <Divider />
          <TerminalSessionsPanel />
          <SettingsCard />
        </div>
      )}

      {/* TAB 4: AI SETUP GUIDE & SUPPORT */}
      {tab === 'settings' && (
        <div className="rounded border border-white/15 bg-black/20 p-3 space-y-3">
          <div className="space-y-0.5">
            <div className="text-normal-subtitle">AI Setup Assistant &amp; Support</div>
            <div className="text-xs text-text-dim">Non-coder friendly — guided 1-on-1 setup</div>
          </div>
          <p className="text-xs text-text-dim leading-relaxed">
            Setting up API keys, Google App Passwords, Tailscale, or the Mac SMS relay? Tap below to copy our structured installer prompt, then paste it into Claude, ChatGPT, Grok, or Gemini for a step-by-step 1-on-1 setup walkthrough.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void copyAiPrompt()}>
              {copiedAi ? '✓ Copied AI Setup Prompt!' : 'Copy AI Setup Assistant Prompt'}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void copyGuideLink()}>
              {copiedGuideLink ? '✓ Copied Guide URL!' : 'Copy Guide URL'}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void downloadAiGuide()}>
              Download .txt
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setShowPromptBox((v) => !v)}>
              {showPromptBox ? 'Hide Prompt' : 'View Prompt'}
            </Button>
          </div>
          {showPromptBox && (
            <textarea
              readOnly
              rows={8}
              className="w-full rounded border border-white/15 bg-black/30 p-2 text-[11px] font-mono"
              value={buildAiInstallerPrompt()}
            />
          )}
          <div className="text-xs text-text-dim pt-1 space-y-1">
            <div>
              GitHub &amp; AI Guide:{' '}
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
      )}
    </div>
  )
}

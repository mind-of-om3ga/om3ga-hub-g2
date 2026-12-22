import { useEffect, useRef, useState } from 'react'
import {
  getClearVoiceState,
  subscribeClearVoice,
  stopClearVoice,
  clearClearVoiceTranscript,
  setClearVoicePaused,
  setMovieMicSource,
  setMovieSensitivity,
  nudgeMoviePosPct,
  type MovieMicSource,
  type MovieSensitivity,
} from '../clearVoiceClient'
import { getHubPrefs, subscribeHubConfig, updateHubPrefs } from '../hubConfig'
import type { DisplayBrightnessLevel } from '../displayState'

const openListeners = new Set<() => void>()

export function openMovieModeController(): void {
  for (const fn of openListeners) {
    try { fn() } catch {}
  }
}

const BRIGHTNESS_LEVELS: DisplayBrightnessLevel[] = [1, 2, 3, 4, 5]
const SENS_OPTS: Array<{ id: MovieSensitivity; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'High' },
  { id: 'max', label: 'Max' },
]

export function MovieModeFullScreenHost() {
  const [cv, setCv] = useState(getClearVoiceState)
  const [prefs, setPrefs] = useState(getHubPrefs)
  const [minimized, setMinimized] = useState(false)
  const wasLiveRef = useRef(false)

  useEffect(() => {
    const unsubCv = subscribeClearVoice(() => setCv(getClearVoiceState()))
    const unsubPrefs = subscribeHubConfig(() => setPrefs(getHubPrefs()))
    const onOpen = () => setMinimized(false)
    openListeners.add(onOpen)
    return () => {
      unsubCv()
      unsubPrefs()
      openListeners.delete(onOpen)
    }
  }, [])

  const isLive = cv.active && cv.movieMode
  useEffect(() => {
    if (isLive && !wasLiveRef.current) {
      setMinimized(false)
    }
    wasLiveRef.current = isLive
  }, [isLive])

  if (!isLive || minimized) return null

  const recentLines = cv.entries.slice(-3).map((e) => e.text)
  const posLabel =
    cv.moviePosPct === 0
      ? 'Top (0%)'
      : cv.moviePosPct === 100
        ? 'Bottom (100%)'
        : `${cv.moviePosPct}% down`
  const micLabel =
    cv.movieMicSource === 'phone'
      ? cv.movieMicEngine === 'web-phone'
        ? 'Phone Mic (Far-Field)'
        : cv.movieMicEngine === 'sdk-phone'
          ? 'Phone Mic (Bridge)'
          : 'G2 Fallback'
      : 'G2 Glasses Mic'

  // Scaled preview position inside 2:1 lens box (576x288)
  const previewTopPct = Math.round((cv.moviePosPct / 100) * 51)

  return (
    <div className="fixed inset-0 z-50 bg-black text-neutral-200 flex flex-col overflow-y-auto select-none">
      {/* Top Theater-Safe Header */}
      <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3 border-b border-white/10">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[15px] font-bold tracking-wide text-emerald-400">
              MOVIE MODE CC
            </span>
            <span className="text-[11px] font-mono text-neutral-500">
              L{prefs.displayBrightness} · {cv.movieMicSource === 'phone' ? 'PHONE' : 'G2'}
            </span>
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5 truncate">
            {cv.micError || `${micLabel} · ${cv.frozen ? 'Paused' : 'Listening'}`}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="px-3 py-1.5 rounded-lg border border-white/15 bg-neutral-950 text-xs font-semibold text-neutral-400 active:bg-white/10"
          >
            Hide
          </button>
        </div>
      </div>

      {/* Main Controls Body */}
      <div className="flex-1 px-4 py-3 space-y-4 max-w-lg w-full mx-auto">
        {/* Live G2 Lens Placement Preview (576x288 aspect) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-neutral-500">
            <span>G2 Lens Caption Placement</span>
            <span className="font-mono text-emerald-500/80">{posLabel}</span>
          </div>
          <div className="relative w-full aspect-[2/1] rounded-xl border border-emerald-950 bg-neutral-950 overflow-hidden">
            <div
              className="absolute left-2 right-2 rounded-lg border border-emerald-500/35 bg-emerald-950/25 px-2.5 py-1.5 transition-all duration-150"
              style={{ top: `${previewTopPct}%`, height: '48%' }}
            >
              <div className="text-[10px] font-mono text-emerald-500/70 truncate">
                MOVIE MODE CC · L{prefs.displayBrightness} · {cv.movieMicSource === 'phone' ? 'PHONE' : 'G2'}
              </div>
              <div className="mt-1 space-y-0.5 text-[11px] leading-tight text-emerald-300/90 font-mono">
                {recentLines.length === 0 ? (
                  <div className="text-emerald-500/50 text-center pt-2">[Movie CC Ready]</div>
                ) : (
                  recentLines.map((txt, idx) => (
                    <div key={idx} className="truncate">
                      {txt}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Live Audio Level Bar */}
          <div className="h-1.5 w-full rounded-full bg-neutral-900 overflow-hidden">
            <div
              className="h-full bg-emerald-600/80 transition-all duration-150"
              style={{ width: `${Math.max(2, cv.movieInputLevel)}%` }}
            />
          </div>
        </div>

        {/* Caption Vertical Position Controls */}
        <div className="rounded-xl border border-white/10 bg-neutral-950 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">
              Caption Vertical Position
            </span>
            <span className="text-xs font-mono text-emerald-400">{posLabel}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => nudgeMoviePosPct(-10)}
              disabled={cv.moviePosPct <= 0}
              className="min-h-[78px] rounded-xl border border-emerald-500/35 bg-black flex flex-col items-center justify-center gap-1 text-neutral-100 disabled:opacity-30 active:bg-emerald-950/60"
            >
              <span className="text-2xl leading-none text-emerald-400">▲</span>
              <span className="text-[17px] font-bold tracking-wide">Move Up</span>
            </button>
            <button
              type="button"
              onClick={() => nudgeMoviePosPct(10)}
              disabled={cv.moviePosPct >= 100}
              className="min-h-[78px] rounded-xl border border-emerald-500/35 bg-black flex flex-col items-center justify-center gap-1 text-neutral-100 disabled:opacity-30 active:bg-emerald-950/60"
            >
              <span className="text-2xl leading-none text-emerald-400">▼</span>
              <span className="text-[17px] font-bold tracking-wide">Move Down</span>
            </button>
          </div>
          <div className="text-[11px] text-neutral-500 leading-snug">
            Slides captions across the full lens display. Physical projector angle is locked to the native Even app (Settings → Display Height).
          </div>
        </div>

        {/* Display Brightness (L1-L5, Default L3) */}
        <div className="rounded-xl border border-white/10 bg-neutral-950 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">
              Lens Brightness
            </span>
            <span className="text-xs font-mono text-emerald-400">
              Level {prefs.displayBrightness} ({prefs.displayBrightness * 20}%)
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {BRIGHTNESS_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => updateHubPrefs({ displayBrightness: lvl })}
                className={`min-h-[44px] rounded-lg border text-sm font-bold ${
                  prefs.displayBrightness === lvl
                    ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-300'
                    : 'border-white/10 bg-black text-neutral-400 active:bg-white/10'
                }`}
              >
                L{lvl}
              </button>
            ))}
          </div>
        </div>

        {/* Microphone Source Toggle */}
        <div className="rounded-xl border border-white/10 bg-neutral-950 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">
              Caption Microphone
            </span>
            <span className="text-[11px] text-neutral-500">{micLabel}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'phone', label: 'Phone Mic', sub: 'Best for theater' },
                { id: 'glasses', label: 'G2 Glasses Mic', sub: 'Hands-free BLE' },
              ] as Array<{ id: MovieMicSource; label: string; sub: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => void setMovieMicSource(opt.id)}
                className={`py-2.5 px-2 rounded-lg border text-center ${
                  cv.movieMicSource === opt.id
                    ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-300'
                    : 'border-white/10 bg-black text-neutral-400 active:bg-white/10'
                }`}
              >
                <div className="text-sm font-bold">{opt.label}</div>
                <div className="text-[10px] opacity-70">{opt.sub}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Mic Sensitivity / Theater Gain */}
        <div className="rounded-xl border border-white/10 bg-neutral-950 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">
              Dialogue Sensitivity &amp; Gain
            </span>
            <span className="text-xs font-mono text-emerald-400 uppercase">{cv.movieSensitivity}</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {SENS_OPTS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMovieSensitivity(opt.id)}
                className={`min-h-[42px] rounded-lg border text-xs font-bold ${
                  cv.movieSensitivity === opt.id
                    ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-300'
                    : 'border-white/10 bg-black text-neutral-400 active:bg-white/10'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="px-4 py-3 border-t border-white/10 bg-black grid grid-cols-3 gap-2 max-w-lg w-full mx-auto">
        <button
          type="button"
          onClick={() => setClearVoicePaused(!cv.frozen)}
          className="min-h-[52px] rounded-lg border border-white/15 bg-neutral-950 text-sm font-bold text-neutral-200 active:bg-white/10"
        >
          {cv.frozen ? '▶ Resume' : '⏸ Pause'}
        </button>
        <button
          type="button"
          onClick={() => clearClearVoiceTranscript()}
          className="min-h-[52px] rounded-lg border border-white/15 bg-neutral-950 text-sm font-bold text-neutral-200 active:bg-white/10"
        >
          Clear CC
        </button>
        <button
          type="button"
          onClick={() => void stopClearVoice()}
          className="min-h-[52px] rounded-lg border border-red-900/70 bg-red-950/40 text-sm font-bold text-red-400 active:bg-red-900/50"
        >
          ■ STOP
        </button>
      </div>
    </div>
  )
}

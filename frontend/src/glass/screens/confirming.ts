import type { GlassScreen } from 'even-toolkit/glass-screen-router'
import type { AppSnapshot, AppActions } from '../shared'
import { line } from '../theme'
import { markVoiceCanceled } from '../../om3gaConfig'
import { getHubPrefs } from '../../hubConfig'
import { getVoiceWakeHudBanner, getVoiceWakeOverlayState } from '../../voiceWakeClient'
import { getActiveSmsDisplayName } from '../../smsClient'
import {
  getCustomVoiceIntent,
  cleanNoteSubject,
} from '../../hubExtrasClient'
import {
  parseSpokenCalendarEvent,
  formatEventDayPrefix,
  formatEventTimeShort,
} from '../../calendarClient'

const OPTS = ['✓ ACCEPT', '↻ RECORD AGAIN', '✕ CANCEL']
const BODY_ROWS = 4
const SCROLL_STEP = 2

function wrapConfirmText(shown: string, quote: boolean): string[] {
  const wrapped: string[] = []
  for (const w of shown.split(/\s+/)) {
    if (!w) continue
    const cur = wrapped[wrapped.length - 1]
    if (cur !== undefined && cur.length + 1 + w.length <= 42) {
      wrapped[wrapped.length - 1] = cur + ' ' + w
    } else {
      wrapped.push(w)
    }
  }
  if (wrapped.length > 0 && quote) {
    wrapped[0] = '"' + wrapped[0]
    wrapped[wrapped.length - 1] = wrapped[wrapped.length - 1]! + '"'
  }
  return wrapped
}

function confirmScrollSteps(raw: string, ciKind?: string): number {
  if (ciKind === 'cal-add' || ciKind === 'note-subject') return 0
  const wrapped = wrapConfirmText(raw, true)
  if (wrapped.length <= BODY_ROWS) return 0
  return Math.ceil((wrapped.length - BODY_ROWS) / SCROLL_STEP)
}

export const confirmingScreen: GlassScreen<AppSnapshot, AppActions> = {
  display(snapshot, nav) {
    const raw = (snapshot.pendingTranscript ?? '').trim()
    const ci = getCustomVoiceIntent()
    const smsTarget = getActiveSmsDisplayName()
    const shown = ci?.kind === 'note-subject'
      ? cleanNoteSubject(raw)
      : raw

    const hdr = ci?.kind === 'note-subject'
      ? `◆ Subject: ${shown.slice(0, 30)}`
      : ci?.kind === 'note-body'
        ? `◆ Subject: ${cleanNoteSubject(ci.subject).slice(0, 28)}`
        : ci?.kind === 'note-append'
          ? `◆ Add · Subject: ${cleanNoteSubject(ci.subject).slice(0, 22)}`
          : ci?.kind === 'spanish-them'
            ? '◆ HEARD (TRANSLATE SPANISH):'
            : ci?.kind === 'spanish-say'
              ? '◆ HEARD (TO SPANISH):'
              : ci?.kind === 'o3-ask'
                ? '◆ SEND TO O3:'
              : ci?.kind === 'nav-dest'
                ? '◆ NAVIGATE TO:'
              : ci?.kind === 'cal-add'
                ? '◆ SCHEDULE EVENT:'
              : smsTarget
                ? `◆ SMS -> ${smsTarget.slice(0, 22)}`
                : '◆ HEARD:'

    const wrapped = wrapConfirmText(shown, ci?.kind !== 'note-subject')
    const scrollSteps = confirmScrollSteps(raw, ci?.kind)
    const maxIdx = scrollSteps + 2
    const idx = Math.max(0, Math.min(nav.highlightedIndex, maxIdx))
    const atActions = idx >= scrollSteps
    const sel = atActions ? idx - scrollSteps : -1

    const lines = [line(hdr)]
    if (ci?.kind === 'cal-add' && raw) {
      const p = parseSpokenCalendarEvent(raw)
      const dStr = new Date(p.startTs)
      const md = `${dStr.getMonth() + 1}/${dStr.getDate()}`
      const whenStr = p.allDay
        ? `${formatEventDayPrefix(p.startTs)} (${md}) · ALL DAY`
        : `${formatEventDayPrefix(p.startTs)} (${md}) · ${formatEventTimeShort(p.startTs, false)}`
      lines.push(line(`  Title: ${p.title.slice(0, 33)}`))
      lines.push(line(`  When:  ${whenStr}`))
      if (p.location) {
        lines.push(line(`  Where: ${p.location.slice(0, 33)}`))
      }
      while (lines.length < 6) lines.push(line(''))
    } else if (ci?.kind === 'note-subject') {
      lines.push(line('  Lock in this subject line?'))
      while (lines.length < 6) lines.push(line(''))
    } else {
      const maxOffset = Math.max(0, wrapped.length - BODY_ROWS)
      const offset = Math.min(maxOffset, Math.min(idx, scrollSteps) * SCROLL_STEP)
      const slice = wrapped.slice(offset, offset + BODY_ROWS)
      for (const l of slice) lines.push(line(l))
      while (lines.length < 5) lines.push(line(''))
      if (wrapped.length > BODY_ROWS) {
        const fromLn = offset + 1
        const toLn = Math.min(wrapped.length, offset + BODY_ROWS)
        lines.push(
          line(
            atActions
              ? `── ${fromLn}-${toLn}/${wrapped.length} · end (↑ re-read) ──`
              : `── ${fromLn}-${toLn}/${wrapped.length} · swipe ↓ to read ──`,
            'meta'
          )
        )
      } else {
        lines.push(line(''))
      }
    }

    for (let i = 0; i < OPTS.length; i++) {
      const lbl = OPTS[i]!
      lines.push(line(i === sel ? `[${lbl}]` : ` ${lbl}`))
    }
    const vwOn = getHubPrefs().voiceWakeEnabled
    const wakeOverlay = getVoiceWakeOverlayState()
    const wakeBanner = getVoiceWakeHudBanner()
    const footerTxt =
      wakeBanner
        ? wakeBanner
        : wakeOverlay === 'listening'
          ? '[● Listening: accept / retry / cancel]'
          : wakeOverlay === 'processing'
            ? '[Working...]'
            : atActions
              ? (vwOn ? '"Omega, accept / record again / cancel"' : 'swipe: choose · 2tap: select')
              : 'swipe ↓: read more · 2tap: next'
    lines.push(line(footerTxt, 'meta'))
    return { lines }
  },

  action(action, nav, snapshot, ctx) {
    const raw = (snapshot.pendingTranscript ?? '').trim()
    const ci = getCustomVoiceIntent()
    const scrollSteps = confirmScrollSteps(raw, ci?.kind)
    const maxIdx = scrollSteps + 2
    const cur = Math.max(0, Math.min(nav.highlightedIndex, maxIdx))

    if (action.type === 'HIGHLIGHT_MOVE') {
      const delta = action.direction === 'up' ? -1 : 1
      const next = Math.max(0, Math.min(maxIdx, cur + delta))
      return { ...nav, highlightedIndex: next }
    }
    if (action.type === 'SELECT_HIGHLIGHTED') {
      if (cur < scrollSteps) {
        return { ...nav, highlightedIndex: Math.min(scrollSteps, cur + 1) }
      }
      const sel = cur - scrollSteps
      if (sel === 0) {
        ctx.confirmTranscript()
        return { ...nav, highlightedIndex: 0 }
      }
      if (sel === 1) {
        ctx.retryTranscript()
        return { ...nav, highlightedIndex: 0 }
      }
      markVoiceCanceled()
      ctx.cancelTranscript()
      return { ...nav, highlightedIndex: 0 }
    }
    if (action.type === 'GO_BACK') {
      markVoiceCanceled()
      ctx.cancelTranscript()
      return { ...nav, highlightedIndex: 0 }
    }
    return nav
  },
}

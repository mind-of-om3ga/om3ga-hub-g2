import type { GlassScreen } from 'even-toolkit/glass-screen-router'
import type { AppSnapshot, AppActions } from '../shared'
import { line } from '../theme'
import { markVoiceCanceled } from '../../om3gaConfig'
import { getCustomVoiceLabel } from '../../hubExtrasClient'
import { getConnMode } from '../../offlineEngine'

function elapsedSec(startedAt: number | null): string {
  if (startedAt == null) return '0s'
  return Math.round((Date.now() - startedAt) / 1000) + 's'
}

function spinDots(): string {
  const frames = ['·  ', '·· ', '···', ' ··', '  ·', '   ']
  return frames[Math.floor(Date.now() / 250) % frames.length]!
}

export const recordingScreen: GlassScreen<AppSnapshot, AppActions> = {
  display(snapshot) {
    const isTranscribing = snapshot.mode === 'transcribing'
    const isNew = snapshot.mode === 'recording-new'
    const elapsed = elapsedSec(snapshot.recordStartedAt)
    const customLabel = getCustomVoiceLabel()

    if (isTranscribing) {
      const elapsedNum = snapshot.recordStartedAt
        ? Math.round((Date.now() - snapshot.recordStartedAt) / 1000)
        : 0
      const msg = elapsedNum > 10 ? 'taking longer than usual…' : (customLabel ? `${customLabel.toLowerCase()}…` : 'transcribing…')
      return {
        lines: [
          line(`◐ ${getConnMode() === 'phone' ? 'PHONE AI' : 'WHISPER'} ${spinDots()} ${elapsed}`),
          line(msg),
          line('2tap or swipe: cancel', 'meta'),
        ],
      }
    }

    const context = customLabel ? customLabel : (isNew ? 'new session' : 'voice input')
    const promptLine = customLabel === 'SPANISH (THEM)'
      ? 'listening for Spanish…'
      : customLabel === 'Subject'
        ? 'speak short subject title'
        : customLabel?.startsWith('Subject:')
          ? 'speak full note body'
          : customLabel?.startsWith('Add · Subject:')
            ? 'speak note addition'
            : customLabel === 'O3'
              ? 'speak message for O3'
              : customLabel === 'HOW DO I SAY...'
            ? 'speak English phrase to translate'
            : 'speak now'
    return {
      lines: [
        line(`● REC ${elapsed} · ${context}`),
        line(promptLine),
        line('pause 2s: auto-stop · 2tap: stop', 'meta'),
      ],
    }
  },

  action(action, nav, snapshot, ctx) {
    if (snapshot.mode === 'transcribing') {
      if (action.type === 'GO_BACK' || action.type === 'SELECT_HIGHLIGHTED' || action.type === 'HIGHLIGHT_MOVE') {
        markVoiceCanceled()
        ctx.cancelRecording()
        return { ...nav, highlightedIndex: 0 }
      }
      return nav
    }
    if (action.type === 'HIGHLIGHT_MOVE') {
      markVoiceCanceled()
      ctx.cancelRecording()
      return { ...nav, highlightedIndex: 0 }
    }
    if (action.type === 'GO_BACK' || action.type === 'SELECT_HIGHLIGHTED') {
      if (snapshot.mode === 'recording-new') ctx.stopNewRecordingAndTranscribe()
      else if (snapshot.mode === 'recording-turn') ctx.stopTurnRecordingAndSend()
      return nav
    }
    return nav
  },
}

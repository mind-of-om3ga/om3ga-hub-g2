import { createCalendarEventFromVoice, subscribeCalendar } from '../calendarClient'
import { subscribeMedia } from '../mediaClient'
import { subscribeClearVoice } from '../clearVoiceClient'
import { subscribeCopilotConversation } from '../copilotConversationClient'
import { subscribeDisplayState, setDisplayOff } from '../displayState'
import { startVoiceWakeEngine, subscribeVoiceWake, setVoiceWakePaused, registerAppActionVoiceBridge, stripTrailingOmegaStop, tryInterceptForegroundOmegaCommand, resetVoiceWakeForConfirm } from '../voiceWakeClient'
import { startDriveNavigation, subscribeDriveNav } from '../driveNavClient'
import { subscribeAudioNotes } from '../audioNotesClient'
import { startTickerPolling } from '../xrpTicker'
import { subscribeOffline, startOfflineAutoEngine } from '../offlineEngine'
import { askO3, subscribeO3 } from '../o3Client'
import { askOmegaSearch, subscribeSearch } from '../searchClient'
import { askGrok, subscribeGrok, getActiveGrokSessionId } from '../grokClient'
import { sendVoiceEmailReply, subscribeEmail } from '../emailClient'
import { subscribeHubConfig, startHubAuxEngines } from '../hubConfig'
import { refreshSms, startSmsPolling, getActiveSmsRecipient, setActiveSmsRecipient, sendSmsReply, triggerLiveCallAlert } from '../smsClient'
import {
  startNotesPolling,
  refreshNotes,
  getCustomVoiceIntent,
  setCustomVoiceIntent,
  getCustomVoiceLang,
  createNoteItem,
  cleanNoteSubject,
  appendNoteItem,
  translateSpanish,
} from '../hubExtrasClient'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useGlasses } from 'even-toolkit/useGlasses'
import { appSplash } from './splash'
import { toDisplayData, onGlassAction } from './selectors'
import { toSplitView } from './splitView'
import { loadClaudeLogo } from './logo'
import type { AppSnapshot, AppActions } from './shared'
import { isRecordingMode, store, useAppState } from '../store'
import {
  bootstrap,
  createSession,
  deleteSession as apiDeleteSession,
  getSession,
  sendTurn,
  SseClient,
  transcribeAudio,
} from '../api'
import type { AppMode, SseEvent } from '../types'
import { startCapture, stopCapture } from '../audio'
import { markVoiceCanceled } from '../om3gaConfig'

function fallbackModeAfterRecording(): AppMode {
  return 'main'
}

const MODE_PATHS: Record<AppMode, string> = {
  unconfigured: '/g/main',
  main: '/g/main',
  'recording-new': '/g/recording-new',
  transcribing: '/g/transcribing',
  'picking-project': '/g/picking',
  'recording-turn': '/g/recording-turn',
  'confirming-transcript': '/g/confirming',
  answering: '/g/answering',
}

const PATH_TO_SCREEN: Record<string, string> = {
  '/g/main': 'main',
  '/g/recording-new': 'recording-new',
  '/g/transcribing': 'transcribing',
  '/g/picking': 'picking-project',
  '/g/recording-turn': 'recording-turn',
  '/g/confirming': 'confirming-transcript',
  '/g/answering': 'answering',
}

function pathToScreen(pathname: string): string {
  return PATH_TO_SCREEN[pathname] ?? 'main'
}

export function AppGlasses() {
  void appSplash; void toSplitView;
  const [, setOm3gaTick] = useState(0)
  useEffect(() => {
    const unsubSms = startSmsPolling(() => setOm3gaTick((n) => n + 1))
    const unsubXrp = startTickerPolling(() => setOm3gaTick((n) => n + 1))
    const unsubNotes = startNotesPolling(() => setOm3gaTick((n) => n + 1))
    const unsubOff = subscribeOffline(() => setOm3gaTick((n) => n + 1))
    const stopAutoOff = startOfflineAutoEngine(() => store.getState().backendUrl)
    const unsubO3 = subscribeO3(() => setOm3gaTick((n) => n + 1))
    const unsubSearch = subscribeSearch(() => setOm3gaTick((n) => n + 1))
    const unsubGrok = subscribeGrok(() => setOm3gaTick((n) => n + 1))
    const unsubEmail = subscribeEmail(() => setOm3gaTick((n) => n + 1))
    const unsubCfg = subscribeHubConfig(() => setOm3gaTick((n) => n + 1))
    const stopAux = startHubAuxEngines()
    return () => { unsubSms(); unsubXrp(); unsubNotes(); unsubOff(); stopAutoOff(); unsubO3(); unsubSearch(); unsubGrok(); unsubEmail(); unsubCfg(); stopAux() }
  }, [])

  useEffect(() => {
    return subscribeDriveNav(() => setOm3gaTick((n) => n + 1))
  }, [])

  useEffect(() => {
    return subscribeCalendar(() => setOm3gaTick((n) => n + 1))
  }, [])
  useEffect(() => {
    return subscribeMedia(() => setOm3gaTick((n) => n + 1))
  }, [])
  useEffect(() => {
    return subscribeClearVoice(() => setOm3gaTick((n) => n + 1))
  }, [])
  useEffect(() => {
    return subscribeCopilotConversation(() => setOm3gaTick((n) => n + 1))
  }, [])
  useEffect(() => {
    return subscribeDisplayState(() => setOm3gaTick((n) => n + 1))
  }, [])
  useEffect(() => {
    const stopWake = startVoiceWakeEngine()
    const unsubWake = subscribeVoiceWake(() => setOm3gaTick((n) => n + 1))
    const unsubRec = subscribeAudioNotes(() => setOm3gaTick((n) => n + 1))
    return () => { stopWake(); unsubWake(); unsubRec() }
  }, [])
  const state = useAppState()
  const navigate = useNavigate()
  const location = useLocation()

  // Keep wake engine active during recording/transcribing so any valid "Omega, ..." command interrupts cleanly
  useEffect(() => {
    setVoiceWakePaused(false)
    if (state.mode === 'confirming-transcript') {
      resetVoiceWakeForConfirm()
    }
  }, [state.mode])

  useEffect(() => {
    const target = MODE_PATHS[state.mode]
    if (target && location.pathname !== target) {
      navigate(target, { replace: true })
    }
  }, [state.mode, location.pathname, navigate])

  const [, setTick] = useState(0)
  useEffect(() => {
    const needsTick =
      isRecordingMode(state.mode) ||
      state.mode === 'transcribing' ||
      state.mode === 'confirming-transcript' ||
      state.confirmAction !== null
    if (!needsTick) return
    const iv = setInterval(() => setTick((t) => (t + 1) & 0xff), 250)
    return () => clearInterval(iv)
  }, [state.mode, state.confirmAction])

  useEffect(() => {
    if (!state.error) return
    const t = setTimeout(() => store.setError(null), 4000)
    return () => clearTimeout(t)
  }, [state.error])

  useEffect(() => {
    if (state.mode !== 'main') return
    const t = setTimeout(() => setTick((t) => (t + 1) & 0xff), 31_000)
    return () => clearTimeout(t)
  }, [state.lastActivityAt, state.mode])

  useEffect(() => {
    if (!state.backendUrl || !state.token) return
    const client = new SseClient('*', (ev: SseEvent) => {
      if (ev.kind === 'global') {
        const g = ev.event
        if (g.kind === 'session_created') {
          store.upsertSession({
            id: g.sessionId, title: g.title, projectName: g.projectName,
            createdAt: g.ts, lastActiveAt: g.ts,
          })
        } else if (g.kind === 'session_updated') {
          const existing = store.getState().sessions.find((s) => s.id === g.sessionId)
          if (existing) {
            store.upsertSession({
              ...existing, title: g.title, lastActiveAt: g.lastActiveAt,
              busy: g.busy ?? existing.busy,
            })
          }
        } else if (g.kind === 'session_deleted') {
          store.deleteSession(g.sessionId)
        } else if (g.kind === 'incoming_call') {
          const shown = triggerLiveCallAlert({
            id: g.call.id,
            caller: g.call.caller,
            address: g.call.address,
            status: g.call.status,
            ts: g.call.ts,
            isContact: g.call.isContact,
          })
          if (shown) setDisplayOff(false)
        }
      } else if (ev.kind === 'transcript') {
        const tevt = ev.event
        if (
          tevt.kind === 'question' ||
          (tevt.kind === 'tool_use' && tevt.name === 'AskUserQuestion')
        ) {
          if (tevt.kind === 'tool_use') {
            const inp = tevt.input as Record<string, unknown> | undefined
            const questionText = typeof inp?.question === 'string' ? inp.question : String(inp?.question ?? 'Claude has a question')
            const rawOpts = inp?.options
            const options = Array.isArray(rawOpts) ? rawOpts.map(String) : []
            store.setPendingQuestion({ toolUseId: tevt.toolUseId, text: questionText, options })
            store.enterMode('answering')
          } else if (tevt.kind === 'question') {
            store.setPendingQuestion({ toolUseId: tevt.toolUseId, text: tevt.questionText, options: tevt.options })
            store.enterMode('answering')
          }
        }
        store.pushTranscriptEvent(ev.sessionId, tevt)
      }
    })
    return () => client.close()
  }, [state.backendUrl, state.token])

  useEffect(() => {
    if (!state.backendUrl || !state.token) return
    void bootstrap()
    void refreshSms()
    void refreshNotes()
    let pollCount = 0
    const timer = setInterval(() => {
      pollCount = (pollCount + 1) % 4
      if (pollCount === 0) void bootstrap()
      const sid = store.getState().activeSessionId
      void refreshSms()
      if (sid && store.getState().mode === 'main') {
        void getSession(sid).then((s) => {
          if (s && s.transcript) store.openSession(sid, s.transcript)
        }).catch(() => {})
      }
    }, 1500)
    return () => clearInterval(timer)
  }, [state.backendUrl, state.token])

  const snapshot: AppSnapshot = {
    mode: state.mode,
    sessions: state.sessions,
    activeSessionId: state.activeSessionId,
    transcript: state.activeTranscript,
    activeBusy:
      state.activeTranscript.length > 0 &&
      state.activeTranscript[state.activeTranscript.length - 1]!.kind !== 'result',
    recordStartedAt: state.recordStartedAt,
    pendingTranscript: state.pendingTranscript,
    projects: state.projects,
    sessionScrollOffset: state.sessionScrollOffset,
    error: state.error,
    connection: state.connection,
    confirmAction: state.confirmAction,
    lastActivityAt: state.lastActivityAt,
    confirmTranscriptFlow: state.confirmTranscriptFlow,
    pendingQuestion: state.pendingQuestion,
    scrollingTranscript: state.scrollingTranscript,
    sidebarVisible: state.sidebarVisible,
  }
  const snapshotRef = useRef(snapshot)
  snapshotRef.current = snapshot
  const getSnapshot = useCallback(() => snapshotRef.current, [])

  const stoppingRecRef = useRef(false)

  const recordingGenRef = useRef(0)

  async function beginRecording(mode: 'recording-new' | 'recording-turn') {
    const gen = ++recordingGenRef.current
    stoppingRecRef.current = false
    store.enterMode(mode)
    try {
      await startCapture({
        autoStopSilenceMs: 2000,
        initialWaitMs: 10000,
        maxDurationMs: 25000,
        onAutoStop: () => {
          if (stoppingRecRef.current || gen !== recordingGenRef.current) return
          if (mode === 'recording-new') void actions.current.stopNewRecordingAndTranscribe()
          else void actions.current.stopTurnRecordingAndSend()
        },
      })
    } catch (err) {
      if (gen !== recordingGenRef.current) return
      console.error('[glass] startCapture failed:', err)
      setCustomVoiceIntent(null)
      store.setError('Mic open failed')
      store.enterMode(fallbackModeAfterRecording())
    }
  }

  async function finishRecordingToText(): Promise<string | null> {
    if (stoppingRecRef.current) return null
    const gen = recordingGenRef.current
    stoppingRecRef.current = true
    try {
      const pcm = await stopCapture()
      if (gen !== recordingGenRef.current) return null
      if (!pcm || pcm.length === 0) {
        store.setError("Didn't catch that")
        return null
      }
      store.enterMode('transcribing')
      const lang = getCustomVoiceLang()
      const rawText = await transcribeAudio(pcm, lang)
      if (gen !== recordingGenRef.current) return null
      if (rawText && (await tryInterceptForegroundOmegaCommand(rawText))) {
        return null
      }
      if (gen !== recordingGenRef.current) return null
      const text = rawText ? stripTrailingOmegaStop(rawText) : ''
      if (!text || text.length < 2) {
        store.setError("Didn't catch that")
        return null
      }
      return text
    } finally {
      stoppingRecRef.current = false
    }
  }

  async function executeTranscriptFlow(flow: 'new' | 'turn') {
    store.setConfirmTranscriptFlow(null)
    const pendingText = store.getState().pendingTranscript
    const customIntent = getCustomVoiceIntent()

    // 1) Custom v0.2.29 voice flows: Notes (2-step) & Spanish Co-Pilot
    if (customIntent && pendingText) {
      if (customIntent.kind === 'o3-ask') {
        const msg = pendingText.trim()
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        void askO3(msg, 'glasses')
        return
      }
      if (customIntent.kind === 'search-ask') {
        const q = pendingText.trim()
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        void askOmegaSearch(q)
        return
      }
      if (customIntent.kind === 'nav-dest') {
        const dest = pendingText.trim()
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        void startDriveNavigation(dest)
        return
      }
      if (customIntent.kind === 'cal-add') {
        const spoken = pendingText.trim()
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        void createCalendarEventFromVoice(spoken)
        return
      }
      if (customIntent.kind === 'grok-ask') {
        const msg = pendingText.trim()
        const sid = customIntent.sessionId
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        void askGrok(msg, sid)
        return
      }
      if (customIntent.kind === 'email-reply') {
        const msg = pendingText.trim()
        const { accountId, to, subject, messageId, references } = customIntent
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        void sendVoiceEmailReply(accountId, to, subject, msg, messageId, references)
        return
      }
      if (customIntent.kind === 'note-subject') {
        const subject = cleanNoteSubject(pendingText)
        store.setPendingTranscript(null)
        setCustomVoiceIntent({ kind: 'note-body', subject })
        await beginRecording('recording-new')
        return
      }
      if (customIntent.kind === 'note-append') {
        const addition = pendingText.trim()
        const noteId = customIntent.noteId
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        await appendNoteItem(noteId, addition)
        return
      }
      if (customIntent.kind === 'note-body') {
        const body = pendingText.trim()
        const subject = customIntent.subject
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        await createNoteItem(subject, body)
        return
      }
      if (customIntent.kind === 'spanish-them') {
        const heardEs = pendingText.trim()
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        void translateSpanish('them', heardEs)
        return
      }
      if (customIntent.kind === 'spanish-say') {
        const heardEn = pendingText.trim()
        setCustomVoiceIntent(null)
        store.setPendingTranscript(null)
        store.enterMode('main')
        void translateSpanish('say', heardEn)
        return
      }
    }

    // 2) SMS reply flow
    const smsTo = getActiveSmsRecipient()
    if (smsTo && pendingText) {
      await sendSmsReply(smsTo, pendingText)
      setActiveSmsRecipient(null)
      store.setPendingTranscript(null)
      store.enterMode('main')
      return
    }

    // 3) Terminal session flows
    if (flow === 'new') {
      const text = store.getState().pendingTranscript
      if (!text) { store.enterMode('main'); return }
      const { defaultProjectName, projects } = store.getState()
      const projectName = defaultProjectName ?? projects[0]
      if (!projectName) {
        store.setError('No project configured')
        store.enterMode('main')
        return
      }
      if (!defaultProjectName && projects.length > 1) {
        store.enterMode('picking-project')
        return
      }
      try {
        const summary = await createSession(projectName, text)
        store.upsertSession(summary)
        store.openSession(summary.id, [{ kind: 'user', text, ts: Date.now() }])
        store.setPendingTranscript(null)
        store.setSidebarVisible(false)
      } catch (err) {
        console.error('[glass] createSession failed:', err)
        store.setError('Create session failed')
        store.enterMode('main')
      }
    } else {
      const text = store.getState().pendingTranscript
      const sid = store.getState().activeSessionId
      if (!sid || !text) { store.enterMode('main'); return }
      try {
        await sendTurn(sid, text)
        store.setPendingTranscript(null)
        store.enterMode('main')
      } catch (err) {
        console.error('[glass] follow-up turn failed:', err)
        store.setError('Turn failed')
        store.enterMode('main')
      }
    }
  }

  const actions = useRef<AppActions>({
    startNewRecording() {
      void beginRecording('recording-new')
    },
    startTurnRecording() {
      void beginRecording('recording-turn')
    },
    cancelRecording() {
      recordingGenRef.current += 1
      stoppingRecRef.current = false
      void stopCapture().catch(() => {})
      setCustomVoiceIntent(null)
      setActiveSmsRecipient(null)
      store.setPendingTranscript(null)
      store.setConfirmTranscriptFlow(null)
      store.enterMode(fallbackModeAfterRecording())
    },
    async stopNewRecordingAndTranscribe() {
      const gen = recordingGenRef.current
      try {
        const text = await finishRecordingToText()
        if (gen !== recordingGenRef.current) return
        if (text == null) {
          setCustomVoiceIntent(null)
          store.enterMode('main')
          return
        }
        store.setPendingTranscript(text)
        store.setConfirmTranscriptFlow('new')
        store.enterMode('confirming-transcript')
      } catch (err) {
        if (gen !== recordingGenRef.current) return
        console.error('[glass] transcribe failed:', err)
        setCustomVoiceIntent(null)
        store.setError('Transcription failed')
        store.enterMode('main')
      }
    },
    async stopTurnRecordingAndSend() {
      const customIntent = getCustomVoiceIntent()
      const smsTo = getActiveSmsRecipient()
      const sid = store.getState().activeSessionId
      if (!sid && !smsTo && !customIntent) { store.enterMode('main'); return }
      const gen = recordingGenRef.current
      try {
        const text = await finishRecordingToText()
        if (gen !== recordingGenRef.current) return
        if (text == null) {
          setActiveSmsRecipient(null)
          if (smsTo) store.setError('No speech heard — 2tap to retry')
          store.enterMode('main')
          return
        }
        store.setPendingTranscript(text)
        store.setConfirmTranscriptFlow('turn')
        store.enterMode('confirming-transcript')
      } catch (err) {
        if (gen !== recordingGenRef.current) return
        console.error('[glass] follow-up turn failed:', err)
        setActiveSmsRecipient(null)
        store.setError(smsTo ? 'Reply failed — 2tap to retry' : 'Turn failed')
        store.enterMode('main')
      }
    },
    async pickProject(projectName: string) {
      const prompt = store.getState().pendingTranscript
      if (!prompt) { store.enterMode('main'); return }
      try {
        const summary = await createSession(projectName, prompt)
        store.upsertSession(summary)
        store.openSession(summary.id, [{ kind: 'user', text: prompt, ts: Date.now() }])
        store.setPendingTranscript(null)
      } catch (err) {
        console.error('[glass] createSession failed:', err)
        store.setError('Create session failed')
        store.enterMode('main')
      }
    },
    async deleteSessionById(id: string) {
      store.deleteSession(id)
      try { await apiDeleteSession(id) } catch (err) {
        console.error('[glass] deleteSession failed:', err)
        store.setError('Delete failed')
      }
    },
    async openSessionById(id: string) {
      const cached = store.getCachedTranscript(id)
      if (cached) store.openSession(id, cached)
      try {
        const session = await getSession(id)
        store.openSession(id, session.transcript)
        store.setSidebarVisible(false)
      } catch (err) {
        console.error('[glass] getSession failed:', err)
        store.setError('Load session failed')
      }
    },
    closeSession() {
      store.closeSession()
    },
    scrollTranscript(delta) {
      const cur = store.getState().sessionScrollOffset
      store.setSessionScrollOffset(cur + delta)
    },
    showSidebar() {
      store.setSidebarVisible(true)
    },
    hideSidebar() {
      store.setSidebarVisible(false)
    },

    requestDeleteConfirmation(sessionId: string, title: string) {
      store.setConfirmAction({ kind: 'delete', sessionId, title, expiresAt: Date.now() + 5000 })
    },
    confirmPendingAction() {
      const ca = store.getState().confirmAction
      if (!ca) return
      if (ca.kind === 'delete') {
        store.setConfirmAction(null)
        void actions.current.deleteSessionById(ca.sessionId)
      }
    },
    cancelPendingAction() {
      store.setConfirmAction(null)
    },

    confirmTranscript() {
      const flow = store.getState().confirmTranscriptFlow
      if (flow) void executeTranscriptFlow(flow)
    },
    retryTranscript() {
      const flow = store.getState().confirmTranscriptFlow
      store.setPendingTranscript(null)
      store.setConfirmTranscriptFlow(null)
      if (flow === 'turn') void beginRecording('recording-turn')
      else void beginRecording('recording-new')
    },
    cancelTranscript() {
      setCustomVoiceIntent(null)
      store.setPendingTranscript(null)
      store.setConfirmTranscriptFlow(null)
      store.enterMode('main')
    },

    async answerQuestion(answer: string) {
      const sid = store.getState().activeSessionId
      store.setPendingQuestion(null)
      store.enterMode('main')
      if (!sid) return
      try { await sendTurn(sid, answer) } catch (err) {
        console.error('[glass] answerQuestion failed:', err)
        store.setError('Answer failed')
      }
    },
  })

  useEffect(() => {
    registerAppActionVoiceBridge((act) => {
      const curMode = store.getState().mode
      if (act === 'confirm-accept') {
        if (curMode !== 'confirming-transcript') return false
        actions.current.confirmTranscript()
        return true
      }
      if (act === 'confirm-retry') {
        if (curMode !== 'confirming-transcript') return false
        actions.current.retryTranscript()
        return true
      }
      if (act === 'confirm-cancel') {
        if (curMode !== 'confirming-transcript') return false
        markVoiceCanceled()
        actions.current.cancelTranscript()
        return true
      }
      if (act === 'abort-recording') {
        if (
          !isRecordingMode(curMode) &&
          curMode !== 'transcribing' &&
          curMode !== 'confirming-transcript'
        ) {
          return false
        }
        actions.current.cancelRecording()
        return true
      }
      if (act === 'submit-recording') {
        if (curMode === 'recording-new') {
          void actions.current.stopNewRecordingAndTranscribe()
          return true
        }
        if (curMode === 'recording-turn') {
          void actions.current.stopTurnRecordingAndSend()
          return true
        }
        return false
      }
      if (act === 'grok-new-chat') {
        if (isRecordingMode(curMode) || curMode === 'transcribing' || curMode === 'confirming-transcript') {
          actions.current.cancelRecording()
        }
        setCustomVoiceIntent({ kind: 'grok-ask', sessionId: null })
        actions.current.startNewRecording()
        return true
      }
      if (act === 'grok-reply') {
        if (isRecordingMode(curMode) || curMode === 'transcribing' || curMode === 'confirming-transcript') {
          actions.current.cancelRecording()
        }
        setCustomVoiceIntent({ kind: 'grok-ask', sessionId: getActiveGrokSessionId() })
        actions.current.startNewRecording()
        return true
      }
      return false
    })
  }, [])

  const handleGlassAction = useCallback(
    (
      action: Parameters<typeof onGlassAction>[0],
      nav: Parameters<typeof onGlassAction>[1],
      snap: AppSnapshot,
    ) => onGlassAction(action, nav, snap, actions.current),
    [],
  )

  const deriveScreen = useCallback((pathname: string) => pathToScreen(pathname), [])

  const [, setLogoTiles] = useState<
    { id: number; name: string; bytes: Uint8Array; x: number; y: number; w: number; h: number }[]
  >([])
  useEffect(() => {
    void loadClaudeLogo().then((bytes) => {
      if (bytes) {
        setLogoTiles([{ id: 1, name: 'claude', bytes, x: 480, y: 0, w: 80, h: 80 }])
      }
    })
  }, [])

  const getPageMode = useCallback((_screen: string) => {
    return 'text' as const
  }, [])

  useGlasses({
    getSnapshot,
    toDisplayData,
    toSplit: undefined,
    onGlassAction: handleGlassAction,
    deriveScreen,
    appName: 'OM3GA HUB',
    shutdownOnHomeBack: false,
    splash: undefined,
    getPageMode,
    homeImageTiles: undefined,
  })

  return null
}

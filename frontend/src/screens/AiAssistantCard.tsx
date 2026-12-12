import { useEffect, useState } from 'react'
import { Badge, Button, Select, type SelectOption } from 'even-toolkit/web'
import {
  AI_PROVIDER_DEFAULTS,
  getAiChatSlots,
  getWiredAiSlots,
  getAiSlotDisplayName,
  isAiSlotWired,
  updateAiChatSlot,
  getGrokSessions,
  deleteGrokSession,
  refreshGrokSessions,
  subscribeGrok,
  type AiChatSlot,
  type AiSlotProviderId,
} from '../grokClient'

const SLOT_PROVIDER_OPTS: SelectOption[] = [
  { value: 'none', label: 'Off / Not Wired' },
  { value: 'grok', label: 'Grok (xAI — Live Web & X Search)' },
  { value: 'gemini', label: 'Gemini (Google)' },
  { value: 'openai', label: 'ChatGPT (OpenAI)' },
  { value: 'custom', label: 'Custom / Local (OpenAI-Compatible)' },
]

import { ensureAiSessionMdFile, shareMdFile, type MdFileSource } from '../mdFilesClient'
import { MdAutoSaveBar } from './SavedMdFilesCard'

export function AiAssistantCard({
  enabledOnGlasses,
  onToggleGlasses,
  onOpenMdFiles,
}: {
  enabledOnGlasses: boolean
  onToggleGlasses: () => void
  onOpenMdFiles?: (src: MdFileSource, fileId?: string) => void
}) {
  const [slots, setSlots] = useState<AiChatSlot[]>(getAiChatSlots)
  const [sessions, setSessions] = useState(getGrokSessions)
  const [showKeyMap, setShowKeyMap] = useState<Record<string, boolean>>({})
  const [savedSlot, setSavedSlot] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null)

  useEffect(() => {
    void refreshGrokSessions()
    return subscribeGrok(() => {
      setSlots(getAiChatSlots())
      setSessions(getGrokSessions())
    })
  }, [])

  function saveSlotPatch(
    slotId: string,
    patch: Parameters<typeof updateAiChatSlot>[1]
  ) {
    const next = updateAiChatSlot(slotId, patch)
    setSlots(next)
    setSavedSlot(slotId)
    setTimeout(() => setSavedSlot((cur) => (cur === slotId ? null : cur)), 1600)
  }

  async function handleRefreshChats() {
    setRefreshing(true)
    setRefreshMsg(null)
    try {
      const res = await refreshGrokSessions()
      setSessions(getGrokSessions())
      if (res.ok) {
        setRefreshMsg(
          `Updated · ${res.count} saved chat${res.count === 1 ? '' : 's'}`
        )
      } else if (res.offline) {
        setRefreshMsg(`Offline · showing ${res.count} cached`)
      } else {
        setRefreshMsg(res.error || 'Could not reach server')
      }
    } finally {
      setRefreshing(false)
      setTimeout(() => setRefreshMsg(null), 3500)
    }
  }

  const wiredSlots = getWiredAiSlots()

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 flex items-center justify-between gap-2">
        <div>
          <div className="text-[16px] font-bold">Show AI Chat on Glasses</div>
          <div className="text-[13px] text-text-dim">
            {wiredSlots.length > 0
              ? `Wired on glasses: ${wiredSlots.map(getAiSlotDisplayName).join(', ')}`
              : 'Wire up to 3 AI chats below (Grok, Gemini, ChatGPT, or Custom).'}
          </div>
        </div>
        <Button
          variant={enabledOnGlasses ? 'secondary' : 'ghost'}
          size="sm"
          onClick={onToggleGlasses}
        >
          {enabledOnGlasses ? 'ON' : 'OFF'}
        </Button>
      </div>

      <MdAutoSaveBar
        source="ai"
        description="Automatically saves every Grok, Gemini, ChatGPT, or Custom AI thread as a .md file you can open, copy, share, or save to Files."
        onOpenFiles={onOpenMdFiles ? (src) => onOpenMdFiles(src) : undefined}
      />

      <div className="text-xs text-text-dim px-1 leading-snug">
        Wire up to <strong>3 AI chats</strong>. Only the ones you wire show up inside <strong>AI Chat</strong> on your glasses by their real name (e.g. <strong>Grok</strong>, <strong>Gemini</strong>, <strong>ChatGPT</strong>). Say &quot;Hey Omega, open Grok&quot; or &quot;Ask Gemini …&quot;.
      </div>

      {slots.map((slot, idx) => {
        const wired = isAiSlotWired(slot)
        const showKey = Boolean(showKeyMap[slot.id])
        const slotNum = idx + 1
        return (
          <div
            key={slot.id}
            className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-normal-subtitle">
                AI Chat Slot {slotNum}
                {slot.provider !== 'none' ? ` · ${getAiSlotDisplayName(slot)}` : ''}
              </div>
              <div className="flex items-center gap-1.5">
                {savedSlot === slot.id && <Badge>Saved</Badge>}
                <Badge>{wired ? '● Wired' : '○ Off'}</Badge>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-normal-detail text-text-dim">Provider</label>
              <Select
                value={slot.provider}
                options={SLOT_PROVIDER_OPTS}
                onValueChange={(v) => {
                  const nextProvider = v as AiSlotProviderId
                  if (nextProvider === 'none') {
                    saveSlotPatch(slot.id, { provider: 'none' })
                  } else {
                    saveSlotPatch(slot.id, {
                      provider: nextProvider,
                      model:
                        nextProvider === 'custom'
                          ? ''
                          : AI_PROVIDER_DEFAULTS[nextProvider].model,
                    })
                  }
                }}
              />
            </div>

            {slot.provider !== 'none' && (
              <>
                {slot.provider === 'custom' && (
                  <div className="space-y-1">
                    <label className="text-normal-detail text-text-dim">
                      Display Name on Glasses (e.g. Claude, DeepSeek, Ollama)
                    </label>
                    <input
                      type="text"
                      value={slot.label}
                      onChange={(e) =>
                        saveSlotPatch(slot.id, { label: e.target.value })
                      }
                      placeholder="Custom AI"
                      className="w-full rounded border border-black/20 bg-input-bg text-text px-2.5 py-2 text-xs"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-normal-detail text-text-dim">
                    API Key{' '}
                    {slot.provider === 'grok' && slot.id === 'slot1'
                      ? '(optional if set on server)'
                      : slot.provider === 'custom'
                        ? '(optional for local Ollama)'
                        : ''}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={slot.apiKey}
                      onChange={(e) =>
                        saveSlotPatch(slot.id, { apiKey: e.target.value })
                      }
                      placeholder={
                        slot.provider === 'grok'
                          ? 'xai-...'
                          : slot.provider === 'gemini'
                            ? 'AIza...'
                            : slot.provider === 'openai'
                              ? 'sk-...'
                              : 'Optional bearer key'
                      }
                      className="flex-1 rounded border border-black/20 bg-input-bg text-text px-2.5 py-2 text-xs font-mono"
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setShowKeyMap((m) => ({
                          ...m,
                          [slot.id]: !m[slot.id],
                        }))
                      }
                    >
                      {showKey ? 'Hide' : 'Show'}
                    </Button>
                  </div>
                </div>

                {slot.provider === 'custom' && (
                  <>
                    <div className="space-y-1">
                      <label className="text-normal-detail text-text-dim">
                        Base URL (OpenAI-Compatible)
                      </label>
                      <input
                        type="text"
                        value={slot.baseUrl}
                        onChange={(e) =>
                          saveSlotPatch(slot.id, { baseUrl: e.target.value })
                        }
                        placeholder="http://127.0.0.1:11434/v1"
                        className="w-full rounded border border-black/20 bg-input-bg text-text px-2.5 py-2 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-normal-detail text-text-dim">Model</label>
                      <input
                        type="text"
                        value={slot.model}
                        onChange={(e) =>
                          saveSlotPatch(slot.id, { model: e.target.value })
                        }
                        placeholder={AI_PROVIDER_DEFAULTS.custom.model}
                        className="w-full rounded border border-black/20 bg-input-bg text-text px-2.5 py-2 text-xs font-mono"
                      />
                    </div>
                  </>
                )}

                {slot.provider === 'grok' && (
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                    <div>
                      <div className="text-xs font-medium">Live Web + X Search</div>
                      <div className="text-[11px] text-text-dim">
                        Uses xAI live web and X search for current answers.
                      </div>
                    </div>
                    <Button
                      variant={slot.webSearch ? 'secondary' : 'ghost'}
                      size="sm"
                      onClick={() =>
                        saveSlotPatch(slot.id, { webSearch: !slot.webSearch })
                      }
                    >
                      {slot.webSearch ? 'ON' : 'OFF'}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        )
      })}

      <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-normal-subtitle">Saved AI Chats ({sessions.length})</div>
          <Button
            variant="secondary"
            size="sm"
            disabled={refreshing}
            onClick={() => void handleRefreshChats()}
          >
            {refreshing ? 'Refreshing…' : '↻ Refresh'}
          </Button>
        </div>
        {refreshMsg && (
          <div className="text-xs font-medium text-emerald-700">{refreshMsg}</div>
        )}
        {sessions.length === 0 ? (
          <div className="text-xs text-text-dim">
            No saved chats yet. Open AI Chat on your glasses or say &quot;Hey Omega, ask Grok …&quot;. Chats save automatically.
          </div>
        ) : (
          <div className="space-y-1.5">
            {sessions.slice(0, 10).map((s) => (
              <div
                key={s.id}
                className="rounded border border-white/10 bg-black/25 px-2.5 py-2 space-y-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{s.title}</div>
                  <div className="text-[11px] text-text-dim truncate">
                    {s.providerLabel ? `${s.providerLabel} · ` : ''}
                    {s.model} · {s.turnCount} turn{s.turnCount === 1 ? '' : 's'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-white/10">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const saved = ensureAiSessionMdFile(s)
                      if (onOpenMdFiles) onOpenMdFiles('ai', saved.id)
                    }}
                  >
                    Open
                  </Button>
                  <Button
                    variant="highlight"
                    size="sm"
                    onClick={() => {
                      const saved = ensureAiSessionMdFile(s)
                      void shareMdFile(saved)
                    }}
                  >
                    Share / Save
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void deleteGrokSession(s.id)}
                  >
                    Delete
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

import { useEffect, useState } from 'react'
import { Badge, Button, Select, type SelectOption } from 'even-toolkit/web'
import {
  AI_PROVIDER_DEFAULTS,
  getAiProviderConfig,
  updateAiProviderConfig,
  getGrokSessions,
  deleteGrokSession,
  refreshGrokSessions,
  subscribeGrok,
  type AiProviderId,
} from '../grokClient'

const PROVIDER_OPTS: SelectOption[] = [
  { value: 'grok', label: 'Grok (xAI — Live Web & X Search)' },
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'custom', label: 'Custom / Local (Ollama / OpenAI-Compatible)' },
]

export function AiAssistantCard({
  enabledOnGlasses,
  onToggleGlasses,
}: {
  enabledOnGlasses: boolean
  onToggleGlasses: () => void
}) {
  const [cfg, setCfg] = useState(getAiProviderConfig)
  const [sessions, setSessions] = useState(getGrokSessions)
  const [showKey, setShowKey] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)

  useEffect(() => {
    void refreshGrokSessions()
    return subscribeGrok(() => {
      setCfg(getAiProviderConfig())
      setSessions(getGrokSessions())
    })
  }, [])

  function savePatch(patch: Parameters<typeof updateAiProviderConfig>[0]) {
    const next = updateAiProviderConfig(patch)
    setCfg(next)
    setSavedFlash(true)
    setTimeout(() => setSavedFlash(false), 1800)
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-black/15 bg-black/5 p-3.5 flex items-center justify-between gap-2">
        <div>
          <div className="text-[16px] font-bold">Show AI Assistant on Glasses</div>
          <div className="text-[13px] text-text-dim">
            Say &quot;Hey Omega, open AI Assistant&quot; or &quot;Ask AI ...&quot;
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

      <div className="rounded border border-white/15 bg-black/20 p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-normal-subtitle">AI Provider &amp; API Key</div>
            <div className="text-[12px] text-text-dim">
              Connect your own Grok, Gemini, OpenAI, or local OpenAI-compatible server.
            </div>
          </div>
          {savedFlash && <Badge>Saved</Badge>}
        </div>

        <div className="space-y-1">
          <label className="text-normal-detail text-text-dim">Provider</label>
          <Select
            value={cfg.provider}
            options={PROVIDER_OPTS}
            onValueChange={(v) => {
              const nextProvider = v as AiProviderId
              savePatch({
                provider: nextProvider,
                model: nextProvider === 'custom' ? '' : AI_PROVIDER_DEFAULTS[nextProvider].model,
              })
            }}
          />
        </div>

        <div className="space-y-1">
          <label className="text-normal-detail text-text-dim">
            API Key {cfg.provider === 'grok' ? '(optional if set on companion server)' : cfg.provider === 'custom' ? '(optional for local Ollama)' : ''}
          </label>
          <div className="flex gap-1.5">
            <input
              type={showKey ? 'text' : 'password'}
              value={cfg.apiKey}
              onChange={(e) => savePatch({ apiKey: e.target.value })}
              placeholder={
                cfg.provider === 'grok'
                  ? 'xai-...'
                  : cfg.provider === 'gemini'
                    ? 'AIza...'
                    : cfg.provider === 'openai'
                      ? 'sk-...'
                      : 'Optional bearer key'
              }
              className="flex-1 rounded border border-black/20 bg-input-bg text-text px-2.5 py-2 text-xs font-mono"
            />
            <Button variant="ghost" size="sm" onClick={() => setShowKey((v) => !v)}>
              {showKey ? 'Hide' : 'Show'}
            </Button>
          </div>
        </div>

        {cfg.provider === 'custom' && (
          <>
            <div className="space-y-1">
              <label className="text-normal-detail text-text-dim">Base URL (OpenAI-Compatible)</label>
              <input
                type="text"
                value={cfg.baseUrl}
                onChange={(e) => savePatch({ baseUrl: e.target.value })}
                placeholder="http://127.0.0.1:11434/v1"
                className="w-full rounded border border-black/20 bg-input-bg text-text px-2.5 py-2 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-normal-detail text-text-dim">Model</label>
              <input
                type="text"
                value={cfg.model}
                onChange={(e) => savePatch({ model: e.target.value })}
                placeholder={AI_PROVIDER_DEFAULTS[cfg.provider].model}
                className="w-full rounded border border-black/20 bg-input-bg text-text px-2.5 py-2 text-xs font-mono"
              />
            </div>
          </>
        )}

        {cfg.provider === 'grok' && (
          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
            <div>
              <div className="text-xs font-medium">Live Web + X Search</div>
              <div className="text-[11px] text-text-dim">
                Uses xAI built-in web and X search for current events &amp; real-time answers.
              </div>
            </div>
            <Button
              variant={cfg.webSearch ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => savePatch({ webSearch: !cfg.webSearch })}
            >
              {cfg.webSearch ? 'ON' : 'OFF'}
            </Button>
          </div>
        )}
      </div>

      <div className="rounded border border-white/15 bg-black/20 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="text-normal-subtitle">Saved AI Chats ({sessions.length})</div>
          <Button variant="ghost" size="sm" onClick={() => void refreshGrokSessions()}>
            ↻ Refresh
          </Button>
        </div>
        {sessions.length === 0 ? (
          <div className="text-xs text-text-dim">
            No saved chats yet. Open AI Assistant on your glasses or say &quot;Hey Omega, ask AI ...&quot;.
          </div>
        ) : (
          <div className="space-y-1.5">
            {sessions.slice(0, 10).map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded border border-white/10 bg-black/25 px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">{s.title}</div>
                  <div className="text-[11px] text-text-dim truncate">
                    {s.model} · {s.turnCount} turn{s.turnCount === 1 ? '' : 's'}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void deleteGrokSession(s.id)}
                >
                  ✕
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

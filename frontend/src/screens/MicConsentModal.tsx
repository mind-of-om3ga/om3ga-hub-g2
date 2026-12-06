import { useEffect, useState } from 'react'
import { Button } from 'even-toolkit/web'
import {
  getPendingMicConsent,
  resolveMicConsent,
  subscribeMicConsent,
} from '../micConsent'
import { getHubPrefs, updateHubPrefs } from '../hubConfig'

export function MicConsentModal() {
  const [pending, setPending] = useState<{ reason: string } | null>(() => getPendingMicConsent())

  useEffect(() => {
    return subscribeMicConsent(() => {
      setPending(getPendingMicConsent())
    })
  }, [])

  if (!pending) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4">
      <div className="w-full max-w-md rounded-lg border border-white/20 bg-zinc-950 p-5 space-y-3 shadow-2xl">
        <div className="text-base font-semibold text-white">Allow G2 Microphone Access?</div>
        <div className="text-xs text-zinc-400">
          Requested for: <span className="text-zinc-200 font-medium">{pending.reason}</span>
        </div>
        <p className="text-xs text-zinc-300 leading-relaxed">
          OM3GA Hub uses your Even Realities G2 glasses microphones for push-to-talk voice commands,
          optional &ldquo;Hey Omega&rdquo; wake detection, ClearVoice live captions, and Language Co-Pilot
          translation.
        </p>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Audio is streamed over encrypted HTTPS/WSS to your configured backend (api.om3ga.ai or your
          self-hosted server) strictly for real-time speech transcription and is not stored or logged on
          OM3GA hosted servers. Optional own-voice dimming requires a separate signed biometric
          consent in ClearVoice settings and can be permanently deleted there at any time.
        </p>
        <div className="text-xs">
          <a
            href="https://www.om3ga.ai/hub/privacy"
            target="_blank"
            rel="noreferrer"
            className="underline text-zinc-200"
          >
            Read Privacy Policy (om3ga.ai/hub/privacy)
          </a>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" size="sm" onClick={() => resolveMicConsent(false)}>
            Not Now
          </Button>
          <Button variant="highlight" size="sm" onClick={() => { resolveMicConsent(true); if (!getHubPrefs().voiceWakeEnabled) updateHubPrefs({ voiceWakeEnabled: true }) }}>
            Allow Microphone
          </Button>
        </div>
      </div>
    </div>
  )
}

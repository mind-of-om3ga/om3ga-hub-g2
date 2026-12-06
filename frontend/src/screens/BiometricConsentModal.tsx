import { useState } from 'react'
import { Button } from 'even-toolkit/web'
import { signVoiceprintConsent } from '../clearVoiceClient'

// This disclosure text is the in-app counterpart of the "Biometric Information &
// Voiceprint Retention Policy" section at om3ga.ai/hub/privacy#biometrics.
// Keep the two in sync; bump VP_POLICY_VERSION on the backend for material changes.
const DISCLOSURES: { title: string; body: string }[] = [
  {
    title: 'What is collected',
    body:
      'A mathematical voiceprint (a small set of numeric voice embeddings) derived from up to 5 short ' +
      'enrollment samples you record. The raw sample audio is discarded immediately after the voiceprint ' +
      'is extracted — it is never stored and never written to disk.',
  },
  {
    title: 'Why',
    body:
      'Solely to recognize your own voice so ClearVoice can dim your captions. It is never used to ' +
      'identify anyone else.',
  },
  {
    title: 'No sale, no sharing, no training',
    body:
      'Your voiceprint is never sold, never disclosed to any third party, and never used to train AI ' +
      'models. Bystander room audio is processed transiently in memory for live captions only and is ' +
      'never stored as a voiceprint. The template is stored encrypted, tied only to your account.',
  },
  {
    title: 'Retention & destruction',
    body:
      'Your voiceprint is permanently destroyed immediately when you tap "Delete Voice Profile" or close ' +
      'your account, or automatically after 1 year of account inactivity — whichever comes first.',
  },
]

export function BiometricConsentModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: (signed: boolean) => void
}) {
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!open) return null

  async function onSign() {
    setBusy(true)
    setError('')
    const ok = await signVoiceprintConsent()
    setBusy(false)
    if (ok) {
      setChecked(false)
      onClose(true)
    } else {
      setError('Could not record your consent — check your connection and try again.')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4">
      <div className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-lg border border-white/20 bg-zinc-950 p-5 space-y-3 shadow-2xl">
        <div className="text-base font-semibold text-white">Voice Profile — Biometric Consent</div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          A voiceprint is biometric information. Please read and electronically sign this release before
          enrolling.
        </p>

        {DISCLOSURES.map((d) => (
          <div key={d.title}>
            <div className="text-xs font-semibold text-zinc-200">{d.title}</div>
            <p className="text-xs text-zinc-400 leading-relaxed">{d.body}</p>
          </div>
        ))}

        <div className="text-xs">
          <a
            href="https://www.om3ga.ai/hub/privacy#biometrics"
            target="_blank"
            rel="noreferrer"
            className="underline text-zinc-200"
          >
            Read the full Biometric Information &amp; Voiceprint Retention Policy
          </a>
        </div>

        <label className="flex items-start gap-2 pt-1 text-xs text-zinc-200 leading-relaxed">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span>
            I have read this disclosure and the Privacy Policy, and I voluntarily consent to Om3ga.AI LLC
            collecting and storing a voiceprint derived from my enrollment samples for the sole purpose of
            dimming my own captions. I further confirm that I am 18 years of age or older, that I
            reside in the United States, and that I do not reside in Illinois, Texas, Colorado,
            Washington, Connecticut, or California.
          </span>
        </label>

        {error && <div className="text-xs text-red-400 leading-relaxed">{error}</div>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" size="sm" onClick={() => { setChecked(false); onClose(false) }}>
            Cancel
          </Button>
          <Button variant="highlight" size="sm" disabled={!checked || busy} onClick={() => void onSign()}>
            {busy ? 'Signing...' : 'I Agree & Sign Electronically'}
          </Button>
        </div>
      </div>
    </div>
  )
}

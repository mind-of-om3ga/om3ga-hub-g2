import { Button } from 'even-toolkit/web'
import { useAppState } from '../store'
import {
  HOSTED_MODULE_INFO,
  getHostedGuidance,
  isHostedUnlinkedModule,
} from '../hostedModules'

interface Props {
  moduleId: string
  onOpenSettings: () => void
}

export function HostedModuleNotice({ moduleId, onOpenSettings }: Props) {
  const { hostedMode, companionUrl, companionToken, companionConnection } = useAppState()
  const companionReady = Boolean(companionUrl && companionToken && companionConnection === 'ok')
  if (!hostedMode || companionReady || !isHostedUnlinkedModule(moduleId)) return null

  const info = HOSTED_MODULE_INFO[moduleId]
  const g = getHostedGuidance()

  return (
    <div className="mt-2 rounded border border-white/15 bg-black/40 p-2.5 space-y-2">
      <div className="text-[11px] font-semibold text-warning">{g.phoneBadge}</div>
      <p className="text-[11px] text-text-dim leading-relaxed">{info.phoneNotice}</p>
      <p className="text-[11px] text-text-dim leading-relaxed">
        {g.isBeta ? (
          <>
            Need help linking your device? Contact{' '}
            <a href={`mailto:${g.email}`} className="underline font-mono">
              {g.email}
            </a>{' '}
            or check the README &amp; AI Setup Guide in Settings.
          </>
        ) : (
          <>
            Need help connecting this? Refer to the README or use the AI Setup Guide in Settings.
          </>
        )}
      </p>
      <div>
        <Button variant="secondary" size="sm" onClick={onOpenSettings}>
          Open AI Setup Guide
        </Button>
      </div>
    </div>
  )
}

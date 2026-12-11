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
            Step-by-step iPhone &amp; Android instructions are in the Setup README, or contact{' '}
            <a href={`mailto:${g.email}`} className="underline font-mono">
              {g.email}
            </a>
            .
          </>
        ) : (
          <>
            Step-by-step iPhone &amp; Android instructions are in the Master Setup README.
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onOpenSettings}>
          Open Setup README
        </Button>
        <a
          href="https://github.com/mind-of-om3ga/om3ga-hub-g2#readme"
          target="_blank"
          rel="noreferrer"
          className="text-[11px] underline font-mono text-text-dim"
        >
          GitHub README ↗
        </a>
      </div>
    </div>
  )
}

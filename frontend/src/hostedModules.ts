import { OM3GA_CONFIG } from './om3gaConfig'

export type HostedUnlinkedModuleId = 'terminals' | 'o3' | 'messages' | 'calls' | 'email'

export const HOSTED_UNLINKED_MODULES: readonly HostedUnlinkedModuleId[] = [
  'terminals',
  'o3',
  'messages',
  'calls',
  'email',
]

const UNLINKED_SET = new Set<string>(HOSTED_UNLINKED_MODULES)

export function isHostedUnlinkedModule(id: string): id is HostedUnlinkedModuleId {
  return UNLINKED_SET.has(id)
}

export interface HostedModuleInfo {
  glassesHeader: string
  phoneNotice: string
  glassesBody: string[]
}

export const HOSTED_MODULE_INFO: Record<HostedUnlinkedModuleId, HostedModuleInfo> = {
  terminals: {
    glassesHeader: 'TERMINALS',
    phoneNotice:
      'AI Terminals connects to your own computer — hosted servers cannot access your local shell. Run the OM3GA companion bridge on your PC/Mac to link Claude Code or terminal sessions.',
    glassesBody: [
      '  Requires your own computer',
      '  running the OM3GA companion',
      '  bridge for local terminals.',
    ],
  },
  o3: {
    glassesHeader: 'O3 LOCAL AI',
    phoneNotice:
      'O3 connects to a private AI model running on your own computer (Ollama or OpenAI-compatible server) through the OM3GA companion bridge.',
    glassesBody: [
      '  Requires a local AI server',
      '  on your own PC (Ollama / API)',
      '  plus the companion bridge.',
    ],
  },
  messages: {
    glassesHeader: 'MESSAGES',
    phoneNotice:
      'Not available out of the box on iPhone — Apple restricts SMS/iMessage access. To use Messages on iOS, you need an always-on Mac signed into iCloud running the OM3GA companion bridge.',
    glassesBody: [
      '  Not available directly on iOS.',
      '  iPhone SMS/iMessage requires an',
      '  always-on Mac relay on iCloud.',
    ],
  },
  calls: {
    glassesHeader: 'CALL ALERTS',
    phoneNotice:
      'Not available out of the box on iPhone — incoming and missed call alerts on iOS require an always-on Mac signed into FaceTime/iCloud running the OM3GA companion bridge.',
    glassesBody: [
      '  Not available directly on iOS.',
      '  iPhone call alerts require an',
      '  always-on Mac relay on iCloud.',
    ],
  },
  email: {
    glassesHeader: 'EMAIL',
    phoneNotice:
      'Email requires the companion bridge plus your own IMAP / Google App Password so your inbox credentials stay on your own machine.',
    glassesBody: [
      '  Requires the companion bridge',
      '  plus your own IMAP or Google',
      '  App Password to read mail.',
    ],
  },
}

export function getHostedGuidance() {
  const isBeta = OM3GA_CONFIG.hostedReleaseStage === 'beta'
  const email = OM3GA_CONFIG.betaContactEmail
  return {
    isBeta,
    email,
    glassesTag: isBeta ? 'BETA' : 'SETUP',
    phoneBadge: isBeta ? 'Not Included in Hosted Beta' : 'Own Device Setup Required',
    glassesFooterLines: isBeta
      ? [`  Contact ${email} or see`, '  README / AI Guide in phone app.']
      : ['  Refer to the README or AI', '  Setup Guide in phone Settings.'],
  }
}

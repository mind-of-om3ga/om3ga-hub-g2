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
      'Terminals connects to your own computer — hosted servers cannot access your local shell. Run the OM3GA companion bridge on your PC/Mac to link Claude Code or terminal sessions.',
    glassesBody: [
      '  Requires your own computer',
      '  running the OM3GA companion',
      '  bridge for local terminals.',
    ],
  },
  o3: {
    glassesHeader: 'O3',
    phoneNotice:
      'O3 is an optional future private integration (disabled by default). Enable it under Advanced Settings when connected to a compatible companion bridge.',
    glassesBody: [
      '  Optional future feature.',
      '  Disabled by default unless',
      '  linked via companion bridge.',
    ],
  },
  messages: {
    glassesHeader: 'MESSAGES',
    phoneNotice:
      'Direct SMS access is not exposed to Even Hub apps on iPhone or Android — both require the optional Personal Companion Bridge (Slot 2). iPhone uses an always-on Mac signed into iCloud; Android uses a PC/Linux companion bridge paired to your phone (no Mac needed).',
    glassesBody: [
      '  Requires Companion Bridge (Slot 2).',
      '  iPhone: Mac relay on iCloud.',
      '  Android: PC/Linux bridge (no Mac).',
    ],
  },
  calls: {
    glassesHeader: 'CALL ALERTS',
    phoneNotice:
      'Direct call-log access is not exposed to Even Hub apps on iPhone or Android — both require the optional Personal Companion Bridge (Slot 2). iPhone uses an always-on Mac signed into FaceTime/iCloud; Android uses a PC/Linux companion bridge paired to your phone (no Mac needed).',
    glassesBody: [
      '  Requires Companion Bridge (Slot 2).',
      '  iPhone: Mac relay on iCloud.',
      '  Android: PC/Linux bridge (no Mac).',
    ],
  },
  email: {
    glassesHeader: 'EMAIL',
    phoneNotice:
      'Works for both iPhone and Android via the optional Personal Companion Bridge (Slot 2) plus your own IMAP / Google App Password so your inbox credentials stay on your own machine.',
    glassesBody: [
      '  Works on iPhone & Android via',
      '  Companion Bridge + your own',
      '  IMAP or Google App Password.',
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
    phoneBadge: isBeta ? 'Companion Bridge Required' : 'Own Device Setup Required',
    glassesFooterLines: isBeta
      ? [`  See Setup README in phone app`, `  or contact ${email}.`]
      : ['  Open the Setup README in the', '  phone app for iOS & Android steps.'],
  }
}

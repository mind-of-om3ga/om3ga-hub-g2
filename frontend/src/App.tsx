import { Component, type ReactNode } from 'react'
import { Routes, Route } from 'react-router'
import { NavHeader } from 'even-toolkit/web'
import { HubCustomizerCard } from './screens/HubCustomizer'
import { AppGlasses } from './glass/AppGlasses'
import { MicConsentModal } from './screens/MicConsentModal'

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null }
  static getDerivedStateFromError(err: unknown) {
    return { error: err instanceof Error ? `${err.name}: ${err.message}` : String(err) }
  }
  render() {
    if (this.state.error) {
      return (
        <div className="p-4 text-sm text-red-600 font-mono whitespace-pre-wrap">
          OM3GA Hub Error: {this.state.error}
        </div>
      )
    }
    return this.props.children
  }
}

function Shell() {
  return (
    <AppErrorBoundary>
      <div className="min-h-dvh block bg-bg">
        <div className="sticky top-0 z-30 bg-bg">
          <NavHeader title="OM3GA Hub" />
        </div>
        <main className="om3ga-large-ui px-3 pt-2 pb-12 space-y-4" style={{ paddingBottom: "calc(48px + env(safe-area-inset-bottom, 0px))" }}>
          <HubCustomizerCard />
        </main>
        <AppGlasses />
        <MicConsentModal />
      </div>
    </AppErrorBoundary>
  )
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Shell />} />
      <Route path="/g/*" element={<Shell />} />
      <Route path="*" element={<Shell />} />
    </Routes>
  )
}

import { useEffect, useState } from 'react'
import { CapturesView } from './components/CapturesView'
import StatusBar from './components/StatusBar'
import SourcesPanel from './components/SourcesPanel'
import SettingsPanel from './components/SettingsPanel'

type View = 'captures' | 'sources' | 'settings'

export default function App() {
  const [view, setView] = useState<View>('captures')

  useEffect(() => {
    const apply = async () => {
      const theme = await window.spoolDaemon.getTheme()
      const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.classList.toggle('dark', isDark)
    }
    apply()
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = () => apply()
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  return (
    <div className="flex h-screen w-screen flex-col bg-warm-bg text-warm-text dark:bg-dark-bg dark:text-dark-text">
      <div className="flex-1 overflow-hidden">
        {view === 'captures' && <CapturesView />}
        {view === 'sources' && <SourcesPanel onClose={() => setView('captures')} />}
        {view === 'settings' && <SettingsPanel onClose={() => setView('captures')} />}
      </div>
      <StatusBar
        onOpenSources={() => setView('sources')}
        onOpenSettings={() => setView('settings')}
      />
    </div>
  )
}

import { useEffect, useState } from 'react'
import { CapturesView } from './components/CapturesView.js'
import StatusBar from './components/StatusBar.js'
import SettingsPanel from './components/SettingsPanel.js'
import { defaultThemeEditorState, type ThemeEditorStateV1 } from './theme/editorTypes.js'
import { applyEditorTheme } from './theme/applyEditorTheme.js'

type SettingsTab = 'general' | 'appearance' | 'connectors'

export default function App() {
  const [showSettings, setShowSettings] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general')
  const [isDev, setIsDev] = useState(false)
  const [themeEditor, setThemeEditor] = useState<ThemeEditorStateV1>(() => defaultThemeEditorState())

  useEffect(() => {
    const apply = async () => {
      const theme = await window.spool.getTheme()
      const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.classList.toggle('dark', isDark)
    }
    apply()
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = () => apply()
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  useEffect(() => {
    window.spool.getRuntimeInfo().then(info => setIsDev(info.isDev)).catch(() => {})
  }, [])

  useEffect(() => {
    applyEditorTheme(themeEditor)
  }, [themeEditor])

  const openConnectors = () => { setSettingsTab('connectors'); setShowSettings(true) }
  const openSettings = () => { setSettingsTab('general'); setShowSettings(true) }

  return (
    <div className="flex h-screen w-screen flex-col bg-warm-bg text-warm-text dark:bg-dark-bg dark:text-dark-text">
      <div className="flex-1 overflow-hidden flex flex-col">
        <CapturesView onConnectClick={openConnectors} isDev={isDev} />
      </div>
      <StatusBar
        syncStatus={null}
        onSettingsClick={openSettings}
      />
      {showSettings && (
        <SettingsPanel
          onClose={() => setShowSettings(false)}
          initialTab={settingsTab}
          themeEditor={themeEditor}
          onThemeEditorChange={setThemeEditor}
        />
      )}
    </div>
  )
}

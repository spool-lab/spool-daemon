import { useCallback, useEffect, useState } from 'react'
import type { CaptureResult } from '@spool-lab/daemon-core'
import { CapturesView } from './components/CapturesView.js'
import CaptureResults from './components/CaptureResults.js'
import SourceCapturesView, { type SourceRef } from './components/SourceCapturesView.js'
import StatusBar from './components/StatusBar.js'
import SettingsPanel from './components/SettingsPanel.js'
import SearchBar from './components/SearchBar.js'
import { defaultThemeEditorState, type ThemeEditorStateV1 } from './theme/editorTypes.js'
import { applyEditorTheme } from './theme/applyEditorTheme.js'
import { DEFAULT_SEARCH_SORT_ORDER, type SearchSortOrder } from '../shared/searchSort.js'

type SettingsTab = 'general' | 'appearance' | 'connectors'

export default function App() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CaptureResult[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [hasSettledQuery, setHasSettledQuery] = useState(true)
  const [homeMode, setHomeMode] = useState(true)
  const [sourceView, setSourceView] = useState<SourceRef | null>(null)

  const [showSettings, setShowSettings] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general')
  const [isDev, setIsDev] = useState(false)
  const [themeEditor, setThemeEditor] = useState<ThemeEditorStateV1>(() => defaultThemeEditorState())
  const [defaultSearchSort, setDefaultSearchSort] = useState<SearchSortOrder>(DEFAULT_SEARCH_SORT_ORDER)

  // Theme apply (system / dark / light)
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

  useEffect(() => { window.spool.getRuntimeInfo().then(info => setIsDev(info.isDev)).catch(() => {}) }, [])
  useEffect(() => { applyEditorTheme(themeEditor) }, [themeEditor])
  useEffect(() => { window.spool.getSearchSort().then(setDefaultSearchSort).catch(() => {}) }, [showSettings])

  // Debounced live search — feeds both home suggestions and results view
  useEffect(() => {
    if (!query.trim()) {
      setResults([])
      setHasSettledQuery(true)
      setHomeMode(true)
      return
    }
    setIsSearching(true)
    setHasSettledQuery(false)
    const handle = setTimeout(() => {
      window.spool.search(query, 50)
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => { setIsSearching(false); setHasSettledQuery(true) })
    }, 150)
    return () => clearTimeout(handle)
  }, [query])

  const handleQueryChange = useCallback((q: string) => {
    setQuery(q)
    if (!q.trim()) setHomeMode(true)
  }, [])

  const handleSubmit = useCallback(() => {
    if (query.trim()) {
      setSourceView(null)
      setHomeMode(false)
    }
  }, [query])

  const handleBack = useCallback(() => {
    setSourceView(null)
    setHomeMode(true)
    setQuery('')
  }, [])

  const openConnectors = () => { setSettingsTab('connectors'); setShowSettings(true) }
  const openSettings = () => { setSettingsTab('general'); setShowSettings(true) }

  const isHomeMode = homeMode

  return (
    <div className="flex h-screen w-screen flex-col bg-warm-bg text-warm-text dark:bg-dark-bg dark:text-dark-text">
      <div className="flex-1 overflow-hidden flex flex-col">
        {sourceView ? (
          <SourceCapturesView source={sourceView} onBack={handleBack} />
        ) : isHomeMode ? (
          <CapturesView
            query={query}
            onChange={handleQueryChange}
            onSubmit={handleSubmit}
            suggestions={results}
            isSearching={isSearching}
            hasSettledQuery={hasSettledQuery}
            onConnectClick={openConnectors}
            onOpenSource={setSourceView}
            isDev={isDev}
          />
        ) : (
          <>
            <div className="flex items-center gap-3 px-4 h-10 flex-none mt-2">
              <span className="text-base font-bold tracking-[-0.04em] flex-none select-none">
                S<span className="text-accent">.</span>
              </span>
              <SearchBar
                query={query}
                onChange={handleQueryChange}
                onSubmit={handleSubmit}
                onBack={handleBack}
                isSearching={isSearching}
                variant="compact"
              />
            </div>
            <div className="flex-1 min-h-0">
              <CaptureResults results={results} query={query} defaultSortOrder={defaultSearchSort} />
            </div>
          </>
        )}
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
          onOpenSource={(source) => {
            setShowSettings(false)
            setSourceView(source)
            setHomeMode(true)
            setQuery('')
          }}
        />
      )}
    </div>
  )
}

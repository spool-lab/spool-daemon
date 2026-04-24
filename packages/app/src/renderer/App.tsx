import { useEffect } from 'react'
import { CapturesView } from './components/CapturesView'
import StatusBar from './components/StatusBar'

export default function App() {
  useEffect(() => {
    // Apply theme class on mount and when system changes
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
    <div className="flex h-screen w-screen flex-col bg-white text-warm-text dark:bg-dark-bg dark:text-dark-text">
      <div className="flex-1 overflow-hidden">
        <CapturesView />
      </div>
      <StatusBar />
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'

interface Props {
  query: string
  onChange: (q: string) => void
  isSearching?: boolean
  variant?: 'home' | 'compact'
  placeholder?: string
}

export default function SearchBar({ query, onChange, isSearching = false, variant = 'compact', placeholder }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [showBusy, setShowBusy] = useState(false)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!isSearching) { setShowBusy(false); return }
    const t = setTimeout(() => setShowBusy(true), 120)
    return () => clearTimeout(t)
  }, [isSearching])

  const isHome = variant === 'home'

  return (
    <div className="flex items-center gap-2 w-full">
      <div className="relative flex-1 group">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-warm-faint dark:text-dark-muted">
          <svg
            width="16" height="16" viewBox="0 0 16 16" fill="none"
            className={`absolute inset-0 transition-opacity duration-150 ${showBusy ? 'opacity-0' : 'opacity-100'}`}
          >
            <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5"/>
            <path d="M11 11L13.5 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
          <svg
            className={`absolute inset-0 transition-opacity duration-150 ${showBusy ? 'opacity-100 animate-spin' : 'opacity-0'}`}
            width="16" height="16" viewBox="0 0 16 16" fill="none"
          >
            <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="30" strokeDashoffset="10"/>
          </svg>
        </div>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? 'Search captures…'}
          className={[
            'w-full rounded-full outline-none',
            'bg-warm-surface dark:bg-dark-surface',
            'border border-warm-border dark:border-dark-border',
            'placeholder:text-warm-faint dark:placeholder:text-dark-muted',
            'text-warm-text dark:text-dark-text',
            'focus:ring-0',
            'transition-[border-color,box-shadow,background-color] duration-150',
            isHome ? 'pl-10 pr-10 py-3 text-[15px] shadow-sm' : 'pl-9 pr-9 py-[7px] text-[13.5px]',
          ].join(' ')}
          autoComplete="off"
          spellCheck={false}
          data-testid="search-input"
        />
        {query && (
          <button
            onClick={() => onChange('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-warm-faint hover:text-warm-muted dark:text-dark-muted dark:hover:text-dark-text p-0.5"
            aria-label="Clear search"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M3 3L11 11M11 3L3 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </button>
        )}
      </div>
    </div>
  )
}

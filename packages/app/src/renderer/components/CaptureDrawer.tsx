import { useEffect, useState } from 'react'
import type { CaptureDetail } from '@spool-lab/daemon-core'
import { PlatformBadge } from './Badges.js'
import { getSessionSourceColor } from '../../shared/sessionSources.js'
import { formatRelativeDate } from '../../shared/formatDate.js'

interface Props {
  uuid: string | null
  onClose: () => void
}

const TRANSITION_MS = 200

export default function CaptureDrawer({ uuid, onClose }: Props) {
  const [activeUuid, setActiveUuid] = useState<string | null>(null)
  const [visible, setVisible] = useState(false)
  const [capture, setCapture] = useState<CaptureDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Drive enter / exit transitions from the prop.
  useEffect(() => {
    if (uuid) {
      setActiveUuid(uuid)
      // Two RAFs to ensure the element renders at translate-x-full first,
      // then transitions to 0 — otherwise React batches and we skip the animation.
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)))
      return () => cancelAnimationFrame(id)
    }
    setVisible(false)
    const t = setTimeout(() => {
      setActiveUuid(null)
      setCapture(null)
      setError(null)
    }, TRANSITION_MS)
    return () => clearTimeout(t)
  }, [uuid])

  // Fetch capture detail when activeUuid switches.
  useEffect(() => {
    if (!activeUuid) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setCapture(null)
    window.spool.getCapture(activeUuid)
      .then(c => {
        if (cancelled) return
        if (!c) setError('Capture not found.')
        else setCapture(c)
      })
      .catch(e => { if (!cancelled) setError(String(e?.message ?? e)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [activeUuid])

  // ESC closes — bound to activeUuid so it stays subscribed through the exit transition
  useEffect(() => {
    if (!activeUuid) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeUuid, onClose])

  if (!activeUuid) return null

  const openOriginal = () => {
    if (capture) window.spool.connectors.openExternal(capture.url)
  }

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end pointer-events-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`absolute inset-0 bg-black/30 dark:bg-black/50 transition-opacity ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ transitionDuration: `${TRANSITION_MS}ms` }}
        // mousedown (not click) so a text-selection drag inside the drawer that
        // ends on the backdrop doesn't close. Direct handler on the backdrop
        // div — the aside is a sibling and never bubbles here.
        onMouseDown={onClose}
      />
      <aside
        className={`relative h-full w-full max-w-[44rem] bg-warm-bg dark:bg-dark-bg
                    border-l border-warm-border dark:border-dark-border
                    shadow-2xl flex flex-col transform transition-transform ease-out
                    ${visible ? 'translate-x-0' : 'translate-x-full'}`}
        style={{ transitionDuration: `${TRANSITION_MS}ms` }}
      >
        <header className="flex items-center justify-between gap-3 px-5 h-12 border-b border-warm-border dark:border-dark-border flex-none">
          <span className="text-xs text-warm-muted dark:text-dark-muted">Capture detail</span>
          <div className="flex items-center gap-2">
            <button
              onClick={openOriginal}
              disabled={!capture}
              className="text-xs text-accent dark:text-accent-dark hover:underline disabled:opacity-40 disabled:no-underline"
            >
              Open original ↗
            </button>
            <button
              onClick={onClose}
              aria-label="Close"
              className="text-warm-muted dark:text-dark-muted hover:text-warm-text dark:hover:text-dark-text px-2 py-1 rounded text-sm"
            >
              ✕
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading && (
            <p className="text-xs text-warm-muted dark:text-dark-muted">Loading…</p>
          )}
          {error && (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          )}
          {capture && (
            <article>
              <h1 className="text-base font-semibold text-warm-text dark:text-dark-text leading-snug mb-3 select-text">
                {capture.title}
              </h1>

              <div className="flex items-center flex-wrap gap-2 mb-5 text-xs text-warm-muted dark:text-dark-muted">
                <PlatformBadge platform={capture.platform} color={getSessionSourceColor(capture.platform)} />
                {capture.author && <span>{capture.author}</span>}
                <span>·</span>
                <span>{formatRelativeDate(capture.capturedAt)}</span>
                {capture.connectorIds.length > 0 && (
                  <>
                    <span>·</span>
                    <span className="font-mono">{capture.connectorIds.join(', ')}</span>
                  </>
                )}
              </div>

              {capture.thumbnailUrl && (
                <img
                  src={capture.thumbnailUrl}
                  alt=""
                  className="rounded border border-warm-border dark:border-dark-border max-h-72 object-contain mb-5"
                />
              )}

              {capture.contentText
                ? (
                  <pre className="font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words
                                   text-warm-text dark:text-dark-text select-text">
                    {capture.contentText}
                  </pre>
                )
                : (
                  <p className="text-xs italic text-warm-faint dark:text-dark-faint">
                    This capture has no body text indexed. Use “Open original” to view it on the source.
                  </p>
                )
              }

              <p className="text-[10px] font-mono text-warm-faint dark:text-dark-faint mt-6 break-all">
                {capture.url}
              </p>
            </article>
          )}
        </div>
      </aside>
    </div>
  )
}

// Originally per-session-source helpers in Spool. In Daemon, sessions are
// gone — this file only provides per-platform color/label fallbacks for
// capture platforms so Badges and other shared visuals work uniformly.

const PLATFORM_META: Record<string, { label: string; shortLabel: string; color: string }> = {
  github:     { label: 'GitHub',       shortLabel: 'github',     color: '#555555' },
  twitter:    { label: 'X / Twitter',  shortLabel: 'twitter',    color: '#3A3A3A' },
  reddit:     { label: 'Reddit',       shortLabel: 'reddit',     color: '#FF4500' },
  hackernews: { label: 'Hacker News',  shortLabel: 'hn',         color: '#FF6600' },
  youtube:    { label: 'YouTube',      shortLabel: 'youtube',    color: '#B22222' },
  bilibili:   { label: 'Bilibili',     shortLabel: 'bilibili',   color: '#FB7299' },
  xiaohongshu:{ label: 'Xiaohongshu',  shortLabel: 'xhs',        color: '#FF2442' },
  typeless:   { label: 'Typeless',     shortLabel: 'typeless',   color: '#888888' },
}

export function getSessionSourceColor(source: string): string {
  return PLATFORM_META[source]?.color ?? '#888888'
}

export function getSessionSourceLabel(source: string): string {
  return PLATFORM_META[source]?.label ?? source
}

export function getSessionSourceShortLabel(source: string): string {
  return PLATFORM_META[source]?.shortLabel ?? source
}

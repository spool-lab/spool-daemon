import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type ThemeSource = 'system' | 'light' | 'dark'

interface UIConfigFile {
  themeSource?: unknown
}

export interface UIPreferences {
  themeSource: ThemeSource
}

let _userDataDir: string | null = null

export function initUIPreferences(userDataDir: string): void {
  _userDataDir = userDataDir
}

function configPath(): string {
  if (!_userDataDir) throw new Error('initUIPreferences(userDataDir) not called')
  return join(_userDataDir, 'ui.json')
}

function normalizeThemeSource(raw: unknown): ThemeSource {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system'
}

function readConfig(): UIConfigFile {
  try {
    const p = configPath()
    if (!existsSync(p)) return {}
    return JSON.parse(readFileSync(p, 'utf8')) as UIConfigFile
  } catch {
    return {}
  }
}

function writeConfig(config: UIConfigFile): void {
  if (!_userDataDir) throw new Error('initUIPreferences(userDataDir) not called')
  mkdirSync(_userDataDir, { recursive: true })
  writeFileSync(configPath(), JSON.stringify(config, null, 2), 'utf8')
}

export function loadUIPreferences(): UIPreferences {
  const config = readConfig()
  return {
    themeSource: normalizeThemeSource(config.themeSource),
  }
}

export function saveThemeSource(themeSource: ThemeSource): void {
  const config = readConfig()
  writeConfig({ ...config, themeSource })
}

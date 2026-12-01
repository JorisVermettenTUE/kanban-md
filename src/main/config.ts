// App-config per pc (userData/config.json): recente werkruimtes, vensterpositie en voorkeuren.
import { app } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import type { AppPrefs } from '@shared/types'

export interface AppConfig {
  recent: string[]
  last?: string
  bounds?: { width: number; height: number; x?: number; y?: number; maximized?: boolean }
  prefs?: Partial<AppPrefs>
  capture?: { workspace?: string; board?: string }
  trayHintShown?: boolean
}

export const DEFAULT_PREFS: AppPrefs = {
  captureHotkey: 'Ctrl+Alt+K',
  closeToTray: true,
  openAtLogin: false
}

const configPath = (): string => path.join(app.getPath('userData'), 'config.json')

export async function readConfig(): Promise<AppConfig> {
  try {
    return { recent: [], ...JSON.parse(await fs.readFile(configPath(), 'utf8')) }
  } catch {
    return { recent: [] }
  }
}

export async function writeConfig(cfg: AppConfig): Promise<void> {
  await fs.mkdir(path.dirname(configPath()), { recursive: true })
  await fs.writeFile(configPath(), JSON.stringify(cfg, null, 2))
}

export async function updateConfig(fn: (c: AppConfig) => void): Promise<AppConfig> {
  const c = await readConfig()
  fn(c)
  await writeConfig(c)
  return c
}

export async function readPrefs(): Promise<AppPrefs> {
  return { ...DEFAULT_PREFS, ...(await readConfig()).prefs }
}

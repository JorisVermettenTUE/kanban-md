// App-config per pc (userData/config.json): recente werkruimtes, vensterpositie en voorkeuren.
import { app } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import type { AppPrefs, PersonalSettings, TeamMember } from '@shared/types'
import type { PersonalStore } from './storage/workspace'

export interface AppConfig {
  recent: string[]
  last?: string
  bounds?: { width: number; height: number; x?: number; y?: number; maximized?: boolean }
  prefs?: Partial<AppPrefs>
  capture?: { workspace?: string; board?: string }
  trayHintShown?: boolean
  /** jouw instellingen (naam, thema, …) per gedeelde werkruimte, sleutel = pad van de map */
  personal?: Record<string, Partial<PersonalSettings>>
  /** jouw profiel (naam, rol, contactgegevens, kleur) voor alle organisaties */
  profile?: TeamMember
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

/** Windows-paden zijn niet hoofdlettergevoelig: één sleutel per map. */
const wsKey = (root: string): string => {
  const abs = path.resolve(root)
  return process.platform === 'win32' ? abs.toLowerCase() : abs
}

/** Persoonlijke instellingen bij gedeelde werkruimtes: op deze pc, niet in de gedeelde map. */
export const personalStore: PersonalStore = {
  async get(root) {
    return (await readConfig()).personal?.[wsKey(root)]
  },
  async set(root, values) {
    await updateConfig((c) => {
      c.personal = { ...c.personal, [wsKey(root)]: values }
    })
  },
  async profileName() {
    return (await readConfig()).profile?.name || undefined
  }
}

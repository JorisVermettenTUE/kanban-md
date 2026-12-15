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
  /** plek van het focus-widget op het scherm */
  focusWidgetPos?: { x: number; y: number }
  /** het voorbeeldbord is al een keer gemaakt (alleen in je allereerste organisatie) */
  sampleBoardDone?: boolean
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
  let text: string
  try {
    text = await fs.readFile(configPath(), 'utf8')
  } catch {
    return { recent: [] } // nog geen config (eerste start)
  }
  try {
    return { recent: [], ...JSON.parse(text) }
  } catch {
    // kapot bestand (bv. stroom uitgevallen tijdens schrijven): bewaren i.p.v. stil overschrijven
    await fs.copyFile(configPath(), configPath() + '.kapot').catch(() => undefined)
    return { recent: [] }
  }
}

let tmpSeq = 0
/** Veilig schrijven: eerst naar een tijdelijk bestand (eigen naam per keer), dan in één keer vervangen. */
export async function writeConfig(cfg: AppConfig): Promise<void> {
  await fs.mkdir(path.dirname(configPath()), { recursive: true })
  const tmp = `${configPath()}.${process.pid}.${++tmpSeq}.tmp`
  await fs.writeFile(tmp, JSON.stringify(cfg, null, 2))
  await fs.rename(tmp, configPath())
}

// wijzigingen één voor één, zodat twee gelijktijdige updates elkaar niet overschrijven
let queue: Promise<unknown> = Promise.resolve()
export function updateConfig(fn: (c: AppConfig) => void): Promise<AppConfig> {
  const run = queue.then(async () => {
    const c = await readConfig()
    fn(c)
    await writeConfig(c)
    return c
  })
  queue = run.catch(() => undefined)
  return run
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

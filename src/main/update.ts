// Kijkt bij het opstarten of er op GitHub een nieuwere versie van Kanban MD staat.
// Er wordt niets automatisch gedownload of geïnstalleerd: de app laat alleen een melding zien met een downloadknop.
import { app, net } from 'electron'

const LATEST = 'https://api.github.com/repos/JorisVermettenTUE/kanban-md/releases/latest'

export interface UpdateInfo {
  version: string
  url: string
}

/** Is versie `a` (bv. "v0.3.0") nieuwer dan `b` (bv. "0.2.0")? */
export function isNewer(a: string, b: string): boolean {
  const parse = (v: string): number[] => v.replace(/^v/i, '').split(/[.-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0)
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

let cached: Promise<UpdateInfo | null> | null = null

/** Eén keer per keer opstarten; bij geen internet of een fout gewoon niets melden. */
export function checkForUpdate(): Promise<UpdateInfo | null> {
  // niet tijdens ontwikkelen of geautomatiseerde tests
  if (!app.isPackaged || process.env['KANBAN_WORKSPACE']) return Promise.resolve(null)
  cached ??= (async () => {
    try {
      const res = await net.fetch(LATEST, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Kanban-MD' } })
      if (!res.ok) return null
      const data = (await res.json()) as { tag_name?: string; html_url?: string; draft?: boolean; prerelease?: boolean }
      if (!data.tag_name || data.draft || data.prerelease) return null
      if (!isNewer(data.tag_name, app.getVersion())) return null
      const url = data.html_url && /^https:\/\/github\.com\//.test(data.html_url) ? data.html_url : 'https://github.com/JorisVermettenTUE/kanban-md/releases/latest'
      return { version: data.tag_name.replace(/^v/i, ''), url }
    } catch {
      return null
    }
  })()
  return cached
}

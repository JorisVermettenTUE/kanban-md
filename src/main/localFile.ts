// Links in een kaart naar een bestand op deze pc (file:///C:/...). Documenten openen in hun eigen programma;
// al het andere (programma's, scripts, snelkoppelingen) wordt nooit gestart, alleen getoond in de verkenner.
import path from 'path'
import { fileURLToPath } from 'url'

/** Bestandstypen die met één klik mogen openen: documenten, tekst en afbeeldingen. */
const OPENABLE = new Set([
  '.pdf',
  '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.csv',
  '.odt', '.ods', '.odp', '.rtf',
  '.txt', '.md',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'
])

/** Waar Google Chrome op Windows meestal staat; de eerste die bestaat wordt gebruikt voor PDF's. */
export function chromeCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  const rel = path.join('Google', 'Chrome', 'Application', 'chrome.exe')
  return [env['PROGRAMFILES'], env['PROGRAMFILES(X86)'], env['LOCALAPPDATA']]
    .filter((d): d is string => !!d)
    .map((d) => path.join(d, rel))
}

/** PDF's openen in Google Chrome (als die er is), al het andere in het standaardprogramma. */
export function opensInChrome(file: string): boolean {
  return path.extname(file).toLowerCase() === '.pdf'
}

export type LocalFileAction = { kind: 'open' | 'reveal'; path: string } | { kind: 'invalid' }

/** Wat er moet gebeuren met een file:-link uit een kaart. Kijkt niet op schijf; dat doet de aanroeper. */
export function localFileAction(url: string): LocalFileAction {
  let file: string
  try {
    const u = new URL(url)
    if (u.protocol !== 'file:') return { kind: 'invalid' }
    // geen bestanden op een andere computer (\\server\...): alleen deze pc
    if (u.host && u.host.toLowerCase() !== 'localhost') return { kind: 'invalid' }
    file = fileURLToPath(u)
  } catch {
    return { kind: 'invalid' }
  }
  if (!path.isAbsolute(file)) return { kind: 'invalid' }
  return { kind: OPENABLE.has(path.extname(file).toLowerCase()) ? 'open' : 'reveal', path: file }
}

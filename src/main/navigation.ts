// Waar mag een venster van de app naartoe? Alleen de app zelf; webadressen gaan naar de gewone browser.
// Zonder deze grens kan bv. een losgelaten .html-bestand of een link in een kaart het venster (mét de
// toegang tot je bestanden via window.api) naar een andere pagina laten gaan.
import type { WebContents } from 'electron'
import { pathToFileURL } from 'url'

/** Het adres waar de app zelf vandaan komt: de dev-server tijdens het ontwikkelen, anders index.html. */
export function appUrl(devUrl: string | undefined, indexFile: string): string {
  return devUrl || pathToFileURL(indexFile).href
}

export type NavDecision = 'allow' | 'external' | 'block'

/**
 * Beslissing voor een navigatie binnen een venster van de app.
 * - zelfde app (dev-server: zelfde origin; gebouwde app: precies hetzelfde index.html) → toestaan
 * - http(s) → niet in het venster, wel in de browser openen
 * - al het andere (file:, javascript:, andere schema's) → tegenhouden
 */
export function navDecision(url: string, app: string): NavDecision {
  let u: URL
  let a: URL
  try {
    u = new URL(url)
    a = new URL(app)
  } catch {
    return 'block'
  }
  if (a.protocol === 'file:') {
    // Windows-paden zijn niet hoofdlettergevoelig, die van een Mac of Linux wel
    const norm = (p: string): string => (process.platform === 'win32' ? decodeURIComponent(p).toLowerCase() : decodeURIComponent(p))
    if (u.protocol === 'file:' && u.host === a.host && norm(u.pathname) === norm(a.pathname)) return 'allow'
  } else if (u.origin === a.origin) return 'allow'
  return /^https?:$/i.test(u.protocol) ? 'external' : 'block'
}

/** Navigatie en nieuwe vensters van een venster van de app afschermen. */
export function guardNavigation(wc: WebContents, app: string, openExternal: (url: string) => unknown): void {
  // een adres dat de browser niet kan openen, geeft geen onafgehandelde fout in het hoofdproces
  const open = (url: string): void => void Promise.resolve()
    .then(() => openExternal(url))
    .catch(() => undefined)
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) open(url)
    return { action: 'deny' }
  })
  wc.on('will-navigate', (e, url) => {
    const d = navDecision(url, app)
    if (d === 'allow') return
    e.preventDefault()
    if (d === 'external') open(url)
  })
  // ook een doorverwijzing mag het venster niet naar buiten brengen
  wc.on('will-redirect', (e, url) => {
    if (navDecision(url, app) !== 'allow') e.preventDefault()
  })
}

// De lijst met je organisaties (config.recent). Dit is niet alleen "recent geopend": de wisselaar,
// het startscherm, Mijn dag en Snel vastleggen gebruiken hem als je volledige lijst. Er gaat dus
// nooit stilletjes een organisatie af omdat je er een nieuwe bij opent.
import path from 'path'
import { promises as fs } from 'fs'

/** Zelfde map? Windows-paden zijn niet hoofdlettergevoelig. */
export function samePath(a: string, b: string): boolean {
  const norm = (p: string): string => {
    const abs = path.resolve(p)
    return process.platform === 'win32' ? abs.toLowerCase() : abs
  }
  return norm(a) === norm(b)
}

/**
 * Organisatie in de lijst zetten: een nieuwe komt onderaan, een bekende blijft op zijn plek (de volgorde
 * bepaal je zelf door te slepen op het startscherm). Zonder dubbele en zonder maximum.
 */
export function addRecent(list: string[], abs: string): string[] {
  const i = list.findIndex((r) => samePath(r, abs))
  if (i < 0) return [...list, abs]
  const next = [...list]
  next[i] = abs
  return next
}

/** Nieuwe volgorde van de organisaties; paden die niet (meer) in de lijst staan tellen niet mee. */
export function reorderRecent(list: string[], order: string[]): string[] {
  const picked = order.map((o) => list.find((r) => samePath(r, o))).filter((r): r is string => !!r)
  return [...new Set([...picked, ...list.filter((r) => !picked.includes(r))])]
}

/** Organisatie uit de lijst halen (ook als het pad anders geschreven is). */
export function removeRecent(list: string[], p: string): string[] {
  return list.filter((r) => !samePath(r, p))
}

/** Wat Windows en sync-diensten in een map zetten: telt niet als "er staat al iets in". */
const IGNORABLE = new Set(['desktop.ini', 'thumbs.db', '.ds_store', '.dropbox', '.dropbox.attr'])

/**
 * Wat staat er in een gekozen map? Een organisatie zelf (workspace.md), of mappen met organisaties erin
 * (bv. na opnieuw installeren kies je de map waar al je organisaties in staan), tot twee niveaus diep.
 */
export async function findOrganisations(dir: string): Promise<{ self: boolean; inside: string[]; otherFiles: boolean }> {
  const abs = path.resolve(dir)
  const isOrg = (p: string): Promise<boolean> => fs.access(path.join(p, 'workspace.md')).then(() => true, () => false)
  if (await isOrg(abs)) return { self: true, inside: [], otherFiles: false }
  const entries = await fs.readdir(abs, { withFileTypes: true }).catch(() => [])
  const inside: string[] = []
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.') || e.name.startsWith('$')) continue
    const sub = path.join(abs, e.name)
    if (await isOrg(sub)) {
      inside.push(sub)
      continue
    }
    for (const e2 of await fs.readdir(sub, { withFileTypes: true }).catch(() => [])) {
      if (e2.isDirectory() && !e2.name.startsWith('.') && (await isOrg(path.join(sub, e2.name)))) inside.push(path.join(sub, e2.name))
    }
  }
  inside.sort((a, b) => a.localeCompare(b, 'nl'))
  const otherFiles = entries.some((e) => !IGNORABLE.has(e.name.toLowerCase()) && !e.name.startsWith('~$') && !e.name.endsWith('.tmp'))
  return { self: false, inside, otherFiles }
}

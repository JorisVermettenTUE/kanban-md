// De lijst met je organisaties (config.recent). Dit is niet alleen "recent geopend": de wisselaar,
// het startscherm, Mijn dag en Snel vastleggen gebruiken hem als je volledige lijst. Er gaat dus
// nooit stilletjes een organisatie af omdat je er een nieuwe bij opent.
import path from 'path'

/** Zelfde map? Windows-paden zijn niet hoofdlettergevoelig. */
export function samePath(a: string, b: string): boolean {
  const norm = (p: string): string => {
    const abs = path.resolve(p)
    return process.platform === 'win32' ? abs.toLowerCase() : abs
  }
  return norm(a) === norm(b)
}

/** Geopende organisatie vooraan (laatst gebruikt bovenaan), zonder dubbele en zonder maximum. */
export function addRecent(list: string[], abs: string): string[] {
  return [abs, ...list.filter((r) => !samePath(r, abs))]
}

/** Organisatie uit de lijst halen (ook als het pad anders geschreven is). */
export function removeRecent(list: string[], p: string): string[] {
  return list.filter((r) => !samePath(r, p))
}

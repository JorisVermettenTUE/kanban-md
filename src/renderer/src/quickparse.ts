// Snelle notatie in de titel: !hoog, @naam, vandaag/morgen/overmorgen.
import type { Priority } from '@shared/types'

export function plusDays(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Snelkeuzes voor een deadline (kaartmenu en kaartvenster): label en aantal dagen vanaf vandaag. */
export const DUE_PRESETS = [
  ['Vandaag', 0],
  ['Morgen', 1],
  ['Over 1 week', 7]
] as const

const PRIO_WORDS: Record<string, Priority> = { laag: 'low', normaal: 'medium', hoog: 'high', urgent: 'urgent' }

/** "Rapport schrijven !hoog @Sanne morgen" → titel + prioriteit + persoon + deadline */
export function parseQuick(text: string, people: string[]): { title: string; priority?: Priority; assignee?: string; due?: string } {
  let title = text
  let priority: Priority | undefined
  let assignee: string | undefined
  let due: string | undefined
  title = title.replace(/(^|\s)!(laag|normaal|hoog|urgent)\b/gi, (_m, sp: string, w: string) => {
    priority = PRIO_WORDS[w.toLowerCase()]
    return sp
  })
  title = title.replace(/(^|\s)@([^\s@!]+)/g, (m, sp: string, n: string) => {
    const hit = people.find((p) => p.toLowerCase() === n.toLowerCase() || p.toLowerCase().startsWith(n.toLowerCase()))
    if (!hit) return m
    assignee = hit
    return sp
  })
  title = title.replace(/(^|\s)(vandaag|morgen|overmorgen)$/i, (_m, sp: string, w: string) => {
    due = plusDays({ vandaag: 0, morgen: 1, overmorgen: 2 }[w.toLowerCase() as 'vandaag'])
    return sp
  })
  return { title: title.replace(/\s+/g, ' ').trim(), priority, assignee, due }
}


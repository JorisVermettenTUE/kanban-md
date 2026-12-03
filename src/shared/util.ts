// Kleine helpers die zowel main als renderer gebruiken.
import type { BoardMeta, TeamMember } from './types'

export function slugify(input: string, fallback = 'item'): string {
  const s = input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return s || fallback
}

let lastId = ''
export function newId(): string {
  let id = ''
  do {
    id = Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5)
  } while (id === lastId)
  lastId = id
  return id
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function todayIso(): string {
  return isoDate(new Date())
}

/** Datum als YYYY-MM-DD in lokale (Nederlandse) tijd. Nooit toISOString() gebruiken: dat is UTC. */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** YYYY-MM-DD + n dagen (lokale tijd). */
export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return isoDate(d)
}

/** Vandaag + n dagen (lokale tijd). */
export function plusDays(n: number): string {
  return addDays(todayIso(), n)
}

export function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/** Positie tussen twee buren voor fractionele sortering. */
export function orderBetween(before?: number, after?: number): number {
  if (before === undefined && after === undefined) return 1000
  if (before === undefined) return (after as number) - 1000
  if (after === undefined) return before + 1000
  return (before + after) / 2
}

// ---------- Jouw profiel in het team ----------

/** Alleen de ingevulde velden van een profiel/teamlid (lege velden weg). */
export function cleanMember(p: TeamMember): TeamMember {
  const out: TeamMember = { name: p.name.trim() }
  for (const k of ['role', 'email', 'phone', 'notes', 'color', 'photo'] as const) {
    const v = p[k]?.trim()
    if (v) out[k] = v
  }
  return out
}

function sameMember(a: TeamMember, b: TeamMember): boolean {
  const x = cleanMember(a)
  const y = cleanMember(b)
  return (['name', 'role', 'email', 'phone', 'notes', 'color', 'photo'] as const).every((k) => x[k] === y[k])
}

/**
 * Bord met jou in het team, met de gegevens uit je profiel. Geeft hetzelfde object terug als er niets verandert.
 * `oldName`: je vorige naam (na hernoemen); die vermelding wordt vervangen.
 */
export function withMember(meta: BoardMeta, me: TeamMember, oldName?: string): BoardMeta {
  const entry = cleanMember(me)
  if (!entry.name) return meta
  let team = meta.team
  if (oldName && oldName !== entry.name && team.some((m) => m.name === oldName)) {
    team = team.some((m) => m.name === entry.name) ? team.filter((m) => m.name !== oldName) : team.map((m) => (m.name === oldName ? entry : m))
  }
  const i = team.findIndex((m) => m.name === entry.name)
  if (i < 0) team = [entry, ...team]
  else if (!sameMember(team[i], entry)) team = team.map((m, j) => (j === i ? entry : m))
  return team === meta.team ? meta : { ...meta, team }
}

// ---------- Mijn dag: planning per persoon ----------

interface Plannable {
  planned?: Record<string, string>
  planOrder?: Record<string, number>
}

/**
 * Jouw planning op een kaart. Een planning zonder naam (oude notatie `planned: <datum>`,
 * of gemaakt toen er nog geen naam was ingesteld) telt ook als die van jou.
 */
export function myPlan(card: Plannable, me: string): { date: string; order?: number } | undefined {
  const key = card.planned?.[me] !== undefined ? me : card.planned?.[''] !== undefined ? '' : null
  if (key === null) return undefined
  return { date: card.planned![key], order: card.planOrder?.[key] }
}

/** Kaart met jouw planning gezet (datum) of weggehaald (null); die van anderen blijft staan. */
export function withMyPlan<T extends Plannable>(card: T, me: string, date: string | null, order?: number): T {
  const planned = { ...card.planned }
  const planOrder = { ...card.planOrder }
  // een planning zonder naam wordt nu van jou
  delete planned['']
  delete planOrder['']
  if (date) {
    planned[me] = date
    if (order !== undefined) planOrder[me] = order
    else delete planOrder[me]
  } else {
    delete planned[me]
    delete planOrder[me]
  }
  return {
    ...card,
    planned: Object.keys(planned).length ? planned : undefined,
    planOrder: Object.keys(planOrder).length ? planOrder : undefined
  }
}

/** Toegestaan pad voor een profielfoto (map `photos/`, alleen .jpg). */
export const PHOTO_RE = /^photos\/[a-z0-9-]+\.jpg$/

export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return h > 0 ? `${h}u ${pad(m)}m` : `${m}m`
}

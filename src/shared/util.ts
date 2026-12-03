// Kleine helpers die zowel main als renderer gebruiken.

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
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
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

export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return h > 0 ? `${h}u ${pad(m)}m` : `${m}m`
}

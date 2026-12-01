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

export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return h > 0 ? `${h}u ${pad(m)}m` : `${m}m`
}

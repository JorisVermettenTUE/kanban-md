import { useMemo } from 'react'
import type { BoardData, Card, Sprint } from '@shared/types'
import { formatDuration, todayIso } from '@shared/util'
import { useStore } from '../store'
import { formatDate } from '../components/ui'

function doneAt(card: Card, doneCols: Set<string>): string | undefined {
  if (!doneCols.has(card.column)) return undefined
  // laatste keer dat de kaart in een done-kolom kwam
  for (let i = card.history.length - 1; i >= 0; i--) {
    if (doneCols.has(card.history[i].column) && (i === 0 || !doneCols.has(card.history[i - 1].column))) return card.history[i].at
  }
  return card.updated
}

export function StatsView(): JSX.Element {
  const board = useStore((s) => s.board)!
  const meta = board.meta
  const doneCols = useMemo(() => new Set(meta.columns.filter((c) => c.done).map((c) => c.id)), [meta.columns])
  const cards = board.cards

  const perColumn = meta.columns.map((c) => ({ ...c, n: cards.filter((x) => x.column === c.id).length }))
  const maxCol = Math.max(1, ...perColumn.map((c) => c.n))
  const perLabel = meta.labels.map((l) => ({ ...l, n: cards.filter((x) => x.labels.includes(l.id)).length })).filter((l) => l.n > 0)
  const maxLabel = Math.max(1, ...perLabel.map((l) => l.n))
  const today = todayIso()
  const overdue = cards.filter((c) => c.due && c.due < today && !doneCols.has(c.column)).length
  const done = cards.filter((c) => doneCols.has(c.column))

  const cycleTimes = done
    .map((c) => {
      const end = doneAt(c, doneCols)
      return end ? Date.parse(end) - Date.parse(c.created) : NaN
    })
    .filter((x) => Number.isFinite(x) && x >= 0)
  const avgCycle = cycleTimes.length ? cycleTimes.reduce((a, b) => a + b, 0) / cycleTimes.length : 0

  // tijd per kolom (gemiddeld) uit de geschiedenis
  const timeInCol = new Map<string, number[]>()
  for (const c of [...cards, ...board.archived]) {
    c.history.forEach((h, i) => {
      const end = c.history[i + 1]?.at ?? (doneCols.has(h.column) ? undefined : new Date().toISOString())
      if (!end) return
      const ms = Date.parse(end) - Date.parse(h.at)
      if (ms >= 0) timeInCol.set(h.column, [...(timeInCol.get(h.column) ?? []), ms])
    })
  }

  // doorvoer per week (laatste 8 weken)
  const weeks: { label: string; n: number }[] = []
  for (let w = 7; w >= 0; w--) {
    const end = new Date(Date.now() - w * 7 * 864e5)
    const start = new Date(end.getTime() - 7 * 864e5)
    const n = [...done, ...board.archived.filter((c) => doneCols.has(c.column))].filter((c) => {
      const at = doneAt(c, doneCols)
      return at && Date.parse(at) > start.getTime() && Date.parse(at) <= end.getTime()
    }).length
    weeks.push({ label: end.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }), n })
  }
  const maxWeek = Math.max(1, ...weeks.map((w) => w.n))

  const totalTime = [...cards, ...board.archived].reduce((s, c) => s + c.timeLog.reduce((t, e) => t + Date.parse(e.end) - Date.parse(e.start), 0), 0)
  const activeSprint = meta.settings.sprintsEnabled ? board.sprints.find((s) => s.status === 'active') : undefined

  return (
    <div className="stats-view">
      <div className="kpis">
        <Kpi label="Open kaarten" value={cards.length - done.length} />
        <Kpi label="Afgerond" value={done.length} />
        <Kpi label="Verlopen" value={overdue} danger={overdue > 0} />
        <Kpi label="Gem. doorlooptijd" value={avgCycle ? formatDuration(avgCycle).replace(/^(\d+)u.*/, (m, h) => (Number(h) > 48 ? `${Math.round(Number(h) / 24)} dagen` : m)) : '–'} />
        <Kpi label="Gearchiveerd" value={board.archived.length} />
        <Kpi label="Geregistreerde tijd" value={totalTime ? formatDuration(totalTime) : '–'} />
      </div>

      {activeSprint && <Burndown board={board} sprint={activeSprint} doneCols={doneCols} />}

      <div className="stats-grid">
        <div className="panel">
          <h3>Kaarten per kolom</h3>
          {perColumn.map((c) => (
            <div key={c.id} className="hbar">
              <span className="hbar-label">{c.name}</span>
              <div className="hbar-track">
                <div style={{ width: `${(c.n / maxCol) * 100}%`, background: c.color ?? 'var(--accent)' }} />
              </div>
              <span className="hbar-val">{c.n}{c.wipLimit !== undefined ? ` / ${c.wipLimit}` : ''}</span>
            </div>
          ))}
        </div>
        <div className="panel">
          <h3>Gemiddelde tijd per kolom</h3>
          {meta.columns.map((c) => {
            const list = timeInCol.get(c.id) ?? []
            const avg = list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0
            return (
              <div key={c.id} className="hbar">
                <span className="hbar-label">{c.name}</span>
                <span className="hbar-val wide">{avg ? formatDuration(avg) : '–'}</span>
              </div>
            )
          })}
        </div>
        <div className="panel">
          <h3>Afgerond per week</h3>
          <div className="vbars">
            {weeks.map((w) => (
              <div key={w.label} className="vbar" title={`${w.n} afgerond (week t/m ${w.label})`}>
                <div className="vbar-fill" style={{ height: `${(w.n / maxWeek) * 100}%` }} />
                <span className="vbar-val">{w.n || ''}</span>
                <span className="vbar-label">{w.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <h3>Labels</h3>
          {perLabel.length === 0 && <p className="muted small">Nog geen labels gebruikt.</p>}
          {perLabel.map((l) => (
            <div key={l.id} className="hbar">
              <span className="hbar-label">{l.name}</span>
              <div className="hbar-track">
                <div style={{ width: `${(l.n / maxLabel) * 100}%`, background: l.color }} />
              </div>
              <span className="hbar-val">{l.n}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Kpi(props: { label: string; value: string | number; danger?: boolean }): JSX.Element {
  return (
    <div className={`kpi ${props.danger ? 'danger' : ''}`}>
      <div className="kpi-val">{props.value}</div>
      <div className="kpi-label">{props.label}</div>
    </div>
  )
}

function Burndown(props: { board: BoardData; sprint: Sprint; doneCols: Set<string> }): JSX.Element {
  const { board, sprint, doneCols } = props
  const usePoints = board.meta.settings.storyPoints
  const list = board.cards.filter((c) => c.sprint === sprint.slug)
  const weight = (c: Card): number => (usePoints ? c.points ?? 0 : 1)
  const total = list.reduce((s, c) => s + weight(c), 0)
  const start = sprint.start ?? todayIso()
  const end = sprint.end ?? todayIso()
  const days: string[] = []
  for (let d = new Date(start + 'T00:00:00'); d.toISOString().slice(0, 10) <= end && days.length < 120; d.setDate(d.getDate() + 1))
    days.push(d.toISOString().slice(0, 10))
  if (days.length < 2) return <></>
  const today = todayIso()
  const remaining = days.map((day) => {
    if (day > today) return null
    const doneBy = list.filter((c) => {
      const at = doneAt(c, doneCols)
      return at && at.slice(0, 10) <= day
    })
    return total - doneBy.reduce((s, c) => s + weight(c), 0)
  })
  const W = 640
  const H = 200
  const pad = 30
  const x = (i: number): number => pad + (i / (days.length - 1)) * (W - pad * 2)
  const y = (v: number): number => H - pad - (v / Math.max(1, total)) * (H - pad * 2)
  const actual = remaining
    .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
    .filter(Boolean)
    .join(' ')
  return (
    <div className="panel">
      <h3>
        Burndown — {sprint.name} <span className="muted small">({formatDate(start)} – {formatDate(end)}, {usePoints ? 'punten' : 'kaarten'})</span>
      </h3>
      <svg viewBox={`0 0 ${W} ${H}`} className="burndown">
        <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} className="axis" />
        <line x1={pad} y1={pad} x2={pad} y2={H - pad} className="axis" />
        <line x1={x(0)} y1={y(total)} x2={x(days.length - 1)} y2={y(0)} className="ideal" />
        <polyline points={actual} className="actual" />
        <text x={pad - 6} y={y(total) + 4} className="tick" textAnchor="end">{total}</text>
        <text x={pad - 6} y={y(0) + 4} className="tick" textAnchor="end">0</text>
        <text x={x(0)} y={H - 10} className="tick">{formatDate(start)}</text>
        <text x={x(days.length - 1)} y={H - 10} className="tick" textAnchor="end">{formatDate(end)}</text>
      </svg>
    </div>
  )
}

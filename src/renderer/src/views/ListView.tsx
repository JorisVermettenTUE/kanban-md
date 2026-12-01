import { useMemo, useState } from 'react'
import type { Card } from '@shared/types'
import { PRIORITIES } from '@shared/types'
import { checklistStats } from '@shared/body'
import { useStore } from '../store'
import { dueState, visibleCards } from '../filter'
import { Avatar, formatDate, PRIORITY_META, textColorFor } from '../components/ui'

type SortKey = 'title' | 'column' | 'priority' | 'due' | 'assignee' | 'updated' | 'points' | string

export function ListView(): JSX.Element {
  const board = useStore((s) => s.board)!
  const filter = useStore((s) => s.filter)
  const sprintFilter = useStore((s) => s.sprintFilter)
  const openCard = useStore((s) => s.openCard)
  const updateCards = useStore((s) => s.updateCards)
  const meta = board.meta
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'column', dir: 1 })
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const cards = useMemo(() => {
    const list = visibleCards(board, filter, sprintFilter)
    const colIndex = (c: Card): number => meta.columns.findIndex((x) => x.id === c.column)
    const val = (c: Card): string | number => {
      switch (sort.key) {
        case 'title': return c.title.toLowerCase()
        case 'column': return colIndex(c) * 1e9 + c.order
        case 'priority': return PRIORITIES.indexOf(c.priority ?? ('' as never))
        case 'due': return c.due ?? '9999'
        case 'assignee': return (c.assignee ?? '~').toLowerCase()
        case 'updated': return c.updated
        case 'points': return c.points ?? -1
        default: return String(c.fields[sort.key] ?? '')
      }
    }
    return [...list].sort((a, b) => (val(a) < val(b) ? -sort.dir : val(a) > val(b) ? sort.dir : 0))
  }, [board, filter, sprintFilter, sort, meta.columns])

  const th = (key: SortKey, label: string): JSX.Element => (
    <th onClick={() => setSort({ key, dir: sort.key === key ? (-sort.dir as 1 | -1) : 1 })} className={sort.key === key ? 'sorted' : ''}>
      {label} {sort.key === key ? (sort.dir === 1 ? '▲' : '▼') : ''}
    </th>
  )

  const selCards = cards.filter((c) => selected.has(c.id))
  const bulk = (fn: (c: Card) => Card, label: string): void => {
    void updateCards(selCards.map(fn), label)
    setSelected(new Set())
  }

  return (
    <div className="list-view">
      {selected.size > 0 && (
        <div className="bulk-bar">
          <strong>{selected.size} geselecteerd</strong>
          <select className="select small" value="" onChange={(e) => e.target.value && bulk((c) => ({ ...c, column: e.target.value }), 'verplaatsen')}>
            <option value="">Verplaats naar…</option>
            {meta.columns.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select className="select small" value="" onChange={(e) => e.target.value && bulk((c) => ({ ...c, priority: e.target.value === '-' ? undefined : (e.target.value as Card['priority']) }), 'prioriteit')}>
            <option value="">Prioriteit…</option>
            <option value="-">Geen</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>{PRIORITY_META[p].label}</option>
            ))}
          </select>
          <select className="select small" value="" onChange={(e) => e.target.value && bulk((c) => ({ ...c, labels: c.labels.includes(e.target.value) ? c.labels : [...c.labels, e.target.value] }), 'labels')}>
            <option value="">Label toevoegen…</option>
            {meta.labels.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <button className="btn small" onClick={() => bulk((c) => ({ ...c, archived: true }), 'archiveren')}>🗄 Archiveren</button>
          <button className="btn small" onClick={() => setSelected(new Set())}>Deselecteren</button>
        </div>
      )}
      <table className="table">
        <thead>
          <tr>
            <th className="check">
              <input
                type="checkbox"
                checked={cards.length > 0 && selected.size === cards.length}
                onChange={(e) => setSelected(e.target.checked ? new Set(cards.map((c) => c.id)) : new Set())}
              />
            </th>
            {th('title', 'Titel')}
            {th('column', 'Kolom')}
            <th>Labels</th>
            {th('priority', 'Prioriteit')}
            {th('due', 'Deadline')}
            {th('assignee', 'Persoon')}
            {meta.settings.storyPoints && th('points', 'Punten')}
            <th>Checklist</th>
            {meta.fields.map((f) => th(f.id, f.name))}
            {th('updated', 'Bijgewerkt')}
          </tr>
        </thead>
        <tbody>
          {cards.map((c) => {
            const col = meta.columns.find((x) => x.id === c.column)
            const cl = checklistStats(c.body)
            return (
              <tr
                key={c.id}
                onClick={() => openCard(c.id)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  useStore.getState().openCardMenu(c.id, e.clientX, e.clientY)
                }}
                className={selected.has(c.id) ? 'selected' : ''}
              >
                <td className="check" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selected.has(c.id)}
                    onChange={(e) => {
                      const s = new Set(selected)
                      if (e.target.checked) s.add(c.id)
                      else s.delete(c.id)
                      setSelected(s)
                    }}
                  />
                </td>
                <td className="title-cell">{c.title}</td>
                <td>
                  <span className="col-dot" style={{ background: col?.color ?? 'var(--muted)' }} /> {col?.name}
                </td>
                <td>
                  {c.labels.map((id) => {
                    const l = meta.labels.find((x) => x.id === id)
                    return (
                      <span key={id} className="label" style={{ background: l?.color, color: textColorFor(l?.color ?? '#888') }}>
                        {l?.name ?? id}
                      </span>
                    )
                  })}
                </td>
                <td style={{ color: c.priority ? PRIORITY_META[c.priority].color : undefined }}>
                  {c.priority ? `${PRIORITY_META[c.priority].icon} ${PRIORITY_META[c.priority].label}` : ''}
                </td>
                <td className={`due ${dueState(c.due, !!col?.done) ?? ''}`}>{formatDate(c.due)}</td>
                <td>{c.assignee && <><Avatar name={c.assignee} size={18} /> {c.assignee}</>}</td>
                {meta.settings.storyPoints && <td>{c.points ?? ''}</td>}
                <td>{cl.total ? `${cl.done}/${cl.total}` : ''}</td>
                {meta.fields.map((f) => (
                  <td key={f.id}>{f.type === 'checkbox' ? (c.fields[f.id] ? '✓' : '') : String(c.fields[f.id] ?? '')}</td>
                ))}
                <td className="muted small">{new Date(c.updated).toLocaleDateString('nl-NL')}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {cards.length === 0 && <div className="empty-state">Geen kaarten die aan het filter voldoen.</div>}
    </div>
  )
}

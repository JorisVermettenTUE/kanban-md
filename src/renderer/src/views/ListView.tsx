import { useMemo, useState } from 'react'
import type { Card } from '@shared/types'
import { PRIORITIES } from '@shared/types'
import { checklistStats } from '@shared/body'
import { useStore } from '../store'
import { dueState, visibleCards } from '../filter'
import { Avatar, formatDate, PRIORITY_META, textColorFor } from '../components/ui'
import { familyColor } from '../components/CardTile'

type SortKey = 'title' | 'column' | 'priority' | 'due' | 'assignee' | 'updated'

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
      }
    }
    const sorted = [...list].sort((a, b) => (val(a) < val(b) ? -sort.dir : val(a) > val(b) ? sort.dir : 0))
    // Subtaken direct onder hun hoofdtaak (binnen een familie blijft de sortering gelden).
    // Staat de hoofdtaak niet in de lijst (filter), dan blijft de subtaak op zijn eigen plek.
    const visible = new Set(sorted.map((c) => c.id))
    const kids = new Map<string, Card[]>()
    for (const c of sorted) if (c.parent && visible.has(c.parent)) kids.set(c.parent, [...(kids.get(c.parent) ?? []), c])
    const out: { card: Card; depth: number }[] = []
    const seen = new Set<string>()
    const add = (c: Card, depth: number): void => {
      if (seen.has(c.id)) return
      seen.add(c.id)
      out.push({ card: c, depth })
      for (const k of kids.get(c.id) ?? []) add(k, depth + 1)
    }
    for (const c of sorted) if (!c.parent || !visible.has(c.parent)) add(c, 0)
    for (const c of sorted) add(c, 0) // vangnet voor een kring van hoofdtaken
    return out
  }, [board, filter, sprintFilter, sort, meta.columns])

  const th = (key: SortKey, label: string): JSX.Element => (
    <th onClick={() => setSort({ key, dir: sort.key === key ? (-sort.dir as 1 | -1) : 1 })} className={sort.key === key ? 'sorted' : ''}>
      {label} {sort.key === key ? (sort.dir === 1 ? '▲' : '▼') : ''}
    </th>
  )

  const list = cards.map((r) => r.card)
  const selCards = list.filter((c) => selected.has(c.id))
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
                checked={list.length > 0 && selected.size === list.length}
                onChange={(e) => setSelected(e.target.checked ? new Set(list.map((c) => c.id)) : new Set())}
              />
            </th>
            {th('title', 'Titel')}
            {th('column', 'Kolom')}
            <th>Labels</th>
            {th('priority', 'Prioriteit')}
            {th('due', 'Deadline')}
            {th('assignee', 'Persoon')}
            <th>Checklist</th>
            {th('updated', 'Bijgewerkt')}
          </tr>
        </thead>
        <tbody>
          {cards.map(({ card: c, depth }) => {
            const col = meta.columns.find((x) => x.id === c.column)
            const cl = checklistStats(c.body)
            const subCount = board.cards.filter((k) => k.parent === c.id).length
            const parent = c.parent ? board.cards.find((k) => k.id === c.parent) : undefined
            const familyId = parent ? parent.id : subCount ? c.id : undefined
            return (
              <tr
                key={c.id}
                onClick={(e) => (e.ctrlKey || e.metaKey ? void useStore.getState().toggleMyDay(c.id) : openCard(c.id))}
                onContextMenu={(e) => {
                  e.preventDefault()
                  useStore.getState().openCardMenu(c.id, e.clientX, e.clientY)
                }}
                className={`${selected.has(c.id) ? 'selected' : ''} ${familyId ? 'in-family' : ''} ${depth ? 'is-sub' : ''}`}
                style={familyId ? { ['--family' as string]: familyColor(familyId) } : undefined}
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
                <td className="title-cell">
                  <span className="list-title" style={depth ? { paddingLeft: depth * 18 } : undefined}>
                    {depth > 0 && <span className="list-sub-arrow">↳</span>}
                    {c.title}
                    {subCount > 0 && (
                      <span className="badge list-sub-count" title={`${subCount} ${subCount === 1 ? 'subtaak' : 'subtaken'}`}>
                        ⑂ {subCount}
                      </span>
                    )}
                  </span>
                  {depth === 0 && c.parent && (
                    <div className="muted small list-parent">↳ subtaak van {parent ? parent.title : 'een verwijderde of gearchiveerde kaart'}</div>
                  )}
                </td>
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
                <td>{cl.total ? `${cl.done}/${cl.total}` : ''}</td>
                <td className="muted small">{formatDate(c.updated)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {list.length === 0 && <div className="empty-state">Geen kaarten die aan het filter voldoen.</div>}
    </div>
  )
}

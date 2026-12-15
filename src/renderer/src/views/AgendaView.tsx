import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AgendaResult, MyDayItem } from '@shared/types'
import { plusDays as plus, todayIso } from '@shared/util'
import { useStore } from '../store'
import { OrgBadge } from '../components/OrgSwitcher'
import { FilterDropdown } from '../components/Toolbar'
import { countdown, DateBlock, KIND_META } from './DeadlinesView'

/** Borden waarvan je de kaartdeadlines in de agenda wilt zien (per pc onthouden). Standaard: geen. */
const PREF = 'agenda:cardBoards'
function readOn(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(PREF) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

/** Agenda: alle deadlines en afspraken van al je borden en organisaties; kaartdeadlines per bord aan te zetten. */
export function AgendaView(): JSX.Element {
  const openItem = useStore((s) => s.openItem)
  const [data, setData] = useState<AgendaResult | null>(null)
  const [cardsOn, setCardsOn] = useState<Set<string>>(readOn)

  const load = useCallback(async () => setData(await window.api.agenda.collect()), [])
  useEffect(() => {
    void load()
    return window.api.onChange(() => void load())
  }, [load])

  const save = (n: Set<string>): void => {
    setCardsOn(n)
    try {
      localStorage.setItem(PREF, JSON.stringify([...n]))
    } catch {
      /* negeren */
    }
  }
  const toggle = (key: string): void => {
    const n = new Set(cardsOn)
    if (n.has(key)) n.delete(key)
    else n.add(key)
    save(n)
  }

  const boards = data?.boards ?? []
  const multiOrg = new Set(boards.map((b) => b.wsPath)).size > 1
  const orgs = useMemo(() => {
    const m = new Map<string, { org: (typeof boards)[number]['org']; boards: typeof boards }>()
    for (const b of boards) {
      if (!m.has(b.wsPath)) m.set(b.wsPath, { org: b.org, boards: [] })
      m.get(b.wsPath)!.boards.push(b)
    }
    return [...m.entries()]
  }, [boards])
  const onCount = boards.filter((b) => cardsOn.has(b.key)).length

  const today = todayIso()
  const items = (data?.items ?? []).filter((i) => i.kind === 'event' || cardsOn.has(`${i.wsPath}|${i.board.slug}`))
  const end = (i: MyDayItem): string => (i.endDate && i.endDate > i.date! ? i.endDate : i.date!)
  const groups: { key: string; title: string; items: MyDayItem[] }[] = [
    { key: 'overdue', title: 'Verlopen', items: items.filter((i) => end(i) < today) },
    { key: 'today', title: 'Vandaag / nu bezig', items: items.filter((i) => i.date! <= today && end(i) >= today) },
    { key: 'week', title: 'Komende 7 dagen', items: items.filter((i) => i.date! > today && i.date! <= plus(7)) },
    { key: 'month', title: 'Komende maand', items: items.filter((i) => i.date! > plus(7) && i.date! <= plus(31)) },
    { key: 'later', title: 'Later', items: items.filter((i) => i.date! > plus(31)) }
  ]

  const row = (i: MyDayItem): JSX.Element => {
    const cd = countdown(i.date!, i.endDate, false)
    const color = i.kind === 'card' ? i.column?.color ?? '#8b93a7' : KIND_META[i.eventKind ?? 'event'].color
    return (
      <div key={i.key} className={`dl-item ${i.kind === 'card' ? 'is-card' : ''}`} style={{ ['--ev' as string]: color }} onClick={() => void openItem(i)}>
        <DateBlock d={new Date(i.date + 'T00:00:00')} />
        <div className="dl-main">
          <div className="dl-title">{i.title}</div>
          <div className="dl-meta">
            <span className="dl-kind">
              {i.kind === 'card' ? '🃏 Kaartdeadline' : `${KIND_META[i.eventKind ?? 'event'].icon} ${KIND_META[i.eventKind ?? 'event'].label}`}
            </span>
            <span className={`dl-countdown ${cd.cls}`}>{cd.text}</span>
            {i.time && <span>🕑 {i.time}</span>}
            {multiOrg && (
              <span className="myday-org">
                <OrgBadge name={i.org.name} color={i.org.color} icon={i.org.icon} shared={i.org.shared} size={16} /> {i.org.name}
              </span>
            )}
            <span>
              {i.board.icon ?? '▤'} {i.board.title}
            </span>
            {i.kind === 'card' && i.column && <span>in {i.column.name}</span>}
            {i.assignee && <span>@{i.assignee}</span>}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="deadlines-view agenda-view">
      <div className="deadlines-top">
        <h2>📅 Agenda</h2>
        <span className="spacer" />
        {boards.length > 0 && (
          <FilterDropdown label="🃏 Kaartdeadlines" count={onCount || undefined} valueLabel={`${onCount} van ${boards.length} borden`}>
            <div className="agenda-boards">
              <div className="row small agenda-boards-head">
                <span className="muted">Per bord aan of uit</span>
                <span className="spacer" />
                <button className="link-btn small" onClick={() => save(new Set(boards.map((b) => b.key)))}>
                  alles aan
                </button>
                <button className="link-btn small" onClick={() => save(new Set())}>
                  alles uit
                </button>
              </div>
              {orgs.map(([path, o]) => (
                <div key={path} className="agenda-org">
                  {multiOrg && (
                    <div className="agenda-org-name">
                      <OrgBadge name={o.org.name} color={o.org.color} icon={o.org.icon} shared={o.org.shared} size={16} /> {o.org.name}
                    </div>
                  )}
                  {o.boards.map((b) => (
                    <label key={b.key} className="fdrop-item">
                      <input type="checkbox" checked={cardsOn.has(b.key)} onChange={() => toggle(b.key)} />
                      <span>
                        {b.icon ?? '▤'} {b.title}
                      </span>
                      <span className="spacer" />
                      <span className="count" title="Open kaarten met een deadline">
                        {b.cardDeadlines}
                      </span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </FilterDropdown>
        )}
      </div>
      <p className="muted small">
        Deadlines en afspraken van al je borden{multiOrg ? ' en organisaties' : ''}. Kaarten met een deadline zet je per bord aan via{' '}
        <b>🃏 Kaartdeadlines</b>.
      </p>

      {data && items.length === 0 && (
        <div className="dl-empty">
          <p>Geen deadlines of afspraken.</p>
          <p className="muted small">Voeg ze toe in de tab ⏰ Deadlines van een bord, of zet hierboven kaartdeadlines aan.</p>
        </div>
      )}

      {groups
        .filter((gr) => gr.items.length)
        .map((gr) => (
          <section key={gr.key} className={`dl-group ${gr.key}`}>
            <h3>
              {gr.title} <span className="count">{gr.items.length}</span>
            </h3>
            {gr.items.map(row)}
          </section>
        ))}
    </div>
  )
}

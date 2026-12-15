import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AgendaResult, MyDayItem } from '@shared/types'
import { isoDate as iso, todayIso } from '@shared/util'
import { useStore } from '../store'
import { OrgBadge } from '../components/OrgSwitcher'
import { FilterDropdown } from '../components/Toolbar'
import { PRIORITY_META, Switch } from '../components/ui'
import { KIND_META } from './DeadlinesView'

const DAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

/** Borden waarvan je de kaartdeadlines in de agenda wilt zien (per pc onthouden). Standaard: geen. */
const PREF = 'agenda:cardBoards'
function readOn(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(PREF) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}
function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) !== '0'
  } catch {
    return true
  }
}

/**
 * Agenda: een maandkalender zoals de Kalender-tab van een bord, maar met de deadlines, gebeurtenissen en afspraken
 * van al je borden en organisaties. Kaartdeadlines zet je per bord aan.
 */
export function AgendaView(): JSX.Element {
  const openItem = useStore((s) => s.openItem)
  const [data, setData] = useState<AgendaResult | null>(null)
  const [cardsOn, setCardsOn] = useState<Set<string>>(readOn)
  const [showEvents, setShowEvents] = useState(() => readFlag('agenda:events'))
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })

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
  const toggleEvents = (): void => {
    try {
      localStorage.setItem('agenda:events', showEvents ? '0' : '1')
    } catch {
      /* negeren */
    }
    setShowEvents(!showEvents)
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

  // per dag: afspraken (ook over meerdere dagen) en kaarten
  const { eventsByDay, cardsByDay } = useMemo(() => {
    const ev = new Map<string, MyDayItem[]>()
    const cd = new Map<string, MyDayItem[]>()
    for (const i of data?.items ?? []) {
      if (!i.date) continue
      if (i.kind === 'card') {
        if (cardsOn.has(`${i.wsPath}|${i.board.slug}`)) cd.set(i.date, [...(cd.get(i.date) ?? []), i])
        continue
      }
      const end = i.endDate && i.endDate > i.date ? i.endDate : i.date
      for (let d = new Date(i.date + 'T00:00:00'), n = 0; iso(d) <= end && n < 62; d.setDate(d.getDate() + 1), n++)
        ev.set(iso(d), [...(ev.get(iso(d)) ?? []), i])
    }
    for (const list of ev.values()) list.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''))
    return { eventsByDay: ev, cardsByDay: cd }
  }, [data, cardsOn])

  const start = new Date(month)
  start.setDate(1 - ((month.getDay() + 6) % 7))
  const days: Date[] = []
  for (let i = 0; i < 42; i++) days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  const today = todayIso()

  const where = (i: MyDayItem): string => `${multiOrg ? i.org.name + ' › ' : ''}${i.board.title}`

  return (
    <div className="calendar-view agenda-view">
      <div className="calendar">
        <div className="cal-head">
          <button className="btn small" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
            ‹
          </button>
          <h2>📅 {month.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })}</h2>
          <button className="btn small" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
            ›
          </button>
          <button className="btn small" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
            Vandaag
          </button>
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
          <Switch on={showEvents} onChange={toggleEvents} label="Deadlines & afspraken" title="Deadlines, gebeurtenissen en afspraken van al je borden tonen of verbergen" />
        </div>
        <div className="cal-grid">
          {DAYS.map((d) => (
            <div key={d} className="cal-dow">
              {d}
            </div>
          ))}
          {days.map((d) => {
            const key = iso(d)
            const cards = cardsByDay.get(key) ?? []
            return (
              <div key={key} className={`cal-day ${d.getMonth() !== month.getMonth() ? 'other' : ''} ${key === today ? 'today' : ''}`}>
                <div className="cal-num">{d.getDate()}</div>
                {(showEvents ? eventsByDay.get(key) ?? [] : []).map((ev) => {
                  const meta = KIND_META[ev.eventKind ?? 'event']
                  return (
                    <div
                      key={ev.key}
                      className={`cal-event ${ev.done ? 'done' : ''}`}
                      style={{ ['--ev' as string]: ev.color || meta.color }}
                      onClick={() => void openItem(ev)}
                      title={`${meta.label}: ${ev.title}${ev.time ? ' · ' + ev.time : ''}\n${where(ev)}`}
                    >
                      {meta.icon} {ev.time ? ev.time + ' ' : ''}
                      {ev.title}
                    </div>
                  )
                })}
                {cards.slice(0, 4).map((c) => (
                  <div
                    key={c.key}
                    className={`cal-card ${c.done ? 'done' : ''}`}
                    onClick={() => void openItem(c)}
                    style={{ borderLeftColor: multiOrg ? c.org.color : c.priority ? PRIORITY_META[c.priority].color : c.column?.color ?? 'var(--border)' }}
                    title={`${c.title}\n${where(c)}${c.column ? ' · ' + c.column.name : ''}`}
                  >
                    {c.title}
                  </div>
                ))}
                {cards.length > 4 && <div className="muted small">+{cards.length - 4} meer</div>}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

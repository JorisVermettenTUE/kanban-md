import { useMemo, useState } from 'react'
import type { BoardEvent, Card } from '@shared/types'
import { eventColor, KIND_META } from './DeadlinesView'
import { isoDate as iso, todayIso } from '@shared/util'
import { useStore } from '../store'
import { visibleCards } from '../filter'
import { PRIORITY_META, Switch } from '../components/ui'

const DAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

// aan/uit-keuze per soort, onthouden per computer
function readPref(key: string): boolean {
  try {
    return localStorage.getItem(key) !== '0'
  } catch {
    return true
  }
}
function writePref(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? '1' : '0')
  } catch {
    /* negeren */
  }
}

export function CalendarView(): JSX.Element {
  const board = useStore((s) => s.board)!
  const filter = useStore((s) => s.filter)
  const sprintFilter = useStore((s) => s.sprintFilter)
  const { openCard, updateCard, createCard } = useStore.getState()
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [dragId, setDragId] = useState<string | null>(null)
  const [overDay, setOverDay] = useState<string | null>(null)
  const [showCards, setShowCards] = useState(() => readPref('cal:cards'))
  const [showEvents, setShowEvents] = useState(() => readPref('cal:events'))
  const toggleCards = (): void => {
    writePref('cal:cards', !showCards)
    setShowCards(!showCards)
  }
  const toggleEvents = (): void => {
    writePref('cal:events', !showEvents)
    setShowEvents(!showEvents)
  }

  const cards = useMemo(() => visibleCards(board, filter, sprintFilter), [board, filter, sprintFilter])
  const byDay = useMemo(() => {
    const m = new Map<string, Card[]>()
    for (const c of cards) if (c.due) m.set(c.due, [...(m.get(c.due) ?? []), c])
    return m
  }, [cards])
  const unscheduled = cards.filter((c) => !c.due)
  const eventsByDay = useMemo(() => {
    const m = new Map<string, BoardEvent[]>()
    for (const ev of board.events) {
      if (!ev.date) continue
      const end = ev.endDate && ev.endDate > ev.date ? ev.endDate : ev.date
      for (let d = new Date(ev.date + 'T00:00:00'), n = 0; iso(d) <= end && n < 62; d.setDate(d.getDate() + 1), n++)
        m.set(iso(d), [...(m.get(iso(d)) ?? []), ev])
    }
    return m
  }, [board.events])
  const doneCols = new Set(board.meta.columns.filter((c) => c.done).map((c) => c.id))

  const start = new Date(month)
  start.setDate(1 - ((month.getDay() + 6) % 7))
  const days: Date[] = []
  for (let i = 0; i < 42; i++) days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  const today = todayIso()

  const drop = (day: string | undefined): void => {
    const c = cards.find((x) => x.id === dragId)
    setDragId(null)
    setOverDay(null)
    if (c && c.due !== day) void updateCard({ ...c, due: day }, 'deadline')
  }

  const chip = (c: Card): JSX.Element => (
    <div
      key={c.id}
      className={`cal-card ${doneCols.has(c.column) ? 'done' : ''}`}
      draggable
      onDragStart={() => setDragId(c.id)}
      onDragEnd={() => setDragId(null)}
      onClick={() => openCard(c.id)}
      style={{ borderLeftColor: board.meta.labels.find((l) => l.id === c.labels[0])?.color ?? (c.priority ? PRIORITY_META[c.priority].color : 'var(--border)') }}
      title={c.title}
    >
      {c.title}
    </div>
  )

  return (
    <div className="calendar-view">
      <div className="calendar">
        <div className="cal-head">
          <button className="btn small" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button>
          <h2>{month.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })}</h2>
          <button className="btn small" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button>
          <button className="btn small" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Vandaag</button>
          <span className="spacer" />
          <Switch on={showCards} onChange={toggleCards} label="Kaarten" title="Kaarten met een deadline tonen of verbergen" />
          <Switch on={showEvents} onChange={toggleEvents} label="Deadlines & afspraken" title="Deadlines en afspraken uit de Deadlines-tab tonen of verbergen" />
        </div>
        <div className="cal-grid">
          {DAYS.map((d) => (
            <div key={d} className="cal-dow">{d}</div>
          ))}
          {days.map((d) => {
            const key = iso(d)
            const list = byDay.get(key) ?? []
            return (
              <div
                key={key}
                className={`cal-day ${d.getMonth() !== month.getMonth() ? 'other' : ''} ${key === today ? 'today' : ''} ${overDay === key ? 'over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setOverDay(key)
                }}
                onDragLeave={() => setOverDay(null)}
                onDrop={() => drop(key)}
                onDoubleClick={(e) => {
                  // dubbelklik op een kaart of afspraak in de dag is geen "nieuwe kaart"
                  if ((e.target as HTMLElement).closest('.cal-card, .cal-event')) return
                  void createCard({ title: 'Nieuwe kaart', due: key }, true)
                }}
                title="Dubbelklik voor een nieuwe kaart op deze dag"
              >
                <div className="cal-num">{d.getDate()}</div>
                {(showEvents ? eventsByDay.get(key) ?? [] : []).map((ev) => (
                  <div
                    key={ev.id}
                    className={`cal-event ${ev.done ? 'done' : ''}`}
                    style={{ ['--ev' as string]: eventColor(ev) }}
                    onClick={() => useStore.getState().openEvent(ev.id)}
                    title={`${KIND_META[ev.kind].label}: ${ev.title}${ev.time ? ' · ' + ev.time : ''}`}
                  >
                    {KIND_META[ev.kind].icon} {ev.time ? ev.time + ' ' : ''}
                    {ev.title}
                  </div>
                ))}
                {showCards && list.slice(0, 4).map(chip)}
                {showCards && list.length > 4 && <div className="muted small">+{list.length - 4} meer</div>}
              </div>
            )
          })}
        </div>
      </div>
      {showCards && (
        <aside className="cal-side" onDragOver={(e) => e.preventDefault()} onDrop={() => drop(undefined)}>
          <h3>Zonder deadline ({unscheduled.length})</h3>
          <p className="muted small">Sleep een kaart naar een dag om een deadline te zetten, of hierheen om hem te wissen.</p>
          {unscheduled.map(chip)}
        </aside>
      )}
    </div>
  )
}

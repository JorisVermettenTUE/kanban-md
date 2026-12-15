import { useEffect, useMemo, useState } from 'react'
import type { BoardEvent, Card, Contact, EventKind } from '@shared/types'
import { plusDays as plus, todayIso } from '@shared/util'
import { useStore } from '../store'
import { ask, Avatar, ColorPicker, initials, Modal, Switch } from '../components/ui'
import { Markdown } from '../components/Markdown'
import { addToGoogle, addToOutlook } from '../calendar'

export const KIND_META: Record<EventKind, { label: string; icon: string; color: string }> = {
  deadline: { label: 'Deadline', icon: '⏰', color: '#f31260' },
  event: { label: 'Gebeurtenis', icon: '📌', color: '#006fee' },
  meeting: { label: 'Afspraak', icon: '👥', color: '#17c964' }
}
const KINDS = Object.keys(KIND_META) as EventKind[]

export function eventColor(ev: Pick<BoardEvent, 'kind' | 'color'>): string {
  return ev.color || KIND_META[ev.kind].color
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00') - Date.parse(a + 'T00:00:00')) / 864e5)
}

/** "vandaag", "morgen", "over 5 dagen", "3 dagen te laat", "loopt nu" */
export function countdown(date: string, endDate: string | undefined, done: boolean): { text: string; cls: string } {
  const today = todayIso()
  if (done) return { text: 'afgerond', cls: '' }
  const end = endDate && endDate > date ? endDate : date
  if (date <= today && end >= today && end !== date) return { text: 'loopt nu', cls: 'today' }
  const d = daysBetween(today, date)
  if (d === 0) return { text: 'vandaag', cls: 'today' }
  if (d === 1) return { text: 'morgen', cls: 'today' }
  if (d > 1) return { text: d < 14 ? `over ${d} dagen` : `over ${Math.round(d / 7)} weken`, cls: '' }
  const late = daysBetween(end, today)
  return { text: late === 1 ? '1 dag te laat' : `${late} dagen te laat`, cls: 'overdue' }
}

type Entry = { kind: 'event'; ev: BoardEvent; date: string; end: string; done: boolean } | { kind: 'card'; card: Card; date: string; end: string; done: boolean }

const pref = {
  get(k: string, d: boolean): boolean {
    try {
      const v = localStorage.getItem(k)
      return v === null ? d : v === '1'
    } catch {
      return d
    }
  },
  set(k: string, v: boolean): void {
    try {
      localStorage.setItem(k, v ? '1' : '0')
    } catch {
      /* negeren */
    }
  }
}

export function DeadlinesView(): JSX.Element {
  const board = useStore((s) => s.board)!
  const { saveEvent, openCard } = useStore.getState()
  const [editing, setEditing] = useState<BoardEvent | null>(null)
  // vanuit Kalender of Mijn dag op een afspraak geklikt: meteen openen
  const openEventId = useStore((s) => s.openEventId)
  useEffect(() => {
    if (!openEventId) return
    const ev = board.events.find((e) => e.id === openEventId)
    if (ev) setEditing(ev)
    useStore.getState().openEvent(null)
  }, [openEventId, board.events])
  const [showCards, setShowCards] = useState(() => pref.get('dl:showCards', false))
  const [showDone, setShowDone] = useState(() => pref.get('dl:showDone', true))
  const doneCols = useMemo(() => new Set(board.meta.columns.filter((c) => c.done).map((c) => c.id)), [board.meta.columns])

  // zoekbalk bovenin: op titel, plaats, personen of notities
  const q = useStore((s) => s.filter.text ?? '').trim().toLowerCase()
  const entries = useMemo(() => {
    const has = (...v: (string | undefined)[]): boolean => !q || v.some((x) => x?.toLowerCase().includes(q))
    const list: Entry[] = board.events
      .filter((ev) => ev.date && has(ev.title, ev.location, ev.body, ...ev.people))
      .map((ev) => ({ kind: 'event' as const, ev, date: ev.date, end: ev.endDate && ev.endDate > ev.date ? ev.endDate : ev.date, done: !!ev.done }))
    if (showCards)
      for (const c of board.cards)
        if (c.due && has(c.title, c.assignee)) list.push({ kind: 'card', card: c, date: c.due, end: c.due, done: doneCols.has(c.column) })
    return list.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'event' ? -1 : 1))
  }, [board.events, board.cards, showCards, doneCols, q])

  const today = todayIso()
  const groups: { key: string; title: string; items: Entry[] }[] = [
    { key: 'overdue', title: 'Verlopen', items: [] },
    { key: 'today', title: 'Vandaag / nu bezig', items: [] },
    { key: 'week', title: 'Komende 7 dagen', items: [] },
    { key: 'month', title: 'Komende maand', items: [] },
    { key: 'later', title: 'Later', items: [] },
    { key: 'done', title: 'Afgerond', items: [] }
  ]
  const g = Object.fromEntries(groups.map((x) => [x.key, x.items]))
  for (const e of entries) {
    if (e.done) g.done.push(e)
    else if (e.end < today) g.overdue.push(e)
    else if (e.date <= today) g.today.push(e)
    else if (e.date <= plus(7)) g.week.push(e)
    else if (e.date <= plus(31)) g.month.push(e)
    else g.later.push(e)
  }
  g.done.reverse()

  const newEvent = (): BoardEvent => ({
    id: '',
    file: '',
    title: '',
    date: plus(7),
    kind: 'deadline',
    people: [],
    body: '',
    extra: {}
  })

  const renderEntry = (e: Entry): JSX.Element => {
    const d = new Date(e.date + 'T00:00:00')
    const cd = countdown(e.date, e.kind === 'event' ? e.ev.endDate : undefined, e.done)
    if (e.kind === 'card') {
      const col = board.meta.columns.find((c) => c.id === e.card.column)
      return (
        <div key={'c' + e.card.id} className={`dl-item is-card ${e.done ? 'done' : ''}`} style={{ ['--ev' as string]: col?.color ?? '#8b93a7' }} onClick={() => openCard(e.card.id)}>
          <DateBlock d={d} />
          <div className="dl-main">
            <div className="dl-title">{e.card.title}</div>
            <div className="dl-meta">
              <span className="dl-kind">🃏 Kaartdeadline</span>
              <span className={`dl-countdown ${cd.cls}`}>{cd.text}</span>
              <span>in {col?.name}</span>
              {e.card.assignee && <span>@{e.card.assignee}</span>}
            </div>
          </div>
        </div>
      )
    }
    const ev = e.ev
    return (
      <div key={ev.id} className={`dl-item ${ev.done ? 'done' : ''}`} style={{ ['--ev' as string]: eventColor(ev) }} onClick={() => setEditing(ev)}>
        <DateBlock d={d} />
        <div className="dl-main">
          <div className="dl-title">{ev.title}</div>
          <div className="dl-meta">
            <span className="dl-kind">
              {KIND_META[ev.kind].icon} {KIND_META[ev.kind].label}
            </span>
            <span className={`dl-countdown ${cd.cls}`}>{cd.text}</span>
            {ev.time && <span>🕑 {ev.time}</span>}
            {ev.endDate && ev.endDate > ev.date && <span>t/m {new Date(ev.endDate + 'T00:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}</span>}
            {ev.location && <span>📍 {ev.location}</span>}
            {ev.people.length > 0 && <PeopleChips names={ev.people} />}
          </div>
          {ev.body && <div className="muted small">{ev.body.split('\n')[0].replace(/[#*_`>]/g, '').slice(0, 120)}</div>}
        </div>
        <div className="dl-side">
          <CalendarButtons ev={ev} boardTitle={board.meta.title} />
          <button
            className={`dl-check ${ev.done ? 'on' : ''}`}
            title={ev.done ? 'Markeer als open' : 'Markeer als afgerond'}
            onClick={(x) => {
              x.stopPropagation()
              void saveEvent({ ...ev, done: ev.done ? undefined : true })
            }}
          >
            {ev.done ? '✓' : ''}
          </button>
        </div>
      </div>
    )
  }

  const hasAny = entries.length > 0

  return (
    <div className="deadlines-view">
      <div className="deadlines-top">
        <h2>⏰ Deadlines &amp; afspraken</h2>
        <span className="spacer" />
        <Switch
          on={showCards}
          onChange={(on) => {
            setShowCards(on)
            pref.set('dl:showCards', on)
          }}
          label="Kaarten"
          title="Kaarten met een deadline tonen of verbergen"
        />
        <Switch
          on={showDone}
          onChange={(on) => {
            setShowDone(on)
            pref.set('dl:showDone', on)
          }}
          label="Afgerond"
          title="Afgeronde deadlines en afspraken tonen of verbergen"
        />
        <button className="btn primary" onClick={() => setEditing(newEvent())}>
          ＋ Nieuwe deadline of afspraak
        </button>
      </div>
      <p className="muted small">
        Belangrijke data voor dit bord, zoals inleverdeadlines, tentamens, presentaties of afspraken. Ze verschijnen ook in de kalender en in Mijn dag.
      </p>

      {!hasAny && (
        <div className="dl-empty">
          <p>{q ? 'Niets gevonden voor je zoekopdracht.' : 'Nog geen deadlines of afspraken.'}</p>
          <button className="btn primary" onClick={() => setEditing(newEvent())}>
            ＋ Eerste deadline toevoegen
          </button>
        </div>
      )}

      {groups
        .filter((gr) => gr.items.length && (gr.key !== 'done' || showDone))
        .map((gr) => (
          <section key={gr.key} className={`dl-group ${gr.key}`}>
            <h3>
              {gr.title} <span className="count">{gr.items.length}</span>
            </h3>
            {gr.items.map(renderEntry)}
          </section>
        ))}
      {!showDone && g.done.length > 0 && (
        <button className="link-btn" onClick={() => { setShowDone(true); pref.set('dl:showDone', true) }}>
          {g.done.length} afgeronde tonen
        </button>
      )}

      {editing && <EventEditor event={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

/** Knoppen "Google Agenda" en ".ics" (Outlook/Windows Agenda) voor een deadline of event. */
export function CalendarButtons(props: { ev: BoardEvent; boardTitle: string; labels?: boolean }): JSX.Element {
  const { ev } = props
  // los selecteren: een nieuw array uit de selector zou elke render een update geven (oneindige lus)
  const team = useStore((s) => s.board?.meta.team)
  const contacts = useStore((s) => s.board?.meta.contacts)
  const people = useMemo(() => [...(team ?? []), ...(contacts ?? [])], [team, contacts])
  const item = {
    title: `${KIND_META[ev.kind].icon} ${ev.title}`,
    date: ev.date,
    endDate: ev.endDate,
    time: ev.time,
    location: ev.location,
    details: [`${KIND_META[ev.kind].label} · ${props.boardTitle} (Kanban MD)`, peopleText(ev.people, people), ev.body].filter(Boolean).join('\n\n')
  }
  const stop = (e: React.MouseEvent): void => e.stopPropagation()
  return (
    <>
      <button
        className={props.labels ? 'btn' : 'icon-btn small cal-btn'}
        title="Zet in Google Agenda (opent Google Agenda met alles ingevuld)"
        onClick={(e) => {
          stop(e)
          addToGoogle(item)
        }}
      >
        {props.labels ? '＋ Google Agenda' : 'Google'}
      </button>
      <button
        className={props.labels ? 'btn' : 'icon-btn small cal-btn'}
        title="Openen in Outlook / Windows Agenda (.ics)"
        onClick={(e) => {
          stop(e)
          addToOutlook(item, ev.id)
        }}
      >
        {props.labels ? '＋ Outlook (.ics)' : 'Outlook'}
      </button>
    </>
  )
}

/** "Met: Sanne (sanne@…), Dr. de Vries" voor in een agenda-omschrijving */
function peopleText(names: string[], people: Contact[]): string {
  if (!names.length) return ''
  return (
    'Met: ' +
    names
      .map((n) => {
        const p = people.find((x) => x.name === n)
        const contact = [p?.email, p?.phone].filter(Boolean).join(', ')
        return contact ? `${n} (${contact})` : n
      })
      .join('; ')
  )
}

/** Avatar voor teamlid (in teamkleur) of contact (neutraal). */
export function PersonAvatar(props: { name: string; size?: number }): JSX.Element {
  const isTeam = useStore((s) => !!s.board?.meta.team.some((m) => m.name === props.name))
  if (isTeam) return <Avatar name={props.name} size={props.size} />
  const size = props.size ?? 22
  return (
    <span className="avatar contact-avatar" style={{ width: size, height: size, fontSize: size * 0.42 }} title={props.name}>
      {initials(props.name)}
    </span>
  )
}

export function PeopleChips(props: { names: string[] }): JSX.Element {
  return (
    <span className="people-chips" title={`Met: ${props.names.join(', ')}`}>
      {props.names.map((n) => (
        <span key={n} className="people-chip">
          <PersonAvatar name={n} size={18} /> {n}
        </span>
      ))}
    </span>
  )
}

export function DateBlock(props: { d: Date }): JSX.Element {
  return (
    <div className="dl-date">
      <span className="dl-day">{props.d.getDate()}</span>
      <span className="dl-month">{props.d.toLocaleDateString('nl-NL', { month: 'short' })}</span>
      <span className="dl-month">{props.d.toLocaleDateString('nl-NL', { weekday: 'short' })}</span>
    </div>
  )
}

export function EventEditor(props: { event: BoardEvent; onClose(): void }): JSX.Element {
  const board = useStore((s) => s.board)!
  const { saveEvent, deleteEvent } = useStore.getState()
  const [ev, setEv] = useState<BoardEvent>(props.event)
  const [preview, setPreview] = useState(!!props.event.body)
  const isNew = !props.event.id
  const valid = ev.title.trim() && ev.date
  const save = async (): Promise<void> => {
    if (!valid) return
    await saveEvent({ ...ev, title: ev.title.trim(), endDate: ev.endDate && ev.endDate > ev.date ? ev.endDate : undefined })
    props.onClose()
  }
  const allPeople = [...board.meta.team, ...board.meta.contacts]

  return (
    <Modal onClose={props.onClose} title={isNew ? 'Nieuwe deadline of afspraak' : KIND_META[ev.kind].label + ' bewerken'}>
      <div className="modal-body form">
        <label>
          Titel
          <input
            className="input"
            autoFocus
            placeholder="Bv. Inleveren verslag, Tentamen, Demo-dag"
            value={ev.title}
            onChange={(e) => setEv({ ...ev, title: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && void save()}
          />
        </label>
        <div>
          <div className="prop-label">Soort</div>
          <div className="seg-grid cols-3">
            {KINDS.map((k) => (
              <button
                key={k}
                className={ev.kind === k ? 'on' : ''}
                style={ev.kind === k ? { background: KIND_META[k].color, color: '#fff' } : undefined}
                onClick={() => setEv({ ...ev, kind: k })}
              >
                <span className="seg-icon">{KIND_META[k].icon}</span>
                <span className="seg-label">{KIND_META[k].label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <label style={{ flex: 1 }}>
            Datum
            <input type="date" className="input" value={ev.date} onChange={(e) => setEv({ ...ev, date: e.target.value })} />
          </label>
          <label style={{ width: 120 }}>
            Tijd (optioneel)
            <input type="time" className="input" value={ev.time ?? ''} onChange={(e) => setEv({ ...ev, time: e.target.value || undefined })} />
          </label>
          <label style={{ flex: 1 }}>
            Tot en met (optioneel)
            <input type="date" className="input" min={ev.date} value={ev.endDate ?? ''} onChange={(e) => setEv({ ...ev, endDate: e.target.value || undefined })} />
          </label>
        </div>
        <label>
          Locatie (optioneel)
          <input className="input" value={ev.location ?? ''} onChange={(e) => setEv({ ...ev, location: e.target.value || undefined })} placeholder="Bv. Atlas 0.710 of Teams" />
        </label>
        <div>
          <div className="prop-label">Kleur (standaard volgens soort)</div>
          <ColorPicker allowNone value={ev.color} onChange={(v) => setEv({ ...ev, color: v || undefined })} />
        </div>
        <div>
          <div className="prop-label">Met wie? ({ev.people.length})</div>
          {allPeople.length === 0 ? (
            <div className="muted small">Voeg eerst mensen toe in de Team-tab (teamleden of andere contacten).</div>
          ) : (
            <div className="people-picker">
              {allPeople.map((p) => {
                const on = ev.people.includes(p.name)
                return (
                  <button
                    key={p.name}
                    className={`assignee-opt ${on ? 'on' : ''}`}
                    title={[p.role, p.email, p.phone].filter(Boolean).join(' · ')}
                    onClick={() => setEv({ ...ev, people: on ? ev.people.filter((x) => x !== p.name) : [...ev.people, p.name] })}
                  >
                    <PersonAvatar name={p.name} size={22} />
                    <span className="assignee-name">
                      {p.name}
                      {p.role ? <span className="muted"> · {p.role}</span> : null}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <div className="section-head">
          <span className="prop-label">Notities (Markdown)</span>
          <button className="link-btn" onClick={() => setPreview(!preview)}>
            {preview ? 'Bewerken' : 'Voorbeeld'}
          </button>
        </div>
        {preview ? (
          <div className="preview" onDoubleClick={() => setPreview(false)}>
            <Markdown source={ev.body || '_Geen notities_'} />
          </div>
        ) : (
          <textarea className="input" rows={4} value={ev.body} onChange={(e) => setEv({ ...ev, body: e.target.value })} placeholder="Eisen, links, inlevervorm…" />
        )}
        <label className="check-row">
          <input type="checkbox" checked={!!ev.done} onChange={(e) => setEv({ ...ev, done: e.target.checked || undefined })} /> Afgerond
        </label>
      </div>
      <div className="modal-foot">
        {!isNew && <CalendarButtons ev={ev} boardTitle={board.meta.title} labels />}
        {!isNew && (
          <button
            className="btn danger"
            onClick={async () => {
              if (await ask(`"${props.event.title}" verwijderen?`)) {
                void deleteEvent(props.event)
                props.onClose()
              }
            }}
          >
            Verwijderen
          </button>
        )}
        <span className="spacer" />
        <button className="btn" onClick={props.onClose}>
          Annuleren
        </button>
        <button className="btn primary" disabled={!valid} onClick={() => void save()}>
          {isNew ? 'Toevoegen' : 'Opslaan'}
        </button>
      </div>
    </Modal>
  )
}

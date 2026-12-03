import { useState } from 'react'
import type { BoardEvent, Contact, TeamMember } from '@shared/types'
import { todayIso } from '@shared/util'
import { countdown, EventEditor, KIND_META } from './DeadlinesView'
import { useStore } from '../store'
import { Avatar, formatDate, initials, Modal } from '../components/ui'
import { defaultColor, PersonFields } from '../components/PersonFields'

/** profile = jijzelf: bewerken past je profiel aan (voor alle organisaties), niet te verwijderen */
type Editing = { kind: 'team' | 'contact' | 'profile'; index: number; person: TeamMember }

/** Team-tab: vooral contactgegevens. Teamleden kun je aan kaarten toewijzen, andere contacten niet. */
export function TeamView(): JSX.Element {
  const board = useStore((s) => s.board)!
  const ws = useStore((s) => s.ws)!
  const profile = useStore((s) => s.profile)
  const { saveMeta, updateCards, setFilter, setView, setModal, saveProfile, toast } = useStore.getState()
  const meta = board.meta
  const team = meta.team
  const me = profile?.name ?? ''
  // jij altijd bovenaan
  const ordered = team.map((m, i) => ({ m, i })).sort((a, b) => Number(b.m.name === me) - Number(a.m.name === me))
  // zoekbalk bovenin: op naam, rol, e-mail, telefoon of notities
  const q = useStore((s) => s.filter.text ?? '').trim().toLowerCase()
  const hit = (p: { name: string; role?: string; email?: string; phone?: string; notes?: string }): boolean =>
    !q || [p.name, p.role, p.email, p.phone, p.notes].some((v) => v?.toLowerCase().includes(q))
  const contacts = meta.contacts
  const [editing, setEditing] = useState<Editing | null>(null)
  const [newEvent, setNewEvent] = useState<BoardEvent | null>(null)
  const today = todayIso()
  const eventsFor = (name: string): BoardEvent[] =>
    board.events.filter((e) => e.people.includes(name) && !e.done && (e.endDate ?? e.date) >= today).slice(0, 3)
  const planWith = (name: string): void => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    setNewEvent({ id: '', file: '', title: `Afspraak met ${name}`, date, time: '10:00', kind: 'meeting', people: [name], body: '', extra: {} })
  }
  const appointments = (name: string): JSX.Element => {
    const list = eventsFor(name)
    return (
      <div className="person-events">
        {list.map((e) => {
          const cd = countdown(e.date, e.endDate, false)
          return (
            <button key={e.id} className="person-event" onClick={() => setNewEvent(e)} title="Afspraak bewerken">
              <span>{KIND_META[e.kind].icon}</span>
              <span className="person-event-title">{e.title}</span>
              <span className={`small dl-countdown ${cd.cls}`}>{cd.text}</span>
              <span className="muted small">
                {formatDate(e.date)}
                {e.time ? ` ${e.time}` : ''}
              </span>
            </button>
          )
        })}
        <button className="link-btn small" onClick={() => planWith(name)}>
          ＋ Afspraak plannen
        </button>
      </div>
    )
  }
  const doneCols = new Set(meta.columns.filter((c) => c.done).map((c) => c.id))

  const unknownNames = [...new Set(board.cards.map((c) => c.assignee).filter((a): a is string => !!a && !team.some((m) => m.name === a)))]
  const openCount = (name: string): number => board.cards.filter((c) => c.assignee === name && !doneCols.has(c.column)).length

  const save = (patch: Partial<typeof meta>): void => void saveMeta({ ...meta, ...patch })
  const renameInEvents = (from: string, to: string): void => {
    if (from === to) return
    for (const e of board.events.filter((x) => x.people.includes(from)))
      void useStore.getState().saveEvent({ ...e, people: e.people.map((n) => (n === from ? to : n)) })
  }

  const showOnBoard = (name: string): void => {
    setFilter({ assignees: [name] })
    setView('board')
    toast(`Filter: kaarten van ${name}`)
  }

  const copy = (text: string, what: string): void => {
    void navigator.clipboard.writeText(text)
    toast(`${what} gekopieerd`)
  }

  const copyFrom = async (slug: string): Promise<void> => {
    const other = await window.api.boards.load(slug)
    const newTeam = other.meta.team.filter((m) => !team.some((t) => t.name === m.name))
    const newContacts = other.meta.contacts.filter((m) => !contacts.some((t) => t.name === m.name))
    save({ team: [...team, ...newTeam], contacts: [...contacts, ...newContacts] })
    toast(`${newTeam.length} teamlid(den) en ${newContacts.length} contact(en) overgenomen van "${other.meta.title}"`)
  }

  const details = (p: Contact): JSX.Element => (
    <div className="person-details">
      {p.email && (
        <div className="person-line">
          <span className="person-icon">✉</span>
          <a onClick={() => void window.api.shell.openExternal(`mailto:${p.email}`)} title="E-mail schrijven">
            {p.email}
          </a>
          <button className="icon-btn small" title="E-mailadres kopiëren" onClick={() => copy(p.email!, 'E-mailadres')}>
            ⧉
          </button>
        </div>
      )}
      {p.phone && (
        <div className="person-line">
          <span className="person-icon">☎</span>
          <a onClick={() => void window.api.shell.openExternal(`tel:${p.phone!.replace(/[^\d+]/g, '')}`)} title="Bellen">
            {p.phone}
          </a>
          <button className="icon-btn small" title="Telefoonnummer kopiëren" onClick={() => copy(p.phone!, 'Telefoonnummer')}>
            ⧉
          </button>
        </div>
      )}
      {p.notes && <div className="person-notes">{p.notes}</div>}
      {!p.email && !p.phone && !p.notes && <div className="muted small">Nog geen gegevens</div>}
    </div>
  )

  return (
    <div className="team-view">
      <div className="deadlines-top">
        <h2>👥 Team &amp; contacten</h2>
        <span className="spacer" />
        {ws.boards.filter((b) => b.slug !== meta.slug).length > 0 && (
          <select className="select" value="" onChange={(e) => e.target.value && void copyFrom(e.target.value)} title="Team en contacten kopiëren van een ander bord">
            <option value="">⧉ Kopiëren van ander bord…</option>
            {ws.boards
              .filter((b) => b.slug !== meta.slug)
              .map((b) => (
                <option key={b.slug} value={b.slug}>
                  {b.title}
                </option>
              ))}
          </select>
        )}
      </div>
      <p className="muted small">
        Staat in <code>board.md</code> van dit bord{ws.settings.shared ? ', dus je teamgenoten zien het ook' : ''}. Jij staat altijd in het team; je
        eigen gegevens pas je aan in je profiel.
      </p>

      {/* ---------- Team ---------- */}
      <section className="people-section">
        <div className="people-head">
          <h3>Team</h3>
          <span className="muted small">aan deze mensen kun je kaarten toewijzen</span>
          <span className="spacer" />
          <button className="btn primary small" onClick={() => setEditing({ kind: 'team', index: -1, person: { name: '' } })}>
            ＋ Teamlid
          </button>
        </div>

        {unknownNames.length > 0 && (
          <div className="panel notice">
            <span>
              Op kaarten staan namen die nog geen teamlid zijn: <strong>{unknownNames.join(', ')}</strong>
            </span>
            <button className="btn small" onClick={() => save({ team: [...team, ...unknownNames.map((n) => ({ name: n, color: defaultColor(n) }))] })}>
              Toevoegen aan team
            </button>
          </div>
        )}

        {team.length === 0 ? (
          <div className="dl-empty small-empty">
            <p>Nog geen teamleden.</p>
            {!profile && (
              <button className="btn" onClick={() => setModal('settings', 'profile')}>
                👤 Maak je profiel aan (dan sta je in elk team)
              </button>
            )}
          </div>
        ) : (
          <div className="team-grid">
            {ordered.map(({ m, i }) => {
              if (!hit(m)) return null
              const n = openCount(m.name)
              const isMe = !!me && m.name === me
              return (
                <div key={m.name} className={`member-card ${isMe ? 'is-me' : ''}`} style={{ ['--member' as string]: m.color ?? defaultColor(m.name) }}>
                  <div className="member-head">
                    <Avatar name={m.name} size={44} />
                    <div className="member-id">
                      <div className="member-name">
                        {m.name}
                        {isMe && <span className="tag">ik</span>}
                      </div>
                      {m.role && <div className="muted small">{m.role}</div>}
                    </div>
                    <button
                      className="icon-btn"
                      title={isMe ? 'Je profiel bewerken (geldt voor al je organisaties)' : 'Bewerken'}
                      onClick={() => setEditing(isMe ? { kind: 'profile', index: -1, person: profile ?? m } : { kind: 'team', index: i, person: m })}
                    >
                      ✎
                    </button>
                  </div>
                  {details(m)}
                  {appointments(m.name)}
                  <div className="member-foot">
                    {n > 0 ? (
                      <button className="link-btn small" onClick={() => showOnBoard(m.name)}>
                        {n} open kaart{n === 1 ? '' : 'en'} → toon op bord
                      </button>
                    ) : (
                      <span className="muted small">geen open kaarten</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* ---------- Andere contacten ---------- */}
      <section className="people-section">
        <div className="people-head">
          <h3>Andere contacten</h3>
          <span className="muted small">bv. begeleider, docent, opdrachtgever</span>
          <span className="spacer" />
          <button className="btn small" onClick={() => setEditing({ kind: 'contact', index: -1, person: { name: '' } })}>
            ＋ Contact
          </button>
        </div>
        {contacts.length === 0 ? (
          <p className="muted small">Nog geen contacten.</p>
        ) : (
          <div className="contact-list">
            {contacts.map((c, i) => !hit(c) ? null : (
              <div key={c.name + i} className="contact-row">
                <span className="avatar contact-avatar" style={{ width: 32, height: 32, fontSize: 13 }}>
                  {initials(c.name)}
                </span>
                <div className="contact-id">
                  <strong>{c.name}</strong>
                  {c.role && <span className="muted small">{c.role}</span>}
                </div>
                <div className="contact-main">
                  {details(c)}
                  {appointments(c.name)}
                </div>
                <button className="icon-btn" title="Bewerken" onClick={() => setEditing({ kind: 'contact', index: i, person: c })}>
                  ✎
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {newEvent && <EventEditor event={newEvent} onClose={() => setNewEvent(null)} />}
      {editing && (
        <PersonEditor
          editing={editing}
          existing={(editing.kind === 'contact' ? contacts : team).map((m) => m.name)}
          onClose={() => setEditing(null)}
          onDelete={() => {
            if (editing.kind === 'team') save({ team: team.filter((_, j) => j !== editing.index) })
            else save({ contacts: contacts.filter((_, j) => j !== editing.index) })
            toast(editing.kind === 'team' ? `${editing.person.name} uit het team gehaald (kaarten houden de naam)` : `${editing.person.name} verwijderd`)
            setEditing(null)
          }}
          onSave={(p) => {
            if (editing.kind === 'profile') {
              void saveProfile(p).then((ok) => ok && toast('Profiel opgeslagen: bijgewerkt in al je organisaties'))
            } else if (editing.kind === 'contact') {
              const { color: _c, ...contact } = p
              save({ contacts: editing.index < 0 ? [...contacts, contact] : contacts.map((x, j) => (j === editing.index ? contact : x)) })
              if (editing.index >= 0) renameInEvents(contacts[editing.index].name, contact.name)
            } else if (editing.index < 0) save({ team: [...team, p] })
            else {
              const old = team[editing.index]
              save({ team: team.map((x, j) => (j === editing.index ? p : x)) })
              renameInEvents(old.name, p.name)
              if (old.name !== p.name) {
                const affected = board.cards.filter((c) => c.assignee === old.name)
                if (affected.length) void updateCards(affected.map((c) => ({ ...c, assignee: p.name })), 'teamlid hernoemen')
              }
            }
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

function PersonEditor(props: { editing: Editing; existing: string[]; onClose(): void; onSave(p: TeamMember): void; onDelete(): void }): JSX.Element {
  const { kind, index, person } = props.editing
  const isNew = index < 0 && kind !== 'profile'
  const [p, setP] = useState<TeamMember>({ ...person })
  const name = p.name.trim()
  const duplicate = name !== person.name && props.existing.includes(name)
  const valid = !!name && !duplicate
  const clean = (v?: string): string | undefined => v?.trim() || undefined
  const withColor = kind !== 'contact'
  const save = (): void => {
    if (!valid) return
    props.onSave({
      name,
      role: clean(p.role),
      email: clean(p.email),
      phone: clean(p.phone),
      notes: clean(p.notes),
      ...(withColor ? { color: p.color || defaultColor(name) } : {}),
      // je eigen foto kies je hier; die van een ander teamlid (uit diens profiel) blijft gewoon staan
      ...(kind === 'profile' ? { photo: p.photo } : kind === 'team' && person.photo ? { photo: person.photo } : {})
    })
  }
  const title =
    kind === 'profile'
      ? 'Je profiel'
      : kind === 'team'
        ? isNew
          ? 'Teamlid toevoegen'
          : 'Teamlid bewerken'
        : isNew
          ? 'Contact toevoegen'
          : 'Contact bewerken'
  return (
    <Modal onClose={props.onClose} title={title}>
      <div className="modal-body form">
        {kind === 'profile' && <p className="muted small">Je profiel geldt voor al je organisaties: je staat ermee in het team van elk bord.</p>}
        <PersonFields value={p} onChange={setP} onEnter={save} withColor={withColor} withPhoto={kind === 'profile'} autoFocus />
        {duplicate && <div className="danger small">Deze naam bestaat al.</div>}
        {kind !== 'contact' && !isNew && name && name !== person.name && (
          <div className="muted small">
            Kaarten van {person.name} worden meegenomen naar de nieuwe naam{kind === 'profile' ? ', in al je organisaties' : ''}.
          </div>
        )}
      </div>
      <div className="modal-foot">
        {!isNew && kind !== 'profile' && (
          <button className="btn danger" onClick={() => confirm(`${person.name} verwijderen?`) && props.onDelete()}>
            {kind === 'team' ? 'Uit team halen' : 'Verwijderen'}
          </button>
        )}
        <span className="spacer" />
        <button className="btn" onClick={props.onClose}>
          Annuleren
        </button>
        <button className="btn primary" disabled={!valid} onClick={save}>
          {isNew ? 'Toevoegen' : 'Opslaan'}
        </button>
      </div>
    </Modal>
  )
}

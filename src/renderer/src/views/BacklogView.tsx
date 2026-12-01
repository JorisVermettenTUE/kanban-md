import { useMemo, useState } from 'react'
import type { Card, Sprint } from '@shared/types'
import { todayIso } from '@shared/util'
import { useStore } from '../store'
import { matchesFilter } from '../filter'
import { Avatar, formatDate, Modal, PRIORITY_META, textColorFor } from '../components/ui'
import { Markdown } from '../components/Markdown'

function addDays(isoDate: string, n: number): string {
  const d = new Date(isoDate + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

export function BacklogView(): JSX.Element {
  const board = useStore((s) => s.board)!
  const filter = useStore((s) => s.filter)
  const { updateCards, saveSprint, deleteSprint, openCard, createCard, toast, setSprintFilter, setView } = useStore.getState()
  const meta = board.meta
  const doneCols = new Set(meta.columns.filter((c) => c.done).map((c) => c.id))
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [completing, setCompleting] = useState<Sprint | null>(null)
  const [editing, setEditing] = useState<Sprint | null>(null)
  const [showDone, setShowDone] = useState(false)
  // welke sprints zijn opengeklapt (standaard: niets, het bord is voor de kaarten)
  const expandKey = `sprints-open:${board.meta.slug}`
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(expandKey) ?? '[]') as string[])
    } catch {
      return new Set()
    }
  })

  const cards = useMemo(() => board.cards.filter((c) => matchesFilter(c, filter, board)), [board, filter])
  const open = board.sprints.filter((s) => s.status !== 'completed').sort((a, b) => (a.status === 'active' ? -1 : b.status === 'active' ? 1 : (a.start ?? '').localeCompare(b.start ?? '')))
  const completed = board.sprints.filter((s) => s.status === 'completed')
  const backlog = cards.filter((c) => !c.sprint || !board.sprints.some((s) => s.slug === c.sprint))

  const moveTo = (sprint: string | undefined): void => {
    const c = board.cards.find((x) => x.id === dragId)
    setDragId(null)
    setOver(null)
    if (c && c.sprint !== sprint) void updateCards([{ ...c, sprint }], 'sprint plannen')
  }

  const newSprint = async (): Promise<void> => {
    const lastEnd = [...board.sprints].map((s) => s.end).filter(Boolean).sort().pop()
    const start = lastEnd ? addDays(lastEnd, 1) : todayIso()
    const n = board.sprints.length + 1
    const s = await saveSprint({ slug: '', name: `Sprint ${n}`, start, end: addDays(start, 13), status: 'planned', body: '', extra: {} })
    if (s) setEditing(s)
  }

  const startSprint = async (s: Sprint): Promise<void> => {
    if (board.sprints.some((x) => x.status === 'active')) {
      toast('Er is al een actieve sprint. Rond die eerst af.')
      return
    }
    await saveSprint({ ...s, status: 'active', start: s.start ?? todayIso() })
    setSprintFilter('active')
    toast(`${s.name} gestart`)
  }

  const pts = (list: Card[]): number => list.reduce((n, c) => n + (c.points ?? 0), 0)

  const row = (c: Card): JSX.Element => {
    const col = meta.columns.find((x) => x.id === c.column)
    return (
      <div
        key={c.id}
        className={`backlog-row ${doneCols.has(c.column) ? 'done' : ''}`}
        draggable
        onDragStart={() => setDragId(c.id)}
        onDragEnd={() => setDragId(null)}
        onClick={() => openCard(c.id)}
      >
        <span className="col-dot" style={{ background: col?.color ?? 'var(--muted)' }} title={col?.name} />
        <span className="title-cell">{c.title}</span>
        {c.labels.map((id) => {
          const l = meta.labels.find((x) => x.id === id)
          return (
            <span key={id} className="label" style={{ background: l?.color, color: textColorFor(l?.color ?? '#888') }}>
              {l?.name ?? id}
            </span>
          )
        })}
        <span className="spacer" />
        {c.priority && <span style={{ color: PRIORITY_META[c.priority].color }}>{PRIORITY_META[c.priority].icon}</span>}
        {c.due && <span className="muted small">{formatDate(c.due)}</span>}
        {c.assignee && <Avatar name={c.assignee} size={18} />}
        <span className="tag">{col?.name}</span>
        {meta.settings.storyPoints && <span className="badge points">{c.points ?? '–'}</span>}
      </div>
    )
  }

  // hele sectie is een sleepdoel, ook als de kaarten ingeklapt zijn
  const dropProps = (key: string, sprint: string | undefined): React.HTMLAttributes<HTMLElement> => ({
    onDragOver: (e) => {
      if (!dragId) return
      e.preventDefault()
      setOver(key)
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null)
    },
    onDrop: () => moveTo(sprint)
  })

  const toggle = (key: string): void => {
    const n = new Set(expanded)
    if (n.has(key)) n.delete(key)
    else n.add(key)
    setExpanded(n)
    try {
      localStorage.setItem(expandKey, JSON.stringify([...n]))
    } catch {
      /* negeren */
    }
  }

  const summary = (s: Sprint, list: Card[]): JSX.Element => {
    const usePts = meta.settings.storyPoints && list.some((c) => c.points !== undefined)
    const w = (c: Card): number => (usePts ? c.points ?? 0 : 1)
    const total = list.reduce((n, c) => n + w(c), 0)
    const doneW = list.filter((c) => doneCols.has(c.column)).reduce((n, c) => n + w(c), 0)
    const today = todayIso()
    const daysLeft = s.end ? Math.round((Date.parse(s.end) - Date.parse(today)) / 864e5) : null
    const startsIn = s.start ? Math.round((Date.parse(s.start) - Date.parse(today)) / 864e5) : null
    const people = new Map<string, number>()
    for (const c of list) if (c.assignee && !doneCols.has(c.column)) people.set(c.assignee, (people.get(c.assignee) ?? 0) + w(c))
    const cap = (name: string): number | undefined => meta.team.find((m) => m.name === name)?.capacity
    return (
      <div className="sprint-summary">
        <div className="sprint-stat">
          <strong>
            {s.status === 'active'
              ? daysLeft === null
                ? '–'
                : daysLeft < 0
                  ? `${-daysLeft} d over tijd`
                  : `${daysLeft} d`
              : startsIn !== null && startsIn > 0
                ? `over ${startsIn} d`
                : '–'}
          </strong>
          <span className="muted small">{s.status === 'active' ? 'te gaan' : 'start'}</span>
        </div>
        <div className="sprint-stat wide">
          <div className="sprint-progress-label">
            <strong>
              {doneW}/{total}
            </strong>
            <span className="muted small">{usePts ? 'punten af' : 'kaarten af'}</span>
            <span className="muted small spacer-left">{total ? Math.round((doneW / total) * 100) : 0}%</span>
          </div>
          <div className="progress big">
            <div style={{ width: `${total ? (doneW / total) * 100 : 0}%` }} />
          </div>
          {list.length > 0 && (
            <div className="member-bar" title={meta.columns.map((col) => `${col.name}: ${list.filter((c) => c.column === col.id).length}`).join(' · ')}>
              {meta.columns.map((col) => {
                const n = list.filter((c) => c.column === col.id).length
                return n ? <div key={col.id} style={{ flex: n, background: col.color ?? 'var(--muted)' }} /> : null
              })}
            </div>
          )}
          {list.length > 0 && (
            <div className="sprint-legend">
              {meta.columns.map((col) => {
                const n = list.filter((c) => c.column === col.id).length
                return n ? (
                  <span key={col.id}>
                    <span className="col-dot" style={{ background: col.color ?? 'var(--muted)' }} /> {col.name} {n}
                  </span>
                ) : null
              })}
            </div>
          )}
        </div>
        {people.size > 0 && (
          <div className="sprint-people" title={usePts ? 'Open punten per persoon' : 'Open kaarten per persoon'}>
            {[...people.entries()].map(([name, n]) => {
              const c = cap(name)
              return (
                <span key={name} className={`sprint-person ${usePts && c !== undefined && n > c ? 'over' : ''}`}>
                  <Avatar name={name} size={22} /> {n}
                  {usePts && c !== undefined ? `/${c}` : ''}
                </span>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  const cardsToggle = (key: string, count: number, emptyText: string): JSX.Element =>
    count === 0 ? (
      <div className={`muted small drop-placeholder ${over === key ? 'over' : ''}`}>{dragId ? 'Laat hier los om in te plannen' : emptyText}</div>
    ) : (
      <button className="link-btn sprint-toggle" onClick={() => toggle(key)}>
        {expanded.has(key) ? '▾ Kaarten verbergen' : `▸ ${count} kaart${count === 1 ? '' : 'en'} tonen`}
        {!expanded.has(key) && dragId && <span className="muted"> · laat hier los om in te plannen</span>}
      </button>
    )

  return (
    <div className="backlog-view">
      <div className="backlog-top">
        <p className="muted">
          Overzicht van je sprints. Het werk zelf doe je op het <a onClick={() => setView('board')}>bord</a>. Wil je plannen, klap dan
          "Nog niet ingepland" open en sleep kaarten naar een sprint.
        </p>
        <button className="btn primary" onClick={() => void newSprint()}>＋ Nieuwe sprint</button>
      </div>

      {open.map((s) => {
        const list = cards.filter((c) => c.sprint === s.slug)
        const done = list.filter((c) => doneCols.has(c.column))
        return (
          <section key={s.slug} className={`sprint ${s.status} ${over === s.slug ? 'drop-over' : ''}`} {...dropProps(s.slug, s.slug)}>
            <div className="sprint-head">
              <h3>
                {s.status === 'active' && <span className="tag accent">actief</span>} {s.name}
              </h3>
              <span className="muted small">
                {s.start ? formatDate(s.start) : '?'} – {s.end ? formatDate(s.end) : '?'} · {list.length} kaarten · {done.length} af
                {meta.settings.storyPoints && ` · ${pts(done)}/${pts(list)} punten`}
              </span>
              <span className="spacer" />
              {s.status === 'planned' && <button className="btn small primary" onClick={() => void startSprint(s)}>▶ Starten</button>}
              {s.status === 'active' && (
                <>
                  <button className="btn small" onClick={() => { setSprintFilter('active'); setView('board') }}>Naar bord</button>
                  <button className="btn small primary" onClick={() => setCompleting(s)}>✓ Afronden</button>
                </>
              )}
              <button className="btn small" onClick={() => setEditing(s)}>Bewerken</button>
              <button className="btn small" onClick={() => void createCard({ title: 'Nieuwe kaart', sprint: s.slug }, true)}>＋ Kaart</button>
            </div>
            {s.goal && <div className="sprint-goal">🎯 {s.goal}</div>}
            {list.length > 0 && summary(s, list)}
            {cardsToggle(s.slug, list.length, 'Nog geen kaarten — sleep ze hierheen vanuit "Nog niet ingepland"')}
            {expanded.has(s.slug) && list.length > 0 && <div className="backlog-zone">{list.map(row)}</div>}
          </section>
        )
      })}

      <section className={`sprint backlog ${over === '__backlog' ? 'drop-over' : ''}`} {...dropProps('__backlog', undefined)}>
        <div className="sprint-head">
          <h3>📥 Nog niet ingepland</h3>
          <span className="muted small">{backlog.length} kaarten{meta.settings.storyPoints && ` · ${pts(backlog)} punten`}</span>
          <span className="spacer" />
          <button className="btn small" onClick={() => void createCard({ title: 'Nieuwe kaart', sprint: undefined }, true)}>＋ Kaart</button>
        </div>
        {cardsToggle('__backlog', backlog.length, 'Alle kaarten zijn ingepland')}
        {expanded.has('__backlog') && backlog.length > 0 && <div className="backlog-zone">{backlog.map(row)}</div>}
      </section>

      {completed.length > 0 && (
        <section className="sprint completed-list">
          <button className="link-btn" onClick={() => setShowDone(!showDone)}>
            {showDone ? '▾' : '▸'} Afgeronde sprints ({completed.length})
          </button>
          {showDone &&
            completed.map((s) => {
              const list = board.cards.filter((c) => c.sprint === s.slug)
              return (
                <div key={s.slug} className="completed-sprint" onClick={() => setEditing(s)}>
                  <strong>{s.name}</strong>
                  <span className="muted small">
                    {formatDate(s.start)} – {formatDate(s.end)} · {list.length} kaarten
                  </span>
                </div>
              )
            })}
        </section>
      )}

      {completing && (
        <CompleteSprint
          sprint={completing}
          onClose={() => setCompleting(null)}
          onDone={async (target) => {
            const list = board.cards.filter((c) => c.sprint === completing.slug && !doneCols.has(c.column))
            if (list.length) await updateCards(list.map((c) => ({ ...c, sprint: target })), 'sprint afronden')
            await saveSprint({ ...completing, status: 'completed', completedAt: new Date().toISOString() })
            setCompleting(null)
            setSprintFilter('all')
            toast(`${completing.name} afgerond`)
          }}
        />
      )}
      {editing && (
        <EditSprint
          sprint={board.sprints.find((s) => s.slug === editing.slug) ?? editing}
          onClose={() => setEditing(null)}
          onSave={(s) => void saveSprint(s)}
          onDelete={() => {
            if (confirm(`Sprint "${editing.name}" verwijderen? Kaarten gaan terug naar "Nog niet ingepland".`)) {
              void deleteSprint(editing.slug)
              setEditing(null)
            }
          }}
        />
      )}
    </div>
  )
}

function CompleteSprint(props: { sprint: Sprint; onClose(): void; onDone(target: string | undefined): void }): JSX.Element {
  const board = useStore((s) => s.board)!
  const doneCols = new Set(board.meta.columns.filter((c) => c.done).map((c) => c.id))
  const list = board.cards.filter((c) => c.sprint === props.sprint.slug)
  const unfinished = list.filter((c) => !doneCols.has(c.column))
  const next = board.sprints.filter((s) => s.status === 'planned')
  const [target, setTarget] = useState(next[0]?.slug ?? '')
  return (
    <Modal onClose={props.onClose} title={`${props.sprint.name} afronden`}>
      <div className="modal-body">
        <p>
          <strong>{list.length - unfinished.length}</strong> van de <strong>{list.length}</strong> kaarten zijn af.
        </p>
        {unfinished.length > 0 && (
          <>
            <p>Waar moeten de {unfinished.length} onafgemaakte kaarten heen?</p>
            <select className="select" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Nog niet ingepland</option>
              {next.map((s) => (
                <option key={s.slug} value={s.slug}>{s.name}</option>
              ))}
            </select>
            <ul className="small">
              {unfinished.map((c) => (
                <li key={c.id}>{c.title}</li>
              ))}
            </ul>
          </>
        )}
        <p className="muted small">Tip: schrijf een retrospective in de sprintnotities (Bewerken).</p>
      </div>
      <div className="modal-foot">
        <button className="btn" onClick={props.onClose}>Annuleren</button>
        <button className="btn primary" onClick={() => props.onDone(target || undefined)}>Sprint afronden</button>
      </div>
    </Modal>
  )
}

function EditSprint(props: { sprint: Sprint; onClose(): void; onSave(s: Sprint): void; onDelete(): void }): JSX.Element {
  const [s, setS] = useState(props.sprint)
  const [preview, setPreview] = useState(!!props.sprint.body)
  return (
    <Modal
      onClose={() => {
        props.onSave(s)
        props.onClose()
      }}
      title="Sprint"
    >
      <div className="modal-body form">
        <label>Naam<input className="input" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} /></label>
        <div className="row">
          <label>Start<input type="date" className="input" value={s.start ?? ''} onChange={(e) => setS({ ...s, start: e.target.value || undefined })} /></label>
          <label>Einde<input type="date" className="input" value={s.end ?? ''} onChange={(e) => setS({ ...s, end: e.target.value || undefined })} /></label>
        </div>
        <label>Sprintdoel<input className="input" value={s.goal ?? ''} onChange={(e) => setS({ ...s, goal: e.target.value || undefined })} /></label>
        <label>
          Status
          <select className="select" value={s.status} onChange={(e) => setS({ ...s, status: e.target.value as Sprint['status'] })}>
            <option value="planned">Gepland</option>
            <option value="active">Actief</option>
            <option value="completed">Afgerond</option>
          </select>
        </label>
        <div className="section-head">
          <span>Notities / retrospective (Markdown)</span>
          <button className="link-btn" onClick={() => setPreview(!preview)}>{preview ? 'Bewerken' : 'Voorbeeld'}</button>
        </div>
        {preview ? (
          <div className="preview" onDoubleClick={() => setPreview(false)}><Markdown source={s.body || '_Nog geen notities_'} /></div>
        ) : (
          <textarea className="input" rows={8} value={s.body} onChange={(e) => setS({ ...s, body: e.target.value })} placeholder={'## Wat ging goed?\n\n## Wat kan beter?\n\n## Acties'} />
        )}
      </div>
      <div className="modal-foot">
        <button className="btn danger" onClick={props.onDelete}>Verwijderen</button>
        <span className="spacer" />
        <button className="btn primary" onClick={() => { props.onSave(s); props.onClose() }}>Opslaan</button>
      </div>
    </Modal>
  )
}

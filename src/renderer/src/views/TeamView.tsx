import { useMemo, useState } from 'react'
import type { Card, TeamMember } from '@shared/types'
import { todayIso } from '@shared/util'
import { useStore } from '../store'
import { Avatar, ColorPicker, hueFor, Modal, SWATCHES } from '../components/ui'

const ROLES = ['Projectleider', 'Ontwikkelaar', 'Ontwerper', 'Tester', 'Onderzoeker', 'Begeleider', 'Opdrachtgever', 'Student']

// alleen heldere kleuren als standaard (geen grijs/zwart)
const BRIGHT = SWATCHES.filter((c) => !['#8b93a7', '#7e868c', '#333333'].includes(c))
function defaultColor(name: string): string {
  return BRIGHT[hueFor(name) % BRIGHT.length]
}

export function TeamView(): JSX.Element {
  const board = useStore((s) => s.board)!
  const ws = useStore((s) => s.ws)!
  const { saveMeta, updateCards, setFilter, setView, toast } = useStore.getState()
  const meta = board.meta
  const team = meta.team
  const [editing, setEditing] = useState<{ member: TeamMember; index: number } | null>(null)
  const doneCols = useMemo(() => new Set(meta.columns.filter((c) => c.done).map((c) => c.id)), [meta.columns])
  const activeSprint = meta.settings.sprintsEnabled ? board.sprints.find((s) => s.status === 'active') : undefined
  const today = todayIso()

  const unknownNames = [...new Set(board.cards.map((c) => c.assignee).filter((a): a is string => !!a && !team.some((m) => m.name === a)))]
  const unassigned = board.cards.filter((c) => !c.assignee && !doneCols.has(c.column))

  const saveTeam = (next: TeamMember[]): void => void saveMeta({ ...meta, team: next })

  const showOnBoard = (name: string): void => {
    setFilter({ assignees: [name] })
    setView('board')
    toast(name ? `Filter: kaarten van ${name}` : 'Filter: niet-toegewezen kaarten')
  }

  const stats = (name: string): { open: Card[]; overdue: number; done: number; points: number; perCol: { id: string; color?: string; n: number }[] } => {
    const mine = board.cards.filter((c) => c.assignee === name)
    const open = mine.filter((c) => !doneCols.has(c.column))
    return {
      open,
      overdue: open.filter((c) => c.due && c.due < today).length,
      done: mine.length - open.length,
      points: activeSprint ? mine.filter((c) => c.sprint === activeSprint.slug).reduce((s, c) => s + (c.points ?? 0), 0) : 0,
      perCol: meta.columns.map((col) => ({ id: col.id, color: col.color, n: mine.filter((c) => c.column === col.id).length }))
    }
  }

  const copyFrom = async (slug: string): Promise<void> => {
    const other = await window.api.boards.load(slug)
    const merged = [...team, ...other.meta.team.filter((m) => !team.some((t) => t.name === m.name))]
    saveTeam(merged)
    toast(`${merged.length - team.length} teamlid(den) overgenomen van "${other.meta.title}"`)
  }

  return (
    <div className="team-view">
      <div className="deadlines-top">
        <h2>👥 Team van dit bord</h2>
        <span className="spacer" />
        {ws.boards.filter((b) => b.slug !== meta.slug).length > 0 && (
          <select className="select" value="" onChange={(e) => e.target.value && void copyFrom(e.target.value)} title="Team kopiëren van ander bord">
            <option value="">⧉ Team kopiëren van…</option>
            {ws.boards
              .filter((b) => b.slug !== meta.slug)
              .map((b) => (
                <option key={b.slug} value={b.slug}>
                  {b.title}
                </option>
              ))}
          </select>
        )}
        <button className="btn primary" onClick={() => setEditing({ member: { name: '' }, index: -1 })}>
          ＋ Teamlid
        </button>
      </div>
      <p className="muted small">
        Teamleden kun je bij elke kaart kiezen onder "Toegewezen aan". Ze krijgen een eigen kleur op het bord en komen terug in filters en
        swimlanes. Het team staat in <code>board.md</code> onder <code>team:</code>.
      </p>

      {unknownNames.length > 0 && (
        <div className="panel notice">
          <span>
            Op kaarten staan namen die nog geen teamlid zijn: <strong>{unknownNames.join(', ')}</strong>
          </span>
          <button className="btn small" onClick={() => saveTeam([...team, ...unknownNames.map((n) => ({ name: n, color: defaultColor(n) }))])}>
            Toevoegen aan team
          </button>
        </div>
      )}

      {team.length === 0 && unknownNames.length === 0 && (
        <div className="dl-empty">
          <p>Nog geen teamleden voor dit bord.</p>
          <div className="row center">
            {ws.settings.userName && (
              <button className="btn" onClick={() => saveTeam([{ name: ws.settings.userName, color: defaultColor(ws.settings.userName) }])}>
                Mezelf toevoegen ({ws.settings.userName})
              </button>
            )}
            <button className="btn primary" onClick={() => setEditing({ member: { name: '' }, index: -1 })}>
              ＋ Teamlid toevoegen
            </button>
          </div>
        </div>
      )}

      <div className="team-grid">
        {team.map((m, i) => {
          const st = stats(m.name)
          const total = st.perCol.reduce((s, c) => s + c.n, 0)
          const overWip = m.wipLimit !== undefined && st.open.length > m.wipLimit
          const overCap = activeSprint && m.capacity !== undefined && st.points > m.capacity
          return (
            <div key={m.name} className="member-card" style={{ ['--member' as string]: m.color ?? defaultColor(m.name) }}>
              <div className="member-head">
                <Avatar name={m.name} size={44} />
                <div className="member-id">
                  <div className="member-name">
                    {m.name}
                    {m.name === ws.settings.userName && <span className="tag">ik</span>}
                  </div>
                  {m.role && <div className="muted small">{m.role}</div>}
                  {m.email && (
                    <a className="small" onClick={() => void window.api.shell.openExternal(`mailto:${m.email}`)}>
                      ✉ {m.email}
                    </a>
                  )}
                </div>
                <button className="icon-btn" title="Bewerken" onClick={() => setEditing({ member: m, index: i })}>
                  ✎
                </button>
              </div>
              <div className="member-stats">
                <div className={overWip ? 'danger' : ''}>
                  <strong>{st.open.length}</strong>
                  {m.wipLimit !== undefined && <span className="muted">/{m.wipLimit}</span>}
                  <span className="muted small">open</span>
                </div>
                <div className={st.overdue ? 'danger' : ''}>
                  <strong>{st.overdue}</strong>
                  <span className="muted small">verlopen</span>
                </div>
                <div>
                  <strong>{st.done}</strong>
                  <span className="muted small">af</span>
                </div>
                {activeSprint && meta.settings.storyPoints && (
                  <div className={overCap ? 'danger' : ''}>
                    <strong>{st.points}</strong>
                    {m.capacity !== undefined && <span className="muted">/{m.capacity}</span>}
                    <span className="muted small">punten sprint</span>
                  </div>
                )}
              </div>
              {total > 0 && (
                <div className="member-bar" title={st.perCol.map((c) => `${meta.columns.find((x) => x.id === c.id)?.name}: ${c.n}`).join(' · ')}>
                  {st.perCol
                    .filter((c) => c.n)
                    .map((c) => (
                      <div key={c.id} style={{ flex: c.n, background: c.color ?? 'var(--muted)' }} />
                    ))}
                </div>
              )}
              {overWip && <div className="danger small">Meer open kaarten dan de persoonlijke limiet ({m.wipLimit})</div>}
              {overCap && <div className="danger small">Meer punten dan de capaciteit voor deze sprint ({m.capacity})</div>}
              {st.open.length > 0 && (
                <div className="member-cards">
                  {st.open.slice(0, 4).map((c) => (
                    <button key={c.id} className="subtask-row" onClick={() => useStore.getState().openCard(c.id)}>
                      <span className="col-dot" style={{ background: meta.columns.find((x) => x.id === c.column)?.color ?? 'var(--muted)' }} />
                      <span className="subtask-title">{c.title}</span>
                      {c.due && <span className={`small ${c.due < today ? 'danger' : 'muted'}`}>{c.due.slice(5).split('-').reverse().join('-')}</span>}
                    </button>
                  ))}
                  {st.open.length > 4 && <div className="muted small">+{st.open.length - 4} meer</div>}
                </div>
              )}
              <div className="row">
                <button className="btn small" onClick={() => showOnBoard(m.name)}>
                  Toon op bord
                </button>
              </div>
            </div>
          )
        })}
        {(team.length > 0 || unassigned.length > 0) && (
          <div className="member-card unassigned">
            <div className="member-head">
              <span className="avatar none" style={{ width: 44, height: 44, fontSize: 20 }}>
                ?
              </span>
              <div className="member-id">
                <div className="member-name">Niet toegewezen</div>
                <div className="muted small">open kaarten zonder persoon</div>
              </div>
            </div>
            <div className="member-stats">
              <div>
                <strong>{unassigned.length}</strong>
                <span className="muted small">open</span>
              </div>
            </div>
            {unassigned.length > 0 && (
              <div className="row">
                <button className="btn small" onClick={() => showOnBoard('')}>
                  Toon op bord
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {editing && (
        <MemberEditor
          member={editing.member}
          isNew={editing.index < 0}
          existing={team.map((m) => m.name)}
          showCapacity={meta.settings.sprintsEnabled && meta.settings.storyPoints}
          onClose={() => setEditing(null)}
          onDelete={() => {
            saveTeam(team.filter((_, j) => j !== editing.index))
            setEditing(null)
            toast(`${editing.member.name} uit het team gehaald (kaarten houden de naam)`)
          }}
          onSave={(m) => {
            if (editing.index < 0) saveTeam([...team, m])
            else {
              const old = team[editing.index]
              saveTeam(team.map((x, j) => (j === editing.index ? m : x)))
              if (old.name !== m.name) {
                const affected = board.cards.filter((c) => c.assignee === old.name)
                if (affected.length) void updateCards(affected.map((c) => ({ ...c, assignee: m.name })), 'teamlid hernoemen')
              }
            }
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

function MemberEditor(props: {
  member: TeamMember
  isNew: boolean
  existing: string[]
  showCapacity: boolean
  onClose(): void
  onSave(m: TeamMember): void
  onDelete(): void
}): JSX.Element {
  const [m, setM] = useState<TeamMember>({ ...props.member, color: props.member.color })
  const name = m.name.trim()
  const duplicate = name !== props.member.name && props.existing.includes(name)
  const valid = !!name && !duplicate
  const save = (): void => {
    if (valid) props.onSave({ ...m, name, color: m.color || defaultColor(name), role: m.role?.trim() || undefined, email: m.email?.trim() || undefined })
  }
  return (
    <Modal onClose={props.onClose} title={props.isNew ? 'Teamlid toevoegen' : 'Teamlid bewerken'}>
      <div className="modal-body form">
        <div className="row">
          <Avatar name={name || '?'} size={44} color={m.color || (name ? defaultColor(name) : undefined)} />
          <label style={{ flex: 1 }}>
            Naam
            <input className="input" autoFocus value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} />
          </label>
        </div>
        {duplicate && <div className="danger small">Er is al een teamlid met deze naam.</div>}
        {!props.isNew && name && name !== props.member.name && <div className="muted small">Kaarten van {props.member.name} worden meegenomen naar de nieuwe naam.</div>}
        <label>
          Rol (optioneel)
          <input className="input" list="roles" value={m.role ?? ''} onChange={(e) => setM({ ...m, role: e.target.value })} />
          <datalist id="roles">
            {ROLES.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
        <label>
          E-mail (optioneel)
          <input className="input" type="email" value={m.email ?? ''} onChange={(e) => setM({ ...m, email: e.target.value })} />
        </label>
        <div>
          <div className="prop-label">Kleur</div>
          <ColorPicker value={m.color} onChange={(v) => setM({ ...m, color: v || undefined })} />
        </div>
        <div className="row">
          <label className="inline">
            Max. open kaarten
            <input
              className="input tiny"
              type="number"
              min={0}
              placeholder="geen"
              value={m.wipLimit ?? ''}
              onChange={(e) => setM({ ...m, wipLimit: e.target.value === '' ? undefined : Number(e.target.value) })}
            />
          </label>
          {props.showCapacity && (
            <label className="inline">
              Capaciteit (punten/sprint)
              <input
                className="input tiny"
                type="number"
                min={0}
                placeholder="geen"
                value={m.capacity ?? ''}
                onChange={(e) => setM({ ...m, capacity: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </label>
          )}
        </div>
      </div>
      <div className="modal-foot">
        {!props.isNew && (
          <button className="btn danger" onClick={() => confirm(`${props.member.name} uit het team halen?`) && props.onDelete()}>
            Uit team halen
          </button>
        )}
        <span className="spacer" />
        <button className="btn" onClick={props.onClose}>
          Annuleren
        </button>
        <button className="btn primary" disabled={!valid} onClick={save}>
          {props.isNew ? 'Toevoegen' : 'Opslaan'}
        </button>
      </div>
    </Modal>
  )
}

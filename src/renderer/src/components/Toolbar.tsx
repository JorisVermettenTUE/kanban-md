import { useEffect, useRef, useState } from 'react'
import { useStore, View } from '../store'
import { Avatar, InlineEdit, Menu, PRIORITY_META } from './ui'
import { allAssignees, filterActive } from '../filter'
import { CardFilter, PRIORITIES, Priority, SwimlaneMode } from '@shared/types'

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'board', label: 'Bord', icon: '▥' },
  { id: 'list', label: 'Lijst', icon: '☰' },
  { id: 'calendar', label: 'Kalender', icon: '📅' },
  { id: 'deadlines', label: 'Deadlines', icon: '⏰' },
  { id: 'team', label: 'Team', icon: '👥' },
  { id: 'backlog', label: 'Sprints', icon: '🏃' },
  { id: 'stats', label: 'Statistiek', icon: '📈' }
]

export function Toolbar(): JSX.Element {
  const s = useStore()
  const board = s.board!
  const meta = board.meta
  const [showFilter, setShowFilter] = useState(false)
  const f = s.filter
  const sprintsOn = meta.settings.sprintsEnabled
  const activeSprint = board.sprints.find((x) => x.status === 'active')
  const today = new Date().toISOString().slice(0, 10)
  const weekAhead = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)
  const openEvents = board.events.filter((e) => !e.done && e.date)
  const overdueEvents = openEvents.filter((e) => (e.endDate ?? e.date) < today).length
  const soon = openEvents.filter((e) => e.date <= weekAhead).length

  const toggleIn = <T,>(arr: T[] | undefined, v: T): T[] =>
    arr?.includes(v) ? arr.filter((x) => x !== v) : [...(arr ?? []), v]
  const setF = (patch: Partial<CardFilter>): void => s.setFilter({ ...f, ...patch })

  const saveFilter = (): void => {
    const name = `Filter ${meta.settings.savedFilters.length + 1}`
    void s.saveMeta({ ...meta, settings: { ...meta.settings, savedFilters: [...meta.settings.savedFilters, { name, filter: f }] } })
    s.toast(`Filter opgeslagen als "${name}" (hernoemen kan bij Bordinstellingen)`)
  }

  return (
    <div className="toolbar">
      <div className="toolbar-row">
        <div className="board-name">
          <span className="board-icon big">{meta.icon || '▤'}</span>
          <InlineEdit value={meta.title} className="h1" onSave={(title) => void s.saveMeta({ ...meta, title })} />
        </div>
        <div className="views">
          {VIEWS.filter((v) => v.id !== 'backlog' || sprintsOn).map((v) => (
            <button key={v.id} className={`view-tab ${s.view === v.id ? 'active' : ''}`} onClick={() => s.setView(v.id)} title={v.label}>
              <span>{v.icon}</span> <span className="view-label">{v.label}</span>
              {v.id === 'deadlines' && soon > 0 && (
                <span className={`tab-badge ${overdueEvents > 0 ? 'danger' : ''}`} title={`${overdueEvents} verlopen, ${soon} binnen 7 dagen`}>
                  {soon}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="spacer" />
        {sprintsOn && s.view !== 'backlog' && (
          <select className="select" value={s.sprintFilter} onChange={(e) => s.setSprintFilter(e.target.value)} title="Sprint">
            <option value="active">{activeSprint ? `▶ ${activeSprint.name} (actief)` : 'Actieve sprint (geen)'}</option>
            <option value="all">Alle kaarten</option>
            <option value="backlog">Alleen niet-ingeplande kaarten</option>
            {board.sprints
              .filter((x) => x.status !== 'active')
              .map((x) => (
                <option key={x.slug} value={x.slug}>
                  {x.status === 'completed' ? '✓ ' : ''}
                  {x.name}
                </option>
              ))}
          </select>
        )}
        <input
          id="search-input"
          className="search"
          placeholder={`Zoeken… (${s.ws?.settings.shortcuts.search ?? '/'})`}
          value={f.text ?? ''}
          onChange={(e) => setF({ text: e.target.value })}
          onKeyDown={(e) => e.key === 'Escape' && (e.currentTarget.blur(), setF({ text: '' }))}
        />
        <button className={`btn ${filterActive(f) ? 'accent' : ''}`} onClick={() => setShowFilter(!showFilter)}>
          ⏷ Filter{filterActive(f) ? ' •' : ''}
        </button>
        <Menu button="⋯" title="Bordmenu">
          <button onClick={() => s.setModal('boardSettings', 'board')}>⚙ Bordinstellingen</button>
          <button onClick={() => s.setModal('boardSettings', 'columns')}>▥ Kolommen beheren</button>
          <button onClick={() => s.setModal('boardSettings', 'labels')}>🏷 Labels beheren</button>
          <button onClick={() => s.setModal('archive')}>🗄 Archief ({board.archived.length})</button>
          <button
            onClick={() => {
              const on = !meta.settings.sprintsEnabled
              void s.saveMeta({ ...meta, settings: { ...meta.settings, sprintsEnabled: on } })
              if (on) s.setView('backlog')
              s.toast(on ? 'Sprints aangezet: plan je werk in de Sprints-tab' : 'Sprints uitgezet (je sprints blijven bewaard)')
            }}
          >
            🏃 {meta.settings.sprintsEnabled ? 'Sprints uitzetten' : 'Sprints aanzetten'}
          </button>
          <hr />
          <button
            onClick={async () => {
              const p = await window.api.boards.exportMarkdown(meta.slug)
              if (p) s.toast(`Geëxporteerd naar ${p}`)
            }}
          >
            ⤓ Exporteren als één Markdown-bestand
          </button>
          <button
            onClick={async () => {
              const b = await window.api.boards.importTrello()
              if (b) {
                await s.refreshWorkspace()
                await s.selectBoard(b.slug)
                s.toast(`Trello-bord geïmporteerd (${b.cardCount} kaarten)`)
              }
            }}
          >
            ⤒ Trello-export importeren
          </button>
          <button onClick={() => void window.api.workspace.reveal()}>📂 Werkmap openen in Verkenner</button>
        </Menu>
      </div>

      {showFilter && (
        <div className="filter-bar">
          <FilterDropdown label="Labels" count={f.labels?.length}>
            {meta.labels.length === 0 && <div className="muted small fdrop-empty">Geen labels</div>}
            {meta.labels.map((l) => (
              <label key={l.id} className="fdrop-item">
                <input type="checkbox" checked={!!f.labels?.includes(l.id)} onChange={() => setF({ labels: toggleIn(f.labels, l.id) })} />
                <span className="dot" style={{ background: l.color }} /> {l.name}
              </label>
            ))}
          </FilterDropdown>
          <FilterDropdown label="Prioriteit" count={f.priorities?.length}>
            {PRIORITIES.map((p) => (
              <label key={p} className="fdrop-item">
                <input type="checkbox" checked={!!f.priorities?.includes(p)} onChange={() => setF({ priorities: toggleIn<Priority>(f.priorities, p) })} />
                <span style={{ color: PRIORITY_META[p].color }}>{PRIORITY_META[p].icon}</span> {PRIORITY_META[p].label}
              </label>
            ))}
          </FilterDropdown>
          <FilterDropdown label="Persoon" count={f.assignees?.length}>
            <label className="fdrop-item">
              <input type="checkbox" checked={!!f.assignees?.includes('')} onChange={() => setF({ assignees: toggleIn(f.assignees, '') })} />
              <span className="muted">Niet toegewezen</span>
            </label>
            {allAssignees(board).map((a) => (
              <label key={a} className="fdrop-item">
                <input type="checkbox" checked={!!f.assignees?.includes(a)} onChange={() => setF({ assignees: toggleIn(f.assignees, a) })} />
                <Avatar name={a} size={18} /> {a}
              </label>
            ))}
          </FilterDropdown>
          <FilterDropdown label="Deadline" count={f.due && f.due !== 'any' ? 1 : 0} valueLabel={DUE_LABELS[f.due ?? 'any']}>
            {(Object.keys(DUE_LABELS) as (keyof typeof DUE_LABELS)[]).map((v) => (
              <label key={v} className="fdrop-item">
                <input type="radio" name="due" checked={(f.due ?? 'any') === v} onChange={() => setF({ due: v })} /> {DUE_LABELS[v]}
              </label>
            ))}
          </FilterDropdown>
          <FilterDropdown label="Indeling" count={meta.settings.swimlanes !== 'none' ? 1 : 0} valueLabel={LANE_LABELS[meta.settings.swimlanes]}>
            {(Object.keys(LANE_LABELS) as SwimlaneMode[]).map((v) => (
              <label key={v} className="fdrop-item">
                <input
                  type="radio"
                  name="lanes"
                  checked={meta.settings.swimlanes === v}
                  onChange={() => void s.saveMeta({ ...meta, settings: { ...meta.settings, swimlanes: v } })}
                />{' '}
                {LANE_LABELS[v]}
              </label>
            ))}
          </FilterDropdown>
          <FilterDropdown label="★ Opgeslagen">
            {meta.settings.savedFilters.length === 0 && <div className="muted small fdrop-empty">Nog geen opgeslagen filters</div>}
            {meta.settings.savedFilters.map((sf, i) => (
              <button key={i} className="fdrop-item" onClick={() => s.setFilter(sf.filter)}>
                ★ {sf.name}
              </button>
            ))}
            {filterActive(f) && (
              <>
                <hr />
                <button className="fdrop-item" onClick={saveFilter}>
                  ＋ Huidig filter opslaan
                </button>
              </>
            )}
          </FilterDropdown>
          {filterActive(f) && (
            <button className="btn small" onClick={() => s.setFilter({})}>
              ✕ Wissen
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const DUE_LABELS = { any: 'Alle', overdue: 'Verlopen', week: 'Binnen 7 dagen', none: 'Geen deadline' } as const
const LANE_LABELS: Record<SwimlaneMode, string> = { none: 'Geen rijen', assignee: 'Rij per persoon', priority: 'Rij per prioriteit', label: 'Rij per label' }

/** Knop met uitklaplijst; blijft open tijdens het aanvinken, sluit bij klik buiten of Esc. */
function FilterDropdown(props: { label: string; count?: number; valueLabel?: string; children: React.ReactNode }): JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])
  const active = !!props.count
  return (
    <div className="fdrop" ref={ref}>
      <button className={`fdrop-btn ${active ? 'on' : ''} ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}>
        {props.label}
        {active && (props.valueLabel ? `: ${props.valueLabel}` : ` · ${props.count}`)}
        <span className="fdrop-caret">▾</span>
      </button>
      {open && <div className="menu fdrop-menu">{props.children}</div>}
    </div>
  )
}

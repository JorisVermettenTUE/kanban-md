import { useState } from 'react'
import { useStore, View } from '../store'
import { InlineEdit, Menu, PRIORITY_META } from './ui'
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
          <button onClick={() => s.setModal('boardSettings', 'fields')}>🧾 Eigen velden</button>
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
          <div className="filter-group">
            <span className="muted small">Labels</span>
            {meta.labels.map((l) => (
              <button
                key={l.id}
                className={`chip ${f.labels?.includes(l.id) ? 'on' : ''}`}
                style={{ ['--chip' as string]: l.color }}
                onClick={() => setF({ labels: toggleIn(f.labels, l.id) })}
              >
                {l.name}
              </button>
            ))}
          </div>
          <div className="filter-group">
            <span className="muted small">Prioriteit</span>
            {PRIORITIES.map((p) => (
              <button
                key={p}
                className={`chip ${f.priorities?.includes(p) ? 'on' : ''}`}
                style={{ ['--chip' as string]: PRIORITY_META[p].color }}
                onClick={() => setF({ priorities: toggleIn<Priority>(f.priorities, p) })}
              >
                {PRIORITY_META[p].icon} {PRIORITY_META[p].label}
              </button>
            ))}
          </div>
          {allAssignees(board).length > 0 && (
            <div className="filter-group">
              <span className="muted small">Persoon</span>
              {allAssignees(board).map((a) => (
                <button
                  key={a}
                  className={`chip ${f.assignees?.includes(a) ? 'on' : ''}`}
                  onClick={() => setF({ assignees: toggleIn(f.assignees, a) })}
                >
                  @{a}
                </button>
              ))}
            </div>
          )}
          <div className="filter-group">
            <span className="muted small">Deadline</span>
            {(
              [
                ['any', 'Alle'],
                ['overdue', 'Verlopen'],
                ['week', 'Binnen 7 dagen'],
                ['none', 'Geen deadline']
              ] as const
            ).map(([v, l]) => (
              <button key={v} className={`chip ${(f.due ?? 'any') === v ? 'on' : ''}`} onClick={() => setF({ due: v })}>
                {l}
              </button>
            ))}
          </div>
          <div className="filter-group">
            <span className="muted small">Swimlanes</span>
            <select
              className="select"
              value={meta.settings.swimlanes}
              onChange={(e) =>
                void s.saveMeta({ ...meta, settings: { ...meta.settings, swimlanes: e.target.value as SwimlaneMode } })
              }
            >
              <option value="none">Geen</option>
              <option value="assignee">Per persoon</option>
              <option value="priority">Per prioriteit</option>
              <option value="label">Per label</option>
            </select>
          </div>
          <div className="filter-group">
            {meta.settings.savedFilters.map((sf, i) => (
              <button key={i} className="chip saved" onClick={() => s.setFilter(sf.filter)} title="Opgeslagen filter toepassen">
                ★ {sf.name}
              </button>
            ))}
            {filterActive(f) && (
              <>
                <button className="btn small" onClick={saveFilter}>
                  ★ Opslaan
                </button>
                <button className="btn small" onClick={() => s.setFilter({})}>
                  Wissen
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

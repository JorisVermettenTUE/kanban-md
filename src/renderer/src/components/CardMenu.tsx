import { useCallback, useState } from 'react'
import type { Card, Priority } from '@shared/types'
import { PRIORITIES } from '@shared/types'
import { useStore } from '../store'
import { ContextMenu } from './ContextMenu'
import { AssigneePicker } from './AssigneePicker'
import { PRIORITY_META, textColorFor } from './ui'
import { startTimer, stopTimer } from '../timer'
import { addToGoogle, addToOutlook } from '../calendar'

function plusDays(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Menu per kaart: rechtsklik / twee-vingerklik of de ⋯-knop op een kaart. */
export function CardMenu(): JSX.Element | null {
  const menu = useStore((s) => s.cardMenu)
  const board = useStore((s) => s.board)
  const close = useStore((s) => s.closeCardMenu)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const onClose = useCallback(() => {
    setConfirmDelete(false)
    close()
  }, [close])

  if (!menu || !board) return null
  const card = board.cards.find((c) => c.id === menu.id) ?? board.archived.find((c) => c.id === menu.id)
  if (!card) return null
  const s = useStore.getState()
  const meta = board.meta
  const patch = (p: Partial<Card>, label: string): void => {
    const cur = useStore.getState().board?.cards.find((c) => c.id === card.id) ?? card
    void s.updateCard({ ...cur, ...p }, label)
  }
  const run = (fn: () => void) => () => {
    onClose()
    fn()
  }

  return (
    <ContextMenu x={menu.x} y={menu.y} onClose={onClose} className="card-menu" deps={[confirmDelete, menu.id]}>
      <div className="context-title" title={card.title}>
        {card.title}
      </div>
      {confirmDelete ? (
        <div className="confirm-box">
          <p>
            <strong>{card.title}</strong> verwijderen?
          </p>
          <p className="muted small">Het bestand en de bijlagen gaan naar .trash; Ctrl+Z zet ze terug.</p>
          <div className="row">
            <button className="btn small" onClick={() => setConfirmDelete(false)}>
              Annuleren
            </button>
            <button className="btn small danger-solid" autoFocus onClick={run(() => void s.deleteCard(card.id))}>
              Verwijderen
            </button>
          </div>
        </div>
      ) : (
        <>
          <button onClick={run(() => s.openCard(card.id))}>↗ Openen</button>

          <div className="menu-section">Verplaatsen naar</div>
          <div className="menu-chips">
            {meta.columns.map((c) => (
              <button
                key={c.id}
                className={`menu-chip ${card.column === c.id ? 'on' : ''}`}
                style={{ ['--chip' as string]: c.color ?? 'var(--muted)' }}
                onClick={run(() => card.column !== c.id && patch({ column: c.id, archived: undefined }, 'verplaatsen'))}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="menu-section">Prioriteit</div>
          <div className="seg-grid cols-5 menu-grid">
            <button className={!card.priority ? 'on' : ''} onClick={run(() => patch({ priority: undefined }, 'prioriteit'))}>
              <span className="seg-icon">—</span>
              <span className="seg-label">Geen</span>
            </button>
            {PRIORITIES.map((p) => (
              <button
                key={p}
                className={card.priority === p ? 'on' : ''}
                style={card.priority === p ? { background: PRIORITY_META[p].color, color: '#fff' } : { color: PRIORITY_META[p].color }}
                onClick={run(() => patch({ priority: p as Priority }, 'prioriteit'))}
              >
                <span className="seg-icon">{PRIORITY_META[p].icon}</span>
                <span className="seg-label">{PRIORITY_META[p].label}</span>
              </button>
            ))}
          </div>

          <div className="menu-section">Toewijzen aan</div>
          <div className="menu-pad">
            <AssigneePicker value={card.assignee} onChange={(a) => { patch({ assignee: a }, 'toewijzen'); onClose() }} />
          </div>

          {meta.labels.length > 0 && (
            <>
              <div className="menu-section">Labels</div>
              <div className="menu-chips">
                {meta.labels.map((l) => {
                  const on = card.labels.includes(l.id)
                  return (
                    <button
                      key={l.id}
                      className="label toggle"
                      style={on ? { background: l.color, color: textColorFor(l.color), borderColor: l.color } : { borderColor: l.color }}
                      onClick={() => patch({ labels: on ? card.labels.filter((x) => x !== l.id) : [...card.labels, l.id] }, 'labels')}
                    >
                      {l.name}
                    </button>
                  )
                })}
              </div>
            </>
          )}

          <div className="menu-section">Deadline</div>
          <div className="menu-chips">
            {(
              [
                ['Vandaag', 0],
                ['Morgen', 1],
                ['Over 1 week', 7]
              ] as const
            ).map(([l, n]) => (
              <button key={l} className={`menu-chip ${card.due === plusDays(n) ? 'on' : ''}`} onClick={run(() => patch({ due: plusDays(n) }, 'deadline'))}>
                {l}
              </button>
            ))}
            <input type="date" className="input tiny-date" value={card.due ?? ''} onChange={(e) => patch({ due: e.target.value || undefined }, 'deadline')} />
            {card.due && (
              <button className="menu-chip" onClick={run(() => patch({ due: undefined }, 'deadline'))}>
                ✕ wissen
              </button>
            )}
          </div>
          {card.due && (
            <div className="menu-chips">
              <button className="menu-chip" onClick={run(() => addToGoogle({ title: card.title, date: card.due!, details: `Kaart op bord ${meta.title} (Kanban MD)` }))}>
                📅 Google Agenda
              </button>
              <button className="menu-chip" onClick={run(() => addToOutlook({ title: card.title, date: card.due!, details: `Kaart op bord ${meta.title} (Kanban MD)` }, card.id))}>
                📥 Outlook (.ics)
              </button>
            </div>
          )}

          {meta.settings.sprintsEnabled && board.sprints.some((x) => x.status !== 'completed') && (
            <>
              <div className="menu-section">Sprint</div>
              <div className="menu-chips">
                <button className={`menu-chip ${!card.sprint ? 'on' : ''}`} onClick={run(() => patch({ sprint: undefined }, 'sprint'))}>
                  Niet ingepland
                </button>
                {board.sprints
                  .filter((x) => x.status !== 'completed')
                  .map((x) => (
                    <button key={x.slug} className={`menu-chip ${card.sprint === x.slug ? 'on' : ''}`} onClick={run(() => patch({ sprint: x.slug }, 'sprint'))}>
                      {x.status === 'active' ? '▶ ' : ''}
                      {x.name}
                    </button>
                  ))}
              </div>
            </>
          )}

          <hr />
          <button onClick={run(() => s.openFocus(card.id))}>🎯 Focusmodus</button>
          {card.timerStart ? (
            <button onClick={run(() => void stopTimer(card.id))}>■ Timer stoppen</button>
          ) : (
            <>
              <button onClick={run(() => void startTimer(card.id))}>▶ Timer starten</button>
              <button onClick={run(() => void startTimer(card.id, 'pomodoro'))}>🍅 Pomodoro starten</button>
            </>
          )}
          <button
            onClick={run(async () => {
              const sub = await s.createCard({ title: 'Nieuwe subtaak', column: meta.columns[0]?.id, parent: card.id, sprint: card.sprint })
              if (sub) s.openCard(sub.id)
            })}
          >
            ⑂ Subtaak toevoegen
          </button>
          <button onClick={run(() => void s.duplicateCard(card.id))}>⧉ Dupliceren</button>
          <button
            onClick={run(() => {
              void navigator.clipboard.writeText(`[[${card.title}]]`)
              s.toast('Kaartlink gekopieerd')
            })}
          >
            🔗 Kaartlink kopiëren
          </button>
          <button onClick={run(() => s.boardSlug && void window.api.cards.reveal(s.boardSlug, card))}>📄 Toon .md-bestand</button>
          <hr />
          {card.archived ? (
            <button onClick={run(() => void s.restoreCard(card.id))}>↺ Herstellen uit archief</button>
          ) : (
            <button onClick={run(() => void s.archiveCard(card.id))}>🗄 Archiveren</button>
          )}
          <button className="danger" onClick={() => setConfirmDelete(true)}>
            🗑 Verwijderen…
          </button>
        </>
      )}
    </ContextMenu>
  )
}

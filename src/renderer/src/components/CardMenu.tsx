import { useCallback, useState } from 'react'
import type { Card, Priority } from '@shared/types'
import { PRIORITIES } from '@shared/types'
import { useStore } from '../store'
import { ContextMenu } from './ContextMenu'
import { deleteConfirmSkipped, PRIORITY_META, setDeleteConfirmSkipped } from './ui'
import { myPlan, todayIso } from '@shared/util'
import { DUE_PRESETS, plusDays } from '../quickparse'

/** Snelmenu per kaart (rechtsklik / twee-vingerklik of ⋯): alleen de snelle acties; de rest staat in het kaartvenster. */
export function CardMenu(): JSX.Element | null {
  const menu = useStore((s) => s.cardMenu)
  const board = useStore((s) => s.board)
  const close = useStore((s) => s.closeCardMenu)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [skipNext, setSkipNext] = useState(false)
  const onClose = useCallback(() => {
    setConfirmDelete(false)
    setSkipNext(false)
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
          <p className="muted small">De kaart en zijn bijlagen gaan naar de prullenbak (.trash). Met Ctrl+Z zet je ze terug.</p>
          <label className="check-row small">
            <input type="checkbox" checked={skipNext} onChange={(e) => setSkipNext(e.target.checked)} />
            Niet meer vragen
          </label>
          <div className="row">
            <button className="btn small" onClick={() => setConfirmDelete(false)}>
              Annuleren
            </button>
            <button
              className="btn small danger-solid"
              autoFocus
              onClick={run(() => {
                if (skipNext) setDeleteConfirmSkipped(true)
                void s.deleteCard(card.id)
              })}
            >
              Verwijderen
            </button>
          </div>
        </div>
      ) : (
        <>
          <button onClick={run(() => s.openCard(card.id))}>↗ Openen</button>
          {!card.archived && (
            <button onClick={run(() => void s.toggleMyDay(card.id))}>
              ☀️ {myPlan(card, s.ws?.settings.userName ?? '')?.date === todayIso() ? 'Van mijn dag halen' : 'Op mijn dag zetten'}
            </button>
          )}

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

          <div className="menu-section">Deadline</div>
          <div className="menu-chips">
            {DUE_PRESETS.map(([l, n]) => (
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
          <hr />
          {card.archived ? (
            <button onClick={run(() => void s.restoreCard(card.id))}>↺ Herstellen uit archief</button>
          ) : (
            <button onClick={run(() => void s.archiveCard(card.id))}>🗄 Archiveren</button>
          )}
          <button className="danger" onClick={deleteConfirmSkipped() ? run(() => void s.deleteCard(card.id)) : () => setConfirmDelete(true)}>
            🗑 Verwijderen…
          </button>
        </>
      )}
    </ContextMenu>
  )
}

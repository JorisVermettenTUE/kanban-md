import { memo } from 'react'
import type { BoardData, Card } from '@shared/types'
import { checklistStats, splitBody } from '@shared/body'
import { formatDuration } from '@shared/util'
import { Avatar, formatDate, isImage, PRIORITY_META, textColorFor } from './ui'
import { dueState } from '../filter'

export const CardTile = memo(function CardTile(props: {
  card: Card
  board: BoardData
  boardSlug: string
  onOpen?(): void
  dragging?: boolean
}): JSX.Element {
  const { card, board } = props
  const meta = board.meta
  const d = meta.settings.cardDisplay
  const col = meta.columns.find((c) => c.id === card.column)
  const isDone = !!col?.done
  const cl = checklistStats(card.body)
  const { description, comments } = splitBody(card.body)
  const due = dueState(card.due, isDone)
  const coverIsImage = card.cover && isImage(card.cover) && card.attachments.includes(card.cover)
  const subtasks = board.cards.filter((c) => c.parent === card.id)
  const subDone = subtasks.filter((c) => meta.columns.find((x) => x.id === c.column)?.done).length
  const parent = card.parent ? board.cards.find((c) => c.id === card.parent) : undefined
  const tracked = card.timeLog.reduce((sum, e) => sum + (Date.parse(e.end) - Date.parse(e.start)), 0)
  const sprint = card.sprint ? board.sprints.find((s) => s.slug === card.sprint) : undefined
  const cardFields = meta.fields.filter((f) => f.showOnCard && card.fields[f.id] !== undefined && card.fields[f.id] !== '')

  return (
    <div
      className={`card ${props.dragging ? 'dragging' : ''} ${isDone ? 'is-done' : ''} prio-${card.priority ?? 'none'}`}
      onClick={props.onOpen}
      data-card-id={card.id}
    >
      {d.cover && card.cover && (
        coverIsImage ? (
          <img className="card-cover-img" src={window.api.attachments.url(props.boardSlug, card.id, card.cover)} alt="" draggable={false} />
        ) : !isImage(card.cover) ? (
          <div className="card-cover" style={{ background: card.cover }} />
        ) : null
      )}
      {d.labels && card.labels.length > 0 && (
        <div className="card-labels">
          {card.labels.map((id) => {
            const l = meta.labels.find((x) => x.id === id)
            const bg = l?.color ?? '#888'
            return (
              <span key={id} className="label" style={{ background: bg, color: textColorFor(bg) }}>
                {l?.name ?? id}
              </span>
            )
          })}
        </div>
      )}
      {parent && <div className="card-parent muted small">↳ {parent.title}</div>}
      <div className="card-title">{card.title}</div>
      {d.description && description && <div className="card-desc muted small">{description.replace(/[#*_`>\-[\]]/g, '').slice(0, 140)}</div>}
      {cardFields.length > 0 && (
        <div className="card-fields">
          {cardFields.map((f) => (
            <span key={f.id} className="field-pill small">
              {f.name}: {f.type === 'checkbox' ? (card.fields[f.id] ? '✓' : '✗') : String(card.fields[f.id])}
            </span>
          ))}
        </div>
      )}
      <div className="card-badges">
        {d.priority && card.priority && (
          <span className="badge" style={{ color: PRIORITY_META[card.priority].color }} title={`Prioriteit: ${PRIORITY_META[card.priority].label}`}>
            {PRIORITY_META[card.priority].icon}
          </span>
        )}
        {d.due && card.due && (
          <span className={`badge due ${due ?? ''}`} title="Deadline">
            🕑 {formatDate(card.due)}
          </span>
        )}
        {d.checklist && cl.total > 0 && (
          <span className={`badge ${cl.done === cl.total ? 'complete' : ''}`} title="Checklist">
            ☑ {cl.done}/{cl.total}
          </span>
        )}
        {subtasks.length > 0 && (
          <span className={`badge ${subDone === subtasks.length ? 'complete' : ''}`} title="Subtaken">
            ⑂ {subDone}/{subtasks.length}
          </span>
        )}
        {d.attachments && card.attachments.length > 0 && (
          <span className="badge" title="Bijlagen">
            📎 {card.attachments.length}
          </span>
        )}
        {d.comments && comments.length > 0 && (
          <span className="badge" title="Opmerkingen">
            💬 {comments.length}
          </span>
        )}
        {card.timerStart && <span className="badge timer-on" title="Timer loopt">⏱</span>}
        {!card.timerStart && tracked > 0 && (
          <span className="badge" title="Geregistreerde tijd">
            ⏱ {formatDuration(tracked)}
          </span>
        )}
        {sprint && board.meta.settings.sprintsEnabled && (
          <span className="badge" title="Sprint">
            🏃 {sprint.name}
          </span>
        )}
        {d.points && meta.settings.storyPoints && card.points !== undefined && (
          <span className="badge points" title="Story points">
            {card.points}
          </span>
        )}
        <span className="spacer" />
        {d.assignee && card.assignee && <Avatar name={card.assignee} />}
      </div>
      {cl.total > 0 && d.checklist && (
        <div className="progress">
          <div style={{ width: `${(cl.done / cl.total) * 100}%` }} />
        </div>
      )}
    </div>
  )
})

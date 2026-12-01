import { useState } from 'react'
import { useStore } from '../store'
import { allAssignees } from '../filter'
import { Avatar } from './ui'

/** Kies een teamlid (of iemand anders) om een kaart aan toe te wijzen. */
export function AssigneePicker(props: { value?: string; onChange(v: string | undefined): void; compact?: boolean }): JSX.Element {
  const board = useStore((s) => s.board)!
  const userName = useStore((s) => s.ws?.settings.userName ?? '')
  const setView = useStore((s) => s.setView)
  const openCard = useStore((s) => s.openCard)
  const [other, setOther] = useState(false)
  const [draft, setDraft] = useState('')
  const team = board.meta.team
  // teamleden eerst, daarna jijzelf en namen die al op kaarten staan
  const names = [...new Set([...allAssignees(board), userName].filter(Boolean))]
  const people = team.length ? names.filter((n) => team.some((m) => m.name === n) || n === props.value) : names

  const commit = (): void => {
    const v = draft.trim()
    setOther(false)
    setDraft('')
    if (v) props.onChange(v)
  }

  return (
    <div className={`assignee-picker ${props.compact ? 'compact' : ''}`}>
      <div className="assignee-options">
        <button className={`assignee-opt ${!props.value ? 'on' : ''}`} onClick={() => props.onChange(undefined)} title="Niemand">
          <span className="avatar none">–</span>
          {!props.compact && <span>Niemand</span>}
        </button>
        {people.map((n) => {
          const m = team.find((x) => x.name === n)
          return (
            <button key={n} className={`assignee-opt ${props.value === n ? 'on' : ''}`} onClick={() => props.onChange(n)} title={m?.role ? `${n} · ${m.role}` : n}>
              <Avatar name={n} size={22} />
              {!props.compact && (
                <span className="assignee-name">
                  {n}
                  {n === userName ? ' (ik)' : ''}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {other ? (
        <input
          className="input"
          autoFocus
          placeholder="Naam en Enter"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') {
              e.stopPropagation()
              setOther(false)
            }
          }}
        />
      ) : (
        <div className="row small">
          <button className="link-btn small" onClick={() => setOther(true)}>
            ＋ iemand anders
          </button>
          {!team.length && !props.compact && (
            <button
              className="link-btn small"
              onClick={() => {
                openCard(null)
                setView('team')
              }}
            >
              👥 team instellen
            </button>
          )}
        </div>
      )}
    </div>
  )
}

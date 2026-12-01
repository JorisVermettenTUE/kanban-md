import { useEffect, useMemo, useState } from 'react'
import type { Card } from '@shared/types'
import { addChecklistItem, checklistItems, toggleChecklistItem } from '@shared/body'
import { formatDuration } from '@shared/util'
import { useStore } from '../store'
import { focusedTodayMs, mmss, startTimer, stopTimer, useNow } from '../timer'
import { Avatar, PRIORITY_META } from './ui'

/**
 * Focusmodus: één kaart, een grote timer (pomodoro of vrij), de checklist en verder niets.
 * Werkt met dezelfde timer/pomodoro als de rest van de app (tijd komt in de kaart).
 */
export function FocusMode(): JSX.Element | null {
  const focus = useStore((s) => s.focus)!
  const board = useStore((s) => s.board)!
  const settings = useStore((s) => s.ws!.settings)
  const brk = useStore((s) => s.pomoBreak)
  const nextFor = useStore((s) => s.pomoNext)
  const { closeFocus, openFocus, updateCard, setPomoBreak, setPomoNext, openCard } = useStore.getState()
  const [newItem, setNewItem] = useState('')
  const [picker, setPicker] = useState(!focus.cardId)

  const card = focus.cardId ? board.cards.find((c) => c.id === focus.cardId) : undefined
  const running = board.cards.find((c) => c.timerStart)
  const workMs = settings.pomodoroWork * 60000
  const now = useNow(true)
  const doneCols = useMemo(() => new Set(board.meta.columns.filter((c) => c.done).map((c) => c.id)), [board.meta.columns])
  const doneCol = board.meta.columns.find((c) => c.done)

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const typing = (e.target as HTMLElement)?.tagName === 'INPUT'
      if (e.key === 'Escape') {
        // Esc sluit altijd (de timer loopt door in de zwevende timer)
        e.stopPropagation()
        closeFocus()
      } else if (e.key === ' ' && !typing && card) {
        e.preventDefault()
        if (card.timerStart) void stopTimer(card.id)
        else void startTimer(card.id, 'pomodoro')
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [card, picker, closeFocus])

  const todayMs = focusedTodayMs(board.cards, now)
  const candidates = board.cards
    .filter((c) => !doneCols.has(c.column))
    .sort((a, b) => {
      const ra = (a.assignee === settings.userName ? 0 : 1) + (a.priority === 'urgent' ? -2 : a.priority === 'high' ? -1 : 0)
      const rb = (b.assignee === settings.userName ? 0 : 1) + (b.priority === 'urgent' ? -2 : b.priority === 'high' ? -1 : 0)
      return ra - rb || (a.due ?? '9999').localeCompare(b.due ?? '9999')
    })

  // ---------- timerstatus ----------
  let mode: 'idle' | 'pomo' | 'free' | 'other' | 'break' | 'next' = 'idle'
  if (running && card && running.id === card.id) mode = running.timerMode === 'pomodoro' ? 'pomo' : 'free'
  else if (running) mode = 'other'
  else if (brk) mode = 'break'
  else if (nextFor && card && nextFor === card.id) mode = 'next'

  const elapsed = running ? Math.max(0, now - Date.parse(running.timerStart!)) : 0
  let big = '00:00'
  let pct = 0
  let caption = 'Klaar om te beginnen'
  if (mode === 'pomo') {
    big = mmss(workMs - elapsed)
    pct = Math.min(1, elapsed / workMs)
    caption = `Pomodoro ${(card?.pomodoros ?? 0) + 1} · focus`
  } else if (mode === 'free') {
    big = mmss(elapsed)
    pct = (elapsed % 3600000) / 3600000
    caption = 'Vrije timer loopt'
  } else if (mode === 'break' && brk) {
    big = mmss(brk.until - now)
    pct = 1 - Math.max(0, brk.until - now) / (brk.minutes * 60000)
    caption = brk.long ? 'Lange pauze — even weg van het scherm' : 'Korte pauze'
  } else if (mode === 'next') {
    big = mmss(workMs)
    caption = 'Pauze voorbij — volgende pomodoro?'
  } else if (mode === 'other' && running) {
    big = running.timerMode === 'pomodoro' ? mmss(workMs - elapsed) : mmss(elapsed)
    caption = `Timer loopt op "${running.title}"`
  } else big = mmss(workMs)

  const R = 120
  const C = 2 * Math.PI * R
  const ringColor = mode === 'break' ? 'var(--ok)' : mode === 'free' ? 'var(--accent)' : 'var(--danger)'

  const items = card ? checklistItems(card.body) : []
  const patch = (p: Partial<Card>, label: string): void => {
    const cur = useStore.getState().board?.cards.find((c) => c.id === card?.id)
    if (cur) void updateCard({ ...cur, ...p }, label)
  }

  return (
    <div className="focus-overlay">
      <div className="focus-top">
        <span className="muted">🎯 Focusmodus · meldingen gepauzeerd</span>
        <span className="spacer" />
        <span className="muted small" title="Vandaag op dit bord geregistreerd">
          Vandaag gefocust: <strong>{formatDuration(todayMs)}</strong>
        </span>
        <button className="btn small" onClick={closeFocus} title="Sluiten (Esc) — de timer loopt door">
          ✕ Sluiten
        </button>
      </div>

      {picker || !card ? (
        <div className="focus-picker">
          <h2>Waar wil je je op focussen?</h2>
          <p className="muted">Jouw kaarten en de hoogste prioriteit staan bovenaan.</p>
          <div className="focus-picker-list">
            {candidates.length === 0 && <p className="muted">Geen open kaarten op dit bord.</p>}
            {candidates.slice(0, 30).map((c) => {
              const col = board.meta.columns.find((x) => x.id === c.column)
              return (
                <button
                  key={c.id}
                  className="focus-pick"
                  onClick={() => {
                    openFocus(c.id)
                    setPicker(false)
                  }}
                >
                  <span className="col-dot" style={{ background: col?.color ?? 'var(--muted)' }} />
                  <span className="focus-pick-title">{c.title}</span>
                  {c.priority && <span style={{ color: PRIORITY_META[c.priority].color }}>{PRIORITY_META[c.priority].icon}</span>}
                  {c.due && <span className="muted small">{c.due.slice(5).split('-').reverse().join('-')}</span>}
                  {c.assignee && <Avatar name={c.assignee} size={20} />}
                  <span className="muted small">{col?.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="focus-main">
          <div className="focus-timer">
            <svg viewBox="0 0 280 280" className="focus-ring">
              <circle cx="140" cy="140" r={R} className="focus-ring-bg" />
              <circle
                cx="140"
                cy="140"
                r={R}
                className="focus-ring-fg"
                style={{ stroke: ringColor, strokeDasharray: C, strokeDashoffset: C * (1 - pct) }}
              />
            </svg>
            <div className="focus-time">
              <div className="mono">{big}</div>
              <div className="muted small">{caption}</div>
            </div>
          </div>

          <div className="focus-controls">
            {mode === 'pomo' || mode === 'free' ? (
              <button className="btn big danger" onClick={() => void stopTimer(card.id)}>
                ■ Stoppen
              </button>
            ) : mode === 'break' ? (
              <button className="btn big" onClick={() => { setPomoBreak(null); void startTimer(card.id, 'pomodoro') }}>
                ⏭ Pauze overslaan
              </button>
            ) : (
              <>
                <button className="btn big primary" onClick={() => { setPomoNext(null); void startTimer(card.id, 'pomodoro') }}>
                  🍅 Pomodoro ({settings.pomodoroWork} min)
                </button>
                <button className="btn big" onClick={() => void startTimer(card.id)}>
                  ▶ Vrije timer
                </button>
              </>
            )}
          </div>
          <div className="muted small">Spatiebalk = starten/stoppen · Esc = sluiten (de timer loopt door)</div>

          <div className="focus-card">
            <div className="focus-card-head">
              <h1>{card.title}</h1>
              <button className="btn small" onClick={() => setPicker(true)}>
                ⇄ Andere kaart
              </button>
            </div>
            <div className="dl-meta">
              <span>in {board.meta.columns.find((c) => c.id === card.column)?.name}</span>
              {card.priority && <span style={{ color: PRIORITY_META[card.priority].color }}>{PRIORITY_META[card.priority].icon} {PRIORITY_META[card.priority].label}</span>}
              {card.due && <span>🕑 {card.due}</span>}
              <span>⏱ {formatDuration(card.timeLog.reduce((s, e) => s + Date.parse(e.end) - Date.parse(e.start), 0) + (mode === 'pomo' || mode === 'free' ? elapsed : 0))} totaal</span>
              {(card.pomodoros ?? 0) > 0 && <span>🍅 {card.pomodoros}</span>}
            </div>

            <div className="focus-checklist">
              {items.map((it, i) => (
                <label key={i} className={`focus-item ${it.done ? 'done' : ''}`}>
                  <input type="checkbox" checked={it.done} onChange={() => patch({ body: toggleChecklistItem(useStore.getState().board!.cards.find((c) => c.id === card.id)!.body, i) }, 'checklist')} />
                  <span>{it.text || <em className="muted">(leeg)</em>}</span>
                </label>
              ))}
              <input
                className="input"
                placeholder={items.length ? 'Nog een stap toevoegen…' : 'Deel je taak op in kleine stappen: typ een stap en druk Enter'}
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newItem.trim()) {
                    const cur = useStore.getState().board!.cards.find((c) => c.id === card.id)!
                    patch({ body: addChecklistItem(cur.body, newItem.trim()) }, 'checklist')
                    setNewItem('')
                  }
                }}
              />
            </div>

            <div className="row">
              <button className="btn small" onClick={() => { closeFocus(); openCard(card.id) }}>
                ↗ Kaart openen
              </button>
              {doneCol && card.column !== doneCol.id && (
                <button
                  className="btn small primary"
                  onClick={async () => {
                    if (card.timerStart) await stopTimer(card.id)
                    patch({ column: doneCol.id }, 'afgerond in focus')
                    setPicker(true)
                  }}
                >
                  ✓ Klaar → naar "{doneCol.name}"
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

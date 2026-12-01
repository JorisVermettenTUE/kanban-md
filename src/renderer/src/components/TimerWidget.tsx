import { useEffect, useRef } from 'react'
import { useStore } from '../store'
import { beep, finishEntry, mmss, notify, startTimer, stopTimer, useNow } from '../timer'

/**
 * Zwevende timer rechtsonder (lopende tijdregistratie of pomodoro, plus pauzes).
 * Bevat ook de logica voor het einde van een pomodoro/pauze, dus blijft altijd gemount;
 * in de focusmodus toont hij zichzelf niet (het focusscherm laat dezelfde timer groot zien).
 */
export function TimerWidget(): JSX.Element | null {
  const board = useStore((s) => s.board)
  const settings = useStore((s) => s.ws?.settings)
  const focus = useStore((s) => s.focus)
  const brk = useStore((s) => s.pomoBreak)
  const nextFor = useStore((s) => s.pomoNext)
  const { openCard, openFocus, setPomoBreak, setPomoNext } = useStore.getState()
  const finishing = useRef(false)

  const running = board?.cards.find((c) => c.timerStart)
  const workMs = (settings?.pomodoroWork ?? 25) * 60000
  const now = useNow(!!running || !!brk)

  // einde van een pomodoro → registreren en pauze starten
  useEffect(() => {
    if (!running || running.timerMode !== 'pomodoro' || finishing.current) return
    const start = Date.parse(running.timerStart!)
    if (now - start < workMs) return
    finishing.current = true
    const done = finishEntry(running, { completedPomodoro: true, end: new Date(start + workMs).toISOString() })
    void useStore
      .getState()
      .updateCard(done, 'pomodoro voltooid')
      .finally(() => (finishing.current = false))
    const long = (done.pomodoros ?? 0) % 4 === 0
    const mins = long ? settings?.pomodoroLongBreak ?? 15 : settings?.pomodoroBreak ?? 5
    setPomoBreak({ until: Date.now() + mins * 60000, long, cardId: running.id, minutes: mins })
    if (settings?.pomodoroSound !== false) {
      beep(3)
      notify('🍅 Pomodoro klaar!', `"${running.title}": tijd voor ${long ? 'een lange' : 'een korte'} pauze van ${mins} min.`)
    }
  }, [now, running, workMs, settings, setPomoBreak])

  // einde van een pauze
  useEffect(() => {
    if (!brk || now < brk.until) return
    setPomoBreak(null)
    setPomoNext(brk.cardId)
    if (settings?.pomodoroSound !== false) {
      beep(2)
      notify('☕ Pauze voorbij', 'Klaar voor de volgende pomodoro?')
    }
  }, [now, brk, settings, setPomoBreak, setPomoNext])

  if (focus) return null

  if (running) {
    const elapsed = Math.max(0, Math.max(now, Date.now()) - Date.parse(running.timerStart!))
    const pomo = running.timerMode === 'pomodoro'
    const pct = pomo ? Math.min(100, (elapsed / workMs) * 100) : 0
    return (
      <div className={`timer-widget ${pomo ? 'pomo' : ''}`}>
        <span className="timer-icon">{pomo ? '🍅' : '⏱'}</span>
        <div className="timer-info" onClick={() => openCard(running.id)} title="Kaart openen">
          <div className="timer-title">{running.title}</div>
          <div className="timer-time mono">
            {pomo ? mmss(workMs - elapsed) : mmss(elapsed)}
            {pomo && <span className="muted small"> · 🍅 {(running.pomodoros ?? 0) + 1}</span>}
          </div>
          {pomo && (
            <div className="progress">
              <div style={{ width: `${pct}%`, background: 'var(--danger)' }} />
            </div>
          )}
        </div>
        <button className="btn small" onClick={() => openFocus(running.id)} title="Focusmodus (F)">
          ⛶
        </button>
        <button className="btn small danger" onClick={() => void stopTimer(running.id)} title="Stoppen en tijd registreren">
          ■
        </button>
      </div>
    )
  }

  if (brk) {
    return (
      <div className="timer-widget break">
        <span className="timer-icon">☕</span>
        <div className="timer-info" onClick={() => openFocus(brk.cardId)} title="Focusmodus openen">
          <div className="timer-title">{brk.long ? 'Lange pauze' : 'Pauze'}</div>
          <div className="timer-time mono">{mmss(brk.until - now)}</div>
        </div>
        <button
          className="btn small"
          onClick={() => {
            setPomoBreak(null)
            void startTimer(brk.cardId, 'pomodoro')
          }}
        >
          Overslaan
        </button>
      </div>
    )
  }

  if (nextFor && board?.cards.some((c) => c.id === nextFor)) {
    const card = board.cards.find((c) => c.id === nextFor)!
    return (
      <div className="timer-widget break">
        <span className="timer-icon">🍅</span>
        <div className="timer-info" onClick={() => openFocus(card.id)} title="Focusmodus openen">
          <div className="timer-title">{card.title}</div>
          <div className="muted small">{card.pomodoros ?? 0} pomodoro's gedaan</div>
        </div>
        <button
          className="btn small primary"
          onClick={() => {
            setPomoNext(null)
            void startTimer(card.id, 'pomodoro')
          }}
        >
          ▶ Volgende
        </button>
        <button className="icon-btn small" onClick={() => setPomoNext(null)}>
          ✕
        </button>
      </div>
    )
  }
  return null
}

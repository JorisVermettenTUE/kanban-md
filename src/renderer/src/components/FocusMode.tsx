import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { beep, mmss, notify, useNow } from '../timer'

/**
 * Focusmodus: een rustig, schermvullend scherm met alleen een timer.
 * Niet gekoppeld aan kaarten; meldingen staan uit zolang het scherm open is.
 */

const ROUNDS_KEY = (): string => `focus-rounds:${new Date().toISOString().slice(0, 10)}`

function readRounds(): number {
  try {
    return Number(localStorage.getItem(ROUNDS_KEY()) ?? 0) || 0
  } catch {
    return 0
  }
}

function addRound(): number {
  const n = readRounds() + 1
  try {
    localStorage.setItem(ROUNDS_KEY(), String(n))
  } catch {
    /* negeren */
  }
  return n
}

/** Houdt de focus-timer bij (ook als het scherm dicht is): einde van een ronde → pauze, einde pauze → melding. */
export function useFocusEngine(): void {
  const session = useStore((s) => s.focusSession)
  const brk = useStore((s) => s.focusBreak)
  const settings = useStore((s) => s.ws?.settings)
  const now = useNow(!!session || !!brk)
  const ending = useRef(false)

  useEffect(() => {
    if (!session || !session.minutes || ending.current) return
    if (now - session.start < session.minutes * 60000) return
    ending.current = true
    const rounds = addRound()
    const long = rounds % 4 === 0
    const mins = long ? settings?.pomodoroLongBreak ?? 15 : settings?.pomodoroBreak ?? 5
    useStore.getState().setFocus({ focusSession: null, focusBreak: { until: Date.now() + mins * 60000, minutes: mins, long } })
    if (settings?.pomodoroSound !== false) {
      beep(3)
      notify('🎯 Focusronde klaar', `Goed bezig! Neem ${long ? 'een lange' : 'een korte'} pauze van ${mins} minuten.`)
    }
    ending.current = false
  }, [now, session, settings])

  useEffect(() => {
    if (!brk || now < brk.until) return
    useStore.getState().setFocus({ focusBreak: null })
    if (settings?.pomodoroSound !== false) {
      beep(2)
      notify('☕ Pauze voorbij', 'Klaar voor de volgende focusronde?')
    }
  }, [now, brk, settings])
}

const DURATIONS = [15, 25, 45, 60]

export function FocusMode(): JSX.Element {
  const session = useStore((s) => s.focusSession)
  const brk = useStore((s) => s.focusBreak)
  const settings = useStore((s) => s.ws!.settings)
  const { closeFocus, setFocus } = useStore.getState()
  const [minutes, setMinutes] = useState(() => (DURATIONS.includes(settings.pomodoroWork) ? settings.pomodoroWork : 25))
  const now = useNow(true)
  const rounds = readRounds()

  const start = (mins: number): void => setFocus({ focusSession: { start: Date.now(), minutes: mins }, focusBreak: null })
  const stop = (): void => setFocus({ focusSession: null })

  // schermvullend zolang de focusmodus open is
  useEffect(() => {
    void window.api.app.setFullScreen(true)
    return () => void window.api.app.setFullScreen(false)
  }, [])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeFocus()
      } else if (e.key === ' ') {
        e.preventDefault()
        const st = useStore.getState()
        if (st.focusSession) stop()
        else start(minutes)
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [minutes, closeFocus])

  let big: string
  let pct = 0
  let caption: string
  let ring = 'var(--accent)'
  if (session) {
    const elapsed = Math.max(0, now - session.start)
    if (session.minutes) {
      big = mmss(session.minutes * 60000 - elapsed)
      pct = Math.min(1, elapsed / (session.minutes * 60000))
      caption = 'Focus'
    } else {
      big = mmss(elapsed)
      pct = (elapsed % 3600000) / 3600000
      caption = 'Focus · zonder eindtijd'
    }
  } else if (brk) {
    big = mmss(brk.until - now)
    pct = 1 - Math.max(0, brk.until - now) / (brk.minutes * 60000)
    caption = brk.long ? 'Lange pauze — even weg van het scherm' : 'Pauze — even weg van het scherm'
    ring = 'var(--ok)'
  } else {
    big = mmss(minutes * 60000)
    caption = rounds ? 'Klaar voor de volgende ronde?' : 'Klaar om te beginnen?'
  }

  const R = 130
  const C = 2 * Math.PI * R

  return (
    <div className="focus-overlay">
      <div className="focus-top">
        <span className="muted">🎯 Focus · meldingen staan uit</span>
        <span className="spacer" />
        {rounds > 0 && <span className="muted small">{rounds} ronde{rounds === 1 ? '' : 's'} vandaag</span>}
        <button className="btn small" onClick={closeFocus} title="Sluiten (Esc). Een lopende timer loopt door.">
          ✕ Sluiten
        </button>
      </div>

      <div className="focus-main">
        <div className="focus-timer">
          <svg viewBox="0 0 300 300" className="focus-ring">
            <circle cx="150" cy="150" r={R} className="focus-ring-bg" />
            <circle cx="150" cy="150" r={R} className="focus-ring-fg" style={{ stroke: ring, strokeDasharray: C, strokeDashoffset: C * (1 - pct) }} />
          </svg>
          <div className="focus-time">
            <div className="mono">{big}</div>
            <div className="muted">{caption}</div>
          </div>
        </div>

        {session ? (
          <button className="btn big" onClick={stop}>
            ■ Stoppen
          </button>
        ) : brk ? (
          <button className="btn big" onClick={() => setFocus({ focusBreak: null })}>
            Pauze overslaan
          </button>
        ) : (
          <>
            <div className="focus-durations">
              {DURATIONS.map((m) => (
                <button key={m} className={`chip ${minutes === m ? 'on' : ''}`} onClick={() => setMinutes(m)}>
                  {m} min
                </button>
              ))}
            </div>
            <button className="btn big primary" onClick={() => start(minutes)}>
              ▶ Start focus
            </button>
            <button className="link-btn" onClick={() => start(0)}>
              of zonder eindtijd
            </button>
          </>
        )}
        <div className="muted small">Spatiebalk = start / stop · Esc = sluiten</div>
      </div>
    </div>
  )
}

/** Klein blokje rechtsonder als de focus loopt maar het focusscherm dicht is. */
export function FocusMini(): JSX.Element | null {
  const session = useStore((s) => s.focusSession)
  const brk = useStore((s) => s.focusBreak)
  const open = useStore((s) => s.focusOpen)
  const now = useNow(!!session || !!brk)
  if (open || (!session && !brk)) return null
  const { openFocus, setFocus } = useStore.getState()
  const text = session
    ? session.minutes
      ? mmss(session.minutes * 60000 - (now - session.start))
      : mmss(now - session.start)
    : mmss(brk!.until - now)
  return (
    <div className={`timer-widget focus-mini ${brk ? 'break' : ''}`}>
      <span className="timer-icon">{brk ? '☕' : '🎯'}</span>
      <div className="timer-info" onClick={openFocus} title="Focusscherm openen">
        <div className="timer-title">{brk ? 'Pauze' : 'Focus'}</div>
        <div className="timer-time mono">{text}</div>
      </div>
      <button className="btn small" onClick={openFocus} title="Focusscherm openen">
        ⛶
      </button>
      <button className="btn small danger" onClick={() => setFocus({ focusSession: null, focusBreak: null })} title="Stoppen">
        ■
      </button>
    </div>
  )
}

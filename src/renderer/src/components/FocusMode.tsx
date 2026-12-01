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

type Session = { start: number; minutes: number; pausedAt?: number; pausedMs: number }

/** Verstreken focustijd, zonder de gepauzeerde tijd. */
export function focusElapsed(s: Session, now: number): number {
  return Math.max(0, (s.pausedAt ?? now) - s.start - s.pausedMs)
}

export function pauseFocus(): void {
  const s = useStore.getState().focusSession
  if (s && !s.pausedAt) useStore.getState().setFocus({ focusSession: { ...s, pausedAt: Date.now() } })
}

export function resumeFocus(): void {
  const s = useStore.getState().focusSession
  if (s?.pausedAt) useStore.getState().setFocus({ focusSession: { ...s, pausedMs: s.pausedMs + (Date.now() - s.pausedAt), pausedAt: undefined } })
}

/** Houdt de focus-timer bij (ook als het scherm dicht is): einde van een ronde → pauze, einde pauze → melding. */
export function useFocusEngine(): void {
  const session = useStore((s) => s.focusSession)
  const brk = useStore((s) => s.focusBreak)
  const settings = useStore((s) => s.ws?.settings)
  const now = useNow(!!session || !!brk)
  const ending = useRef(false)

  useEffect(() => {
    if (!session || !session.minutes || session.pausedAt || ending.current) return
    if (focusElapsed(session, now) < session.minutes * 60000) return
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
  const compact = useStore((s) => s.focusCompact)
  const { closeFocus, setFocus } = useStore.getState()
  const [minutes, setMinutes] = useState(() => (DURATIONS.includes(settings.pomodoroWork) ? settings.pomodoroWork : 25))
  const now = useNow(true)
  const rounds = readRounds()

  const start = (mins: number): void => setFocus({ focusSession: { start: Date.now(), minutes: mins, pausedMs: 0 }, focusBreak: null })
  const stop = (): void => setFocus({ focusSession: null })

  // schermvullend, of klein zwevend venster; bij sluiten terug naar normaal
  useEffect(() => {
    void window.api.app.focusWindow(compact ? 'compact' : 'full')
  }, [compact])
  useEffect(() => () => void window.api.app.focusWindow('normal'), [])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (useStore.getState().focusCompact) setFocus({ focusCompact: false })
        else closeFocus()
      } else if (e.key === ' ') {
        e.preventDefault()
        const st = useStore.getState()
        if (st.focusSession?.pausedAt) resumeFocus()
        else if (st.focusSession) pauseFocus()
        else if (st.focusBreak) setFocus({ focusBreak: null })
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
    const elapsed = focusElapsed(session, now)
    if (session.minutes) {
      big = mmss(session.minutes * 60000 - elapsed)
      pct = Math.min(1, elapsed / (session.minutes * 60000))
      caption = 'Focus'
    } else {
      big = mmss(elapsed)
      pct = (elapsed % 3600000) / 3600000
      caption = 'Timer'
    }
    if (session.pausedAt) {
      caption = 'Gepauzeerd'
      ring = 'var(--warn)'
    }
  } else if (brk) {
    big = mmss(brk.until - now)
    pct = 1 - Math.max(0, brk.until - now) / (brk.minutes * 60000)
    caption = brk.long ? 'Lange pauze — even weg van het scherm' : 'Pauze — even weg van het scherm'
    ring = 'var(--ok)'
  } else {
    big = mmss(minutes * 60000)
    caption = minutes ? (rounds ? 'Klaar voor de volgende ronde?' : 'Klaar om te beginnen?') : 'Timer telt op vanaf 0'
  }

  const R = 130
  const C = 2 * Math.PI * R

  if (compact) {
    return (
      <div className="focus-compact" style={{ ['--ring' as string]: ring }}>
        <div className="focus-compact-time mono">{big}</div>
        <div className="focus-compact-bar">
          <div style={{ transform: `scaleX(${pct})` }} />
        </div>
        <div className="focus-compact-row">
          <span className="muted small">{caption}</span>
          <span className="spacer" />
          {session ? (
            <>
              {session.pausedAt ? (
                <button className="icon-btn" onClick={resumeFocus} title="Hervatten">
                  ▶
                </button>
              ) : (
                <button className="icon-btn" onClick={pauseFocus} title="Pauzeren">
                  ⏸
                </button>
              )}
              <button className="icon-btn" onClick={stop} title="Stoppen">
                ■
              </button>
            </>
          ) : brk ? (
            <button className="icon-btn" onClick={() => setFocus({ focusBreak: null })} title="Pauze overslaan">
              ⏭
            </button>
          ) : (
            <button className="icon-btn" onClick={() => start(minutes)} title={minutes ? `Start ${minutes} min focus` : 'Start timer'}>
              ▶
            </button>
          )}
          <button className="icon-btn" onClick={() => setFocus({ focusCompact: false })} title="Groot (Esc)">
            ⤢
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="focus-overlay">
      <div className="focus-top">
        <span className="muted">🎯 Focus · meldingen staan uit</span>
        <span className="spacer" />
        {rounds > 0 && <span className="muted small">{rounds} ronde{rounds === 1 ? '' : 's'} vandaag</span>}
        <button className="btn small" onClick={() => setFocus({ focusCompact: true })} title="Klein zwevend venster met alleen de timer">
          ⤡ Klein venster
        </button>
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
          <div className="focus-buttons">
            {session.pausedAt ? (
              <button className="btn big primary" onClick={resumeFocus}>
                ▶ Hervatten
              </button>
            ) : (
              <button className="btn big" onClick={pauseFocus}>
                ⏸ Pauzeren
              </button>
            )}
            <button className="btn big" onClick={stop}>
              ■ Stoppen
            </button>
          </div>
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
              <button className={`chip ${minutes === 0 ? 'on' : ''}`} onClick={() => setMinutes(0)} title="Telt op vanaf 0, zonder eindtijd">
                ⏱ Timer
              </button>
            </div>
            <button className="btn big primary" onClick={() => start(minutes)}>
              ▶ {minutes ? 'Start focus' : 'Start timer'}
            </button>
          </>
        )}
        <div className="muted small">Spatiebalk = start / pauze / hervatten · Esc = sluiten</div>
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
      ? mmss(session.minutes * 60000 - focusElapsed(session, now))
      : mmss(focusElapsed(session, now))
    : mmss(brk!.until - now)
  const paused = !!session?.pausedAt
  return (
    <div className={`timer-widget focus-mini ${brk ? 'break' : ''} ${paused ? 'paused' : ''}`}>
      <span className="timer-icon">{brk ? '☕' : paused ? '⏸' : session?.minutes ? '🎯' : '⏱'}</span>
      <div className="timer-info" onClick={openFocus} title="Focusscherm openen">
        <div className="timer-title">{brk ? 'Pauze' : paused ? 'Gepauzeerd' : session?.minutes ? 'Focus' : 'Timer'}</div>
        <div className="timer-time mono">{text}</div>
      </div>
      {session && (
        <button className="btn small" onClick={paused ? resumeFocus : pauseFocus} title={paused ? 'Hervatten' : 'Pauzeren'}>
          {paused ? '▶' : '⏸'}
        </button>
      )}
      <button className="btn small" onClick={openFocus} title="Focusscherm openen">
        ⛶
      </button>
      <button className="btn small danger" onClick={() => setFocus({ focusSession: null, focusBreak: null })} title="Stoppen">
        ■
      </button>
    </div>
  )
}

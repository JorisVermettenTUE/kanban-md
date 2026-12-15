import type { FocusAction, FocusWidgetState } from '@shared/types'
import { todayIso } from '@shared/util'
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { beep, mmss, notify, useNow } from '../timer'
import { dropdownOpen } from './ui'

/**
 * Focusmodus: een rustig, schermvullend scherm met alleen een timer.
 * Niet gekoppeld aan kaarten; meldingen staan uit zolang het scherm open is.
 */

const ROUNDS_KEY = (): string => `focus-rounds:${todayIso()}`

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

export function startFocus(mins = useStore.getState().focusMinutes): void {
  useStore.getState().setFocus({ focusSession: { start: Date.now(), minutes: mins, pausedMs: 0 }, focusBreak: null })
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
    const mins = long ? 15 : 5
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

type Display = { big: string; pct: number; caption: string; ring: string }

/** Wat de timer laat zien: tijd, voortgang (0–1), onderschrift en kleur van de ring/balk. */
function focusDisplay(session: Session | null, brk: FocusWidgetState['brk'], minutes: number, now: number, rounds: number): Display {
  if (session) {
    const elapsed = focusElapsed(session, now)
    const d: Display = session.minutes
      ? { big: mmss(session.minutes * 60000 - elapsed), pct: Math.min(1, elapsed / (session.minutes * 60000)), caption: 'Focus', ring: 'var(--accent)' }
      : { big: mmss(elapsed), pct: (elapsed % 3600000) / 3600000, caption: 'Timer', ring: 'var(--accent)' }
    return session.pausedAt ? { ...d, caption: 'Gepauzeerd', ring: 'var(--warn)' } : d
  }
  if (brk)
    return {
      big: mmss(brk.until - now),
      pct: 1 - Math.max(0, brk.until - now) / (brk.minutes * 60000),
      caption: brk.long ? 'Lange pauze — even weg van het scherm' : 'Pauze — even weg van het scherm',
      ring: 'var(--ok)'
    }
  return {
    big: mmss(minutes * 60000),
    pct: 0,
    caption: minutes ? (rounds ? 'Klaar voor de volgende ronde?' : 'Klaar om te beginnen?') : 'Timer telt op vanaf 0',
    ring: 'var(--accent)'
  }
}

/** Knop in het widget → actie op de timer in het hoofdvenster. */
function runFocusAction(a: FocusAction): void {
  const { setFocus, openFocus } = useStore.getState()
  if (a === 'start') startFocus()
  else if (a === 'pause') pauseFocus()
  else if (a === 'resume') resumeFocus()
  else if (a === 'stop') setFocus({ focusSession: null })
  else if (a === 'skipBreak') setFocus({ focusBreak: null })
  else if (a === 'expand') openFocus()
}

/** Hoofdvenster: het widget openen/sluiten, het de stand van de timer sturen en zijn knoppen uitvoeren. */
export function useFocusWidgetBridge(): void {
  const open = useStore((s) => s.focusWidget)
  const session = useStore((s) => s.focusSession)
  const brk = useStore((s) => s.focusBreak)
  const minutes = useStore((s) => s.focusMinutes)
  const theme = useStore((s) => s.ws?.settings.theme)
  const accent = useStore((s) => s.ws?.settings.accent)

  useEffect(() => {
    void window.api.focus.widget(open).catch(() => undefined)
  }, [open])
  useEffect(() => {
    // useTheme zet data-theme al; zo krijgt het widget dezelfde kleuren als de app
    const t = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
    void window.api.focus.publish({ session, brk, minutes, theme: t, accent: accent ?? '#5b6cff' }).catch(() => undefined)
  }, [session, brk, minutes, theme, accent, open])
  useEffect(() => {
    const offAction = window.api.focus.onAction(runFocusAction)
    const offClosed = window.api.focus.onWidgetClosed(() => useStore.getState().setFocus({ focusWidget: false }))
    return () => {
      offAction()
      offClosed()
    }
  }, [])
}

/** De timer in het kleine formaat (zwevend widget). */
function CompactTimer(props: { state: FocusWidgetState; now: number; onAction(a: FocusAction): void; onClose(): void }): JSX.Element {
  const { session, brk, minutes } = props.state
  const { big, pct, caption, ring } = focusDisplay(session, brk, minutes, props.now, readRounds())
  const act = props.onAction
  return (
    <div className="focus-compact" style={{ ['--ring' as string]: ring }}>
      <button className="icon-btn focus-compact-close" onClick={props.onClose} title="Widget sluiten (de timer loopt door)">
        ✕
      </button>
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
              <button className="icon-btn" onClick={() => act('resume')} title="Hervatten (spatie)">
                ▶
              </button>
            ) : (
              <button className="icon-btn" onClick={() => act('pause')} title="Pauzeren (spatie)">
                ⏸
              </button>
            )}
            <button className="icon-btn" onClick={() => act('stop')} title="Stoppen">
              ■
            </button>
          </>
        ) : brk ? (
          <button className="icon-btn" onClick={() => act('skipBreak')} title="Pauze overslaan">
            ⏭
          </button>
        ) : (
          <button className="icon-btn" onClick={() => act('start')} title={minutes ? `Start ${minutes} min focus (spatie)` : 'Start timer (spatie)'}>
            ▶
          </button>
        )}
        <button className="icon-btn" onClick={() => act('expand')} title="Groot focusscherm in de app">
          ⤢
        </button>
      </div>
    </div>
  )
}

/** Het zwevende widget-venster (#focus): toont de stand uit het hoofdvenster en stuurt knoppen terug. */
export function FocusWidget(): JSX.Element {
  const [state, setState] = useState<FocusWidgetState | null>(null)
  const now = useNow(true)
  useEffect(() => {
    void window.api.focus.state().then((s) => s && setState(s))
    return window.api.focus.onState(setState)
  }, [])
  useEffect(() => {
    if (!state) return
    const root = document.documentElement
    root.dataset.theme = state.theme
    root.style.setProperty('--accent', state.accent)
  }, [state?.theme, state?.accent])
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key !== ' ' || !state) return
      e.preventDefault()
      const a: FocusAction = state.session ? (state.session.pausedAt ? 'resume' : 'pause') : state.brk ? 'skipBreak' : 'start'
      void window.api.focus.action(a)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [state])
  if (!state) return <div className="focus-compact" />
  return <CompactTimer state={state} now={now} onAction={(a) => void window.api.focus.action(a)} onClose={() => window.close()} />
}

export function FocusMode(): JSX.Element {
  const session = useStore((s) => s.focusSession)
  const brk = useStore((s) => s.focusBreak)
  const minutes = useStore((s) => s.focusMinutes)
  const { closeFocus, setFocus } = useStore.getState()
  const setMinutes = (m: number): void => setFocus({ focusMinutes: m })
  const now = useNow(true)
  const rounds = readRounds()

  const start = (mins: number): void => startFocus(mins)
  const stop = (): void => setFocus({ focusSession: null })

  // schermvullend; bij sluiten terug naar normaal
  useEffect(() => {
    void window.api.app.focusWindow('full')
    return () => void window.api.app.focusWindow('normal')
  }, [])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !dropdownOpen()) {
        e.stopPropagation()
        closeFocus()
      } else if (e.key === ' ') {
        e.preventDefault()
        const st = useStore.getState()
        if (st.focusSession?.pausedAt) resumeFocus()
        else if (st.focusSession) pauseFocus()
        else if (st.focusBreak) setFocus({ focusBreak: null })
        else start(st.focusMinutes)
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [closeFocus])

  const { big, pct, caption, ring } = focusDisplay(session, brk, minutes, now, rounds)
  const R = 130
  const C = 2 * Math.PI * R

  return (
    <div className="focus-overlay">
      <div className="focus-top">
        <span className="muted">🎯 Focus · meldingen staan uit</span>
        <span className="spacer" />
        {rounds > 0 && <span className="muted small">{rounds} ronde{rounds === 1 ? '' : 's'} vandaag</span>}
        <button
          className="btn small"
          onClick={() => {
            setFocus({ focusWidget: true })
            closeFocus()
          }}
          title="Klein zwevend venster met alleen de timer; de app blijft gewoon te gebruiken"
        >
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
  const widget = useStore((s) => s.focusWidget)
  const now = useNow(!!session || !!brk)
  if (open || widget || (!session && !brk)) return null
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

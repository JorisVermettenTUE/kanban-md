import { useEffect, useRef, useState } from 'react'
import type { HTMLAttributes, ReactNode } from 'react'
import { isoDate as iso, todayIso } from '@shared/util'

const DAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']
/** zoveel scrollen (pixels) is één veeg */
const SWIPE = 50
/** zo lang na de laatste beweging van het wiel of de trackpad telt een nieuwe veeg weer */
const QUIET_MS = 180

const firstOf = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), 1)
const addMonths = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth() + n, 1)

/**
 * Maandkalender met vegen: één keer scrollen (muiswiel, trackpad of vinger) naar beneden schuift de volgende maand
 * in beeld, naar boven de vorige. Gebruikt door de Kalender-tab van een bord en door de Agenda.
 */
export function MonthCalendar(props: {
  /** inhoud van één dag (onder het dagnummer) */
  renderDay(key: string, d: Date): ReactNode
  /** extra eigenschappen per dag, bv. voor slepen of dubbelklikken */
  dayProps?(key: string, d: Date): HTMLAttributes<HTMLDivElement> & { className?: string }
  /** knoppen rechts in de kop */
  toolbar?: ReactNode
  icon?: string
}): JSX.Element {
  const [month, setMonth] = useState(() => firstOf(new Date()))
  // richting van de laatste wissel, voor de schuifanimatie
  const [dir, setDir] = useState<'next' | 'prev' | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const go = (n: number): void => {
    setDir(n > 0 ? 'next' : 'prev')
    setMonth((m) => addMonths(m, n))
  }
  const today = todayIso()

  // vegen met muiswiel of trackpad: één veeg = één maand, ook als de trackpad nog even "doorrolt"
  useEffect(() => {
    const el = area.current
    if (!el) return
    let acc = 0
    let used = false
    let quiet: ReturnType<typeof setTimeout> | undefined
    const wheel = (e: WheelEvent): void => {
      if (e.ctrlKey) return // inzoomen laten werken
      // een dag met veel kaarten die zelf kan scrollen: die eerst
      const own = (e.target as HTMLElement).closest('.cal-day')
      if (own && own.scrollHeight > own.clientHeight + 1) {
        const atTop = own.scrollTop <= 0 && e.deltaY < 0
        const atEnd = own.scrollTop + own.clientHeight >= own.scrollHeight - 1 && e.deltaY > 0
        if (!atTop && !atEnd) return
      }
      e.preventDefault()
      clearTimeout(quiet)
      quiet = setTimeout(() => {
        acc = 0
        used = false
      }, QUIET_MS)
      if (used) return
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      // muiswiel in regels (Firefox) of pagina's
      acc += e.deltaMode === 1 ? delta * 30 : e.deltaMode === 2 ? delta * 300 : delta
      if (Math.abs(acc) >= SWIPE) {
        used = true
        go(acc > 0 ? 1 : -1)
      }
    }
    // vegen met een vinger (aanraakscherm)
    let startY: number | null = null
    let startX = 0
    const down = (e: PointerEvent): void => {
      if (e.pointerType !== 'touch') return
      startY = e.clientY
      startX = e.clientX
    }
    const up = (e: PointerEvent): void => {
      if (startY === null) return
      const dy = startY - e.clientY
      const dx = startX - e.clientX
      startY = null
      if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx)) go(dy > 0 ? 1 : -1)
      else if (Math.abs(dx) > 60) go(dx > 0 ? 1 : -1)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointerup', up)
    return () => {
      clearTimeout(quiet)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointerup', up)
    }
  }, [])

  const start = new Date(month)
  start.setDate(1 - ((month.getDay() + 6) % 7))
  const days: Date[] = []
  for (let i = 0; i < 42; i++) days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))

  return (
    <div className="calendar month-cal">
      <div className="cal-head">
        <button className="btn small" onClick={() => go(-1)} title="Vorige maand (of omhoog scrollen)">
          ‹
        </button>
        <h2>
          {props.icon ? props.icon + ' ' : ''}
          {month.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })}
        </h2>
        <button className="btn small" onClick={() => go(1)} title="Volgende maand (of omlaag scrollen)">
          ›
        </button>
        <button
          className="btn small"
          onClick={() => {
            const now = firstOf(new Date())
            if (now.getTime() !== month.getTime()) go(now > month ? 1 : -1)
            setMonth(now)
          }}
        >
          Vandaag
        </button>
        <span className="spacer" />
        {props.toolbar}
      </div>
      <div className="cal-dows">
        {DAYS.map((d) => (
          <div key={d} className="cal-dow">
            {d}
          </div>
        ))}
      </div>
      <div className="cal-swipe" ref={area}>
        {/* nieuwe key per maand: de schuifanimatie speelt bij elke wissel */}
        <div key={iso(month)} className={`cal-grid cal-month ${dir ? 'slide-' + dir : ''}`}>
          {days.map((d) => {
            const key = iso(d)
            const { className, ...rest } = props.dayProps?.(key, d) ?? {}
            const cls = ['cal-day', d.getMonth() !== month.getMonth() ? 'other' : '', key === today ? 'today' : '', className ?? '']
            return (
              <div key={key} {...rest} className={cls.filter(Boolean).join(' ')}>
                <div className="cal-num">{d.getDate()}</div>
                {props.renderDay(key, d)}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

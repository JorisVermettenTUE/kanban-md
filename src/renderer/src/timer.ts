// Tijdregistratie en pomodoro: één lopende timer tegelijk per bord.
import { useEffect, useState } from 'react'
import type { Card } from '@shared/types'
import { nowIso } from '@shared/util'
import { useStore } from './store'

function current(id: string): Card | undefined {
  return useStore.getState().board?.cards.find((c) => c.id === id)
}

/** Stopt de timer en schrijft de gewerkte tijd weg. Bij een voltooide pomodoro telt hij er één bij. */
export function finishEntry(card: Card, opts: { completedPomodoro?: boolean; end?: string } = {}): Card {
  if (!card.timerStart) return card
  const end = opts.end ?? nowIso()
  const ms = Date.parse(end) - Date.parse(card.timerStart)
  return {
    ...card,
    timerStart: undefined,
    timerMode: undefined,
    timeLog: ms > 5000 ? [...card.timeLog, { start: card.timerStart, end }] : card.timeLog,
    pomodoros: opts.completedPomodoro ? (card.pomodoros ?? 0) + 1 : card.pomodoros
  }
}

export async function startTimer(cardId: string, mode?: 'pomodoro'): Promise<void> {
  const { board, updateCards } = useStore.getState()
  const card = current(cardId)
  if (!board || !card) return
  // andere lopende timers op dit bord stoppen
  const others = board.cards.filter((c) => c.timerStart && c.id !== cardId).map((c) => finishEntry(c))
  const started: Card = { ...finishEntry(card), timerStart: nowIso(), timerMode: mode }
  await updateCards([started, ...others], mode ? 'pomodoro starten' : 'timer starten')
}

export async function stopTimer(cardId: string): Promise<void> {
  const card = current(cardId)
  if (!card?.timerStart) return
  await useStore.getState().updateCard(finishEntry(card), 'timer stoppen')
}

export async function toggleTimer(cardId: string, mode?: 'pomodoro'): Promise<void> {
  const card = current(cardId)
  if (card?.timerStart) await stopTimer(cardId)
  else await startTimer(cardId, mode)
}

export function beep(times = 3): void {
  try {
    const ctx = new AudioContext()
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.value = 880
      const t = ctx.currentTime + i * 0.35
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.3)
    }
    setTimeout(() => void ctx.close(), times * 400 + 200)
  } catch {
    /* geen audio beschikbaar */
  }
}

export function notify(title: string, body: string): void {
  try {
    new Notification(title, { body, silent: true })
  } catch {
    /* meldingen niet beschikbaar */
  }
}

/** Huidige tijd die elke seconde ververst zolang `active` waar is. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}

/** Totale gewerkte tijd vandaag op dit bord (inclusief lopende timer). */
export function focusedTodayMs(cards: Card[], now = Date.now()): number {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const t0 = start.getTime()
  let ms = 0
  for (const c of cards) {
    for (const e of c.timeLog) {
      const a = Math.max(Date.parse(e.start), t0)
      const b = Date.parse(e.end)
      if (b > a) ms += b - a
    }
    if (c.timerStart) ms += Math.max(0, now - Math.max(Date.parse(c.timerStart), t0))
  }
  return ms
}

export function mmss(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const p = (n: number): string => (n < 10 ? '0' + n : String(n))
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`
}

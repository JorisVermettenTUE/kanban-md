// Hulpfuncties voor de focus-timer: geluid, melding, tijdweergave.
import { useEffect, useState } from 'react'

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


export function mmss(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const p = (n: number): string => (n < 10 ? '0' + n : String(n))
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`
}

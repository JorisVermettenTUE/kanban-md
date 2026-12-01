// "Zet in agenda": Google Agenda-link (vooraf ingevuld) en .ics-bestand (Outlook / Windows Agenda).

export interface CalItem {
  title: string
  /** YYYY-MM-DD */
  date: string
  endDate?: string
  /** HH:MM */
  time?: string
  /** duur in minuten bij een tijd (standaard 60) */
  minutes?: number
  details?: string
  location?: string
}

const compact = (d: string): string => d.replace(/-/g, '')

function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Lokale tijd als YYYYMMDDTHHMMSS (zonder Z, met ctz=Europe/Amsterdam erbij). */
function localStamp(date: string, time: string, plusMin = 0): string {
  const [h, m] = time.split(':').map(Number)
  const d = new Date(`${date}T00:00:00`)
  d.setHours(h, m + plusMin, 0, 0)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`
}

function range(it: CalItem): { start: string; end: string; allDay: boolean } {
  if (it.time) return { start: localStamp(it.date, it.time), end: localStamp(it.endDate && it.endDate > it.date ? it.endDate : it.date, it.time, it.minutes ?? 60), allDay: false }
  const last = it.endDate && it.endDate > it.date ? it.endDate : it.date
  // hele dag: einddatum is exclusief
  return { start: compact(it.date), end: compact(addDays(last, 1)), allDay: true }
}

export function googleCalendarUrl(it: CalItem): string {
  const r = range(it)
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: it.title,
    dates: `${r.start}/${r.end}`,
    details: it.details ?? '',
    location: it.location ?? ''
  })
  if (!r.allDay) q.set('ctz', 'Europe/Amsterdam')
  return `https://calendar.google.com/calendar/render?${q.toString()}`
}

const esc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')

export function icsContent(it: CalItem, uid: string): string {
  const r = range(it)
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kanban MD//NL',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}@kanban-md`,
    `DTSTAMP:${now}`,
    r.allDay ? `DTSTART;VALUE=DATE:${r.start}` : `DTSTART;TZID=Europe/Amsterdam:${r.start}`,
    r.allDay ? `DTEND;VALUE=DATE:${r.end}` : `DTEND;TZID=Europe/Amsterdam:${r.end}`,
    `SUMMARY:${esc(it.title)}`,
    it.details ? `DESCRIPTION:${esc(it.details)}` : '',
    it.location ? `LOCATION:${esc(it.location)}` : '',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(it.title)}`,
    r.allDay ? 'TRIGGER:-PT15H' : 'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].filter(Boolean)
  return lines.join('\r\n') + '\r\n'
}

/** Opent Google Agenda met alles ingevuld; jij klikt daar op Opslaan. */
export function addToGoogle(it: CalItem): void {
  void window.api.shell.openExternal(googleCalendarUrl(it))
}

/** Opent een .ics in de standaard agenda-app (Outlook / Windows Agenda). */
export function addToOutlook(it: CalItem, uid: string): void {
  void window.api.calendar.openIcs(it.title, icsContent(it, uid))
}

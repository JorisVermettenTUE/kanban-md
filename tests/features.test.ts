import { describe, expect, it } from 'vitest'
import { parseQuick, plusDays } from '../src/renderer/src/quickparse'
import { googleCalendarUrl, icsContent } from '../src/renderer/src/calendar'

describe('snelle notatie (Snel vastleggen)', () => {
  it('haalt prioriteit, persoon en deadline uit de titel', () => {
    const r = parseQuick('Verslag nakijken !hoog @san morgen', ['Joris', 'Sanne'])
    expect(r).toEqual({ title: 'Verslag nakijken', priority: 'high', assignee: 'Sanne', due: plusDays(1) })
  })
  it('laat onbekende @namen en gewone tekst staan', () => {
    const r = parseQuick('Mail naar @onbekend over morgenochtend', ['Joris'])
    expect(r.title).toBe('Mail naar @onbekend over morgenochtend')
    expect(r.assignee).toBeUndefined()
    expect(r.due).toBeUndefined()
  })
})

describe('agenda', () => {
  it('Google-link voor een hele dag (einddatum exclusief)', () => {
    const url = new URL(googleCalendarUrl({ title: 'Tentamen', date: '2026-12-18' }))
    expect(url.hostname).toBe('calendar.google.com')
    expect(url.searchParams.get('action')).toBe('TEMPLATE')
    expect(url.searchParams.get('text')).toBe('Tentamen')
    expect(url.searchParams.get('dates')).toBe('20261218/20261219')
  })
  it('Google-link met tijd en meerdaagse einddatum', () => {
    const url = new URL(googleCalendarUrl({ title: 'Demo', date: '2026-12-18', time: '14:30' }))
    expect(url.searchParams.get('dates')).toBe('20261218T143000/20261218T153000')
    expect(url.searchParams.get('ctz')).toBe('Europe/Amsterdam')
    const multi = new URL(googleCalendarUrl({ title: 'Week', date: '2026-12-14', endDate: '2026-12-18' }))
    expect(multi.searchParams.get('dates')).toBe('20261214/20261219')
  })
  it('.ics-bestand is geldig opgebouwd en escapet tekst', () => {
    const ics = icsContent({ title: 'Inleveren; verslag, v1', date: '2026-12-18', time: '23:59', details: 'Regel 1\nRegel 2' }, 'abc')
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('UID:abc@kanban-md')
    expect(ics).toContain('DTSTART;TZID=Europe/Amsterdam:20261218T235900')
    expect(ics).toContain('DTEND;TZID=Europe/Amsterdam:20261219T005900')
    expect(ics).toContain('SUMMARY:Inleveren\\; verslag\\, v1')
    expect(ics).toContain('DESCRIPTION:Regel 1\\nRegel 2')
    expect(ics.split('\r\n').filter((l) => l === 'END:VEVENT')).toHaveLength(1)
  })
})

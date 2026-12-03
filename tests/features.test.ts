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

describe('foutmeldingen in gewone taal', () => {
  it('vertaalt technische fouten van het opslaan', async () => {
    const { friendlyError } = await import('../src/renderer/src/errors')
    const ipc = (m: string): Error => new Error(`Error invoking remote method 'card:saveMany': Error: ${m}`)
    expect(friendlyError(ipc("EPERM: operation not permitted, rename 'C:/x/a.tmp'"))).toMatch(/geen toegang/)
    expect(friendlyError(ipc("ENOENT: no such file or directory, open 'C:/x'"))).toMatch(/niet \(meer\) te vinden/)
    expect(friendlyError(ipc('EBUSY: resource busy or locked'))).toMatch(/in gebruik/)
    expect(friendlyError(ipc('ENOSPC: no space left on device'))).toMatch(/schijf is vol/)
  })
  it('laat eigen Nederlandse meldingen staan en verbergt de rest', async () => {
    const { friendlyError } = await import('../src/renderer/src/errors')
    expect(friendlyError(new Error("Error invoking remote method 'profile:save': Error: Vul je naam in"))).toBe('Vul je naam in')
    expect(friendlyError(new Error('TypeError: Cannot read properties of undefined (reading \'x\') at foo (C:/a/b.js)'))).toMatch(/Er ging iets mis/)
  })
})

describe('nieuwe versie herkennen', () => {
  it('vergelijkt versienummers', async () => {
    const { isNewer } = await import('../src/main/update')
    expect(isNewer('v0.3.0', '0.2.0')).toBe(true)
    expect(isNewer('v0.2.0', '0.2.0')).toBe(false)
    expect(isNewer('0.10.0', '0.9.1')).toBe(true)
    expect(isNewer('v0.1.9', '0.2.0')).toBe(false)
    expect(isNewer('1.0.0', '0.99.99')).toBe(true)
  })
})

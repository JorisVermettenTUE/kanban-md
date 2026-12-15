import { describe, expect, it } from 'vitest'
import path from 'path'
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

describe('venster blijft in de app', () => {
  it('alleen de app zelf mag in het venster; webadressen naar de browser, de rest geblokkeerd', async () => {
    const { appUrl, navDecision } = await import('../src/main/navigation')
    const prod = appUrl(undefined, path.resolve('/Program Files/Kanban MD/resources/app/out/renderer/index.html'))
    expect(prod).toMatch(/^file:\/\/\/.*\/Program%20Files\/Kanban%20MD\/.*\/index\.html$/)
    expect(navDecision(`${prod}#capture`, prod)).toBe('allow')
    // Windows: hoofdletters maken niet uit; elders is het een ander bestand
    expect(navDecision(prod.replace('index.html', 'INDEX.html'), prod)).toBe(process.platform === 'win32' ? 'allow' : 'block')
    // een losgelaten of gelinkt bestand, ook naast de app
    expect(navDecision('file:///C:/Users/x/Downloads/evil.html', prod)).toBe('block')
    expect(navDecision(prod.replace('index.html', 'other.html'), prod)).toBe('block')
    expect(navDecision('file://server/share/index.html', prod)).toBe('block')
    expect(navDecision('javascript:alert(1)', prod)).toBe('block')
    expect(navDecision('kanban://ws/boards/x/attachments/a/b.html', prod)).toBe('block')
    expect(navDecision('https://example.com/', prod)).toBe('external')
    expect(navDecision('niet een url', prod)).toBe('block')

    const dev = appUrl('http://localhost:5173', 'onbelangrijk')
    expect(navDecision('http://localhost:5173/#capture', dev)).toBe('allow')
    // vroeger was "begint met http://localhost" genoeg
    expect(navDecision('http://localhost.evil.com/', dev)).toBe('external')
    expect(navDecision('http://localhost:6666/', dev)).toBe('external')
    expect(navDecision('file:///C:/x/index.html', dev)).toBe('block')
  })

  it('bestanden loslaten buiten een dropzone navigeert niet; dropzones en tekst naar invoervelden werken nog', async () => {
    const { installDropGuard } = await import('../src/renderer/src/dropguard')
    const handlers: Record<string, (e: DragEvent) => void> = {}
    installDropGuard({ addEventListener: (type: string, fn: (e: DragEvent) => void) => (handlers[type] = fn) } as unknown as Window)
    const ev = (types: string[], target: unknown, handled = false): DragEvent & { prevented: boolean } => {
      const e = {
        defaultPrevented: handled,
        prevented: false,
        target,
        dataTransfer: { types, dropEffect: 'copy' },
        preventDefault() {
          this.prevented = true
        }
      }
      return e as unknown as DragEvent & { prevented: boolean }
    }
    const board = { closest: () => null, isContentEditable: false }
    const textarea = { closest: (sel: string) => (sel.includes('textarea') ? {} : null), isContentEditable: false }

    // bestand boven het bord: geen drop toestaan, en loslaten doet niets
    const over = ev(['Files'], board)
    handlers.dragover(over)
    expect(over.prevented).toBe(true)
    expect(over.dataTransfer!.dropEffect).toBe('none')
    const drop = ev(['Files'], board)
    handlers.drop(drop)
    expect(drop.prevented).toBe(true)
    // ook een bestand op een invoerveld opent niet als pagina
    const dropOnField = ev(['Files'], textarea)
    handlers.drop(dropOnField)
    expect(dropOnField.prevented).toBe(true)
    // een link (bv. uit de browser) op het bord ook niet
    const link = ev(['text/uri-list'], board)
    handlers.drop(link)
    expect(link.prevented).toBe(true)

    // een dropzone die het al afhandelt (bijlagen): niet aankomen
    const zone = ev(['Files'], board, true)
    handlers.dragover(zone)
    expect(zone.dataTransfer!.dropEffect).toBe('copy')
    // tekst naar een invoerveld: de browser doet het zelf
    const text = ev(['text/plain'], textarea)
    handlers.dragover(text)
    handlers.drop(text)
    expect(text.prevented).toBe(false)
  })
})

describe('lijst met organisaties', () => {
  it('raakt geen organisatie kwijt, ook niet bij meer dan 8', async () => {
    const { addRecent, removeRecent } = await import('../src/main/recent')
    const orgs = Array.from({ length: 12 }, (_, i) => path.resolve(`/orgs/org-${i}`))
    let list: string[] = []
    for (const o of orgs) list = addRecent(list, o)
    expect(list).toHaveLength(12)
    expect(new Set(list)).toEqual(new Set(orgs))
    // opnieuw openen: blijft op zijn plek (je eigen volgorde), niet dubbel
    list = addRecent(list, orgs[3])
    expect(list[3]).toBe(orgs[3])
    expect(list).toHaveLength(12)
    list = removeRecent(list, orgs[5])
    expect(list).toHaveLength(11)
    expect(list).not.toContain(orgs[5])
  })
  it('houdt de gesleepte volgorde aan', async () => {
    const { addRecent, reorderRecent } = await import('../src/main/recent')
    const [a, b, c] = ['/o/a', '/o/b', '/o/c'].map((p) => path.resolve(p))
    let list = [a, b, c]
    list = reorderRecent(list, [c, a, b])
    expect(list).toEqual([c, a, b])
    // een onbekend pad telt niet mee, een vergeten pad blijft achteraan staan
    expect(reorderRecent(list, [b, path.resolve('/o/x')])).toEqual([b, c, a])
    // een nieuwe organisatie komt onderaan
    expect(addRecent(list, path.resolve('/o/d'))).toEqual([c, a, b, path.resolve('/o/d')])
  })
  it.runIf(process.platform === 'win32')('ziet C:\\Map en c:\\map als dezelfde organisatie', async () => {
    const { addRecent, removeRecent } = await import('../src/main/recent')
    const list = addRecent(['C:\\Werk\\Org'], 'c:\\werk\\org')
    expect(list).toEqual(['c:\\werk\\org'])
    expect(removeRecent(list, 'C:\\WERK\\ORG\\')).toEqual([])
  })
})

describe('organisaties terugvinden na opnieuw installeren', () => {
  it('vindt organisaties in een gekozen map (en een niveau dieper)', async () => {
    const { findOrganisations } = await import('../src/main/recent')
    const { promises: fs } = await import('fs')
    const os = await import('os')
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-orgs-'))
    try {
      for (const p of ['Werk', 'Prive', path.join('Studie', 'TUe')]) {
        await fs.mkdir(path.join(root, p), { recursive: true })
        await fs.writeFile(path.join(root, p, 'workspace.md'), '---\norgName: x\n---\n')
      }
      await fs.mkdir(path.join(root, 'Leeg'))
      await fs.writeFile(path.join(root, 'desktop.ini'), '')
      const found = await findOrganisations(root)
      expect(found.self).toBe(false)
      expect(found.inside.map((p) => path.relative(root, p).split(path.sep).join('/'))).toEqual(['Prive', 'Studie/TUe', 'Werk'])
      // een organisatie zelf
      expect((await findOrganisations(path.join(root, 'Werk'))).self).toBe(true)
      // een lege map: geen organisaties, niets anders erin (desktop.ini telt niet)
      expect(await findOrganisations(path.join(root, 'Leeg'))).toEqual({ self: false, inside: [], otherFiles: false })
      // een map met andere bestanden
      await fs.writeFile(path.join(root, 'Leeg', 'notities.txt'), 'x')
      expect((await findOrganisations(path.join(root, 'Leeg'))).otherFiles).toBe(true)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})

describe('links naar een bestand op deze pc', () => {
  it('opent documenten en toont al het andere alleen in de verkenner', async () => {
    const { localFileAction } = await import('../src/main/localFile')
    const { pathToFileURL } = await import('url')
    const os = await import('os')
    const pdf = path.join(os.tmpdir(), 'map met spaties', 'Exercises1.pdf')
    expect(localFileAction(pathToFileURL(pdf).href)).toEqual({ kind: 'open', path: pdf })
    expect(localFileAction(pathToFileURL(pdf.replace('.pdf', '.PDF')).href).kind).toBe('open')
    // programma's en scripts worden nooit gestart
    for (const ext of ['.exe', '.bat', '.cmd', '.ps1', '.lnk', '.js', '.py', '']) {
      expect(localFileAction(pathToFileURL(path.join(os.tmpdir(), 'x' + ext)).href).kind).toBe('reveal')
    }
  })
  it('onthoudt een paginanummer achter een PDF-link', async () => {
    const { localFileAction } = await import('../src/main/localFile')
    const { pathToFileURL } = await import('url')
    const os = await import('os')
    const boek = path.join(os.tmpdir(), 'Materiaalkunde boek.pdf')
    expect(localFileAction(pathToFileURL(boek).href + '#page=112')).toEqual({ kind: 'open', path: boek, page: 112 })
    // andere fragmenten en niet-PDF's: geen pagina, wel gewoon openen
    expect(localFileAction(pathToFileURL(boek).href + '#zoom=50')).toEqual({ kind: 'open', path: boek })
    const doc = path.join(os.tmpdir(), 'verslag.docx')
    expect(localFileAction(pathToFileURL(doc).href + '#page=3')).toEqual({ kind: 'open', path: doc })
  })
  it('opent PDF s in Google Chrome', async () => {
    const { chromeCandidates, opensInChrome } = await import('../src/main/localFile')
    expect(opensInChrome(path.join('map', 'Exercises1.PDF'))).toBe(true)
    expect(opensInChrome(path.join('map', 'verslag.docx'))).toBe(false)
    const pf = path.join('C:', 'Program Files')
    const local = path.join('C:', 'Users', 'j', 'AppData', 'Local')
    const exe = path.join('Google', 'Chrome', 'Application', 'chrome.exe')
    // volgorde: Program Files, Program Files (x86), AppData\Local; ontbrekende mappen overslaan
    expect(chromeCandidates({ PROGRAMFILES: pf, LOCALAPPDATA: local })).toEqual([path.join(pf, exe), path.join(local, exe)])
  })
  it('weigert andere schema s en bestanden op een andere computer', async () => {
    const { localFileAction } = await import('../src/main/localFile')
    expect(localFileAction('https://canvas.tue.nl/courses/1/files/2').kind).toBe('invalid')
    expect(localFileAction('javascript:alert(1)').kind).toBe('invalid')
    expect(localFileAction('file://server/share/x.pdf').kind).toBe('invalid')
    expect(localFileAction('geen url').kind).toBe('invalid')
  })
})

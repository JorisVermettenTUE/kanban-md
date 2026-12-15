import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import {
  parseBoard,
  parseCard,
  parseSprint,
  serializeBoard,
  serializeCard,
  serializeSprint,
  splitFrontmatter,
  newBoardMeta,
  parseWorkspace
} from '../src/main/storage/markdown'
import { PersonalStore, WorkspaceStore, uniqueName } from '../src/main/storage/workspace'
import { boardToMarkdown } from '../src/main/storage/exchange'
import { cloudServiceFor, shareCheck } from '../src/main/share'
import { addChecklistItem, addComment, checklistStats, splitBody, toggleChecklistItem } from '../src/shared/body'
import { myPlan, orderBetween, slugify, withMember, withMyPlan } from '../src/shared/util'
import type { BoardMeta } from '../src/shared/types'

describe('frontmatter', () => {
  it('splitst frontmatter en body', () => {
    const { data, body } = splitFrontmatter('---\ntitle: Hallo\ndue: 2026-12-01\n---\n\nTekst\n')
    expect(data.title).toBe('Hallo')
    // datums blijven strings (geen Date-objecten)
    expect(data.due).toBe('2026-12-01')
    expect(body).toBe('Tekst\n')
  })
  it('werkt zonder frontmatter en met CRLF', () => {
    expect(splitFrontmatter('Alleen tekst').data).toEqual({})
    expect(splitFrontmatter('---\r\ntitle: x\r\n---\r\nbody').data.title).toBe('x')
  })
})

describe('kaarten', () => {
  it('round-trip behoudt alle velden, ook onbekende', () => {
    const text = [
      '---',
      'id: abc123',
      'title: "Test: kaart"',
      'column: doing',
      'order: 1500.5',
      'labels: [bug, feature]',
      'priority: high',
      'due: 2026-12-24',
      'assignee: Joris',
      'points: 5',
      'fields:',
      '  klant: ACME',
      'mijnEigenVeld: blijft bewaard',
      'created: 2026-01-01T10:00:00.000Z',
      'updated: 2026-01-02T10:00:00.000Z',
      '---',
      '',
      'Beschrijving',
      '',
      '- [ ] een',
      '- [x] twee',
      ''
    ].join('\n')
    const card = parseCard(text, 'abc123-test.md')
    expect(card.title).toBe('Test: kaart')
    expect(card.labels).toEqual(['bug', 'feature'])
    expect(card.order).toBe(1500.5)
    // story points bestaan niet meer, maar een oude 'points:'-regel gaat niet verloren
    expect(card.extra.points).toBe(5)
    // eigen velden bestaan niet meer, maar oude gegevens gaan niet verloren
    expect(card.extra.fields).toEqual({ klant: 'ACME' })
    expect(card.extra.mijnEigenVeld).toBe('blijft bewaard')
    const again = parseCard(serializeCard(card), card.file)
    expect(again).toEqual(card)
  })
  it('valt terug op heading of bestandsnaam als titel', () => {
    expect(parseCard('# Kop\n\ntekst', 'x.md').title).toBe('Kop')
    expect(parseCard('tekst', 'bestand.md').title).toBe('bestand')
  })
  it('laat lege waarden weg bij opslaan', () => {
    const card = parseCard('---\nid: a\ntitle: t\ncolumn: todo\n---\n', 'a.md')
    const out = serializeCard(card)
    expect(out).not.toMatch(/labels:/)
    expect(out).not.toMatch(/priority:/)
  })
})

describe('borden en sprints', () => {
  it('round-trip van board.md', () => {
    const meta = newBoardMeta('test', 'Test bord')
    meta.settings.sprintsEnabled = true
    meta.notes = 'Notities'
    const back = parseBoard(serializeBoard(meta), 'test')
    expect(back).toEqual(meta)
  })
  it('team en contacten in board.md blijven bewaard', () => {
    const meta = newBoardMeta('t', 'Team')
    meta.team = [
      { name: 'Joris', role: 'Projectleider', color: '#5b6cff', phone: '06 12345678' },
      { name: 'Sanne', email: 'sanne@example.com', notes: 'Werkt ma–wo' }
    ]
    meta.contacts = [{ name: 'Dr. de Vries', role: 'Begeleider', email: 'begeleider@example.com', phone: '040 247 0000' }]
    const text = serializeBoard(meta)
    expect(text).toContain('team:')
    expect(text).toContain('contacts:')
    const back = parseBoard(text, 't')
    expect(back.team).toEqual(meta.team)
    expect(back.contacts).toEqual(meta.contacts)
  })
  it('oude persoonlijke WIP-limiet in team wordt genegeerd', () => {
    const back = parseBoard('---\ntitle: X\nteam:\n  - name: Joris\n    wipLimit: 3\n---\n', 'x')
    expect(back.team).toEqual([{ name: 'Joris' }])
  })
  it('sprints staan standaard uit', () => {
    expect(parseBoard('---\ntitle: X\n---\n', 'x').settings.sprintsEnabled).toBe(false)
  })
  it('round-trip van sprint', () => {
    const s = parseSprint('---\nname: Sprint 1\nstatus: active\nstart: 2026-12-01\nend: 2026-12-14\ngoal: Iets af\n---\nRetro\n', 'sprint-1')
    expect(s.status).toBe('active')
    expect(parseSprint(serializeSprint(s), 'sprint-1')).toEqual(s)
  })
})

describe('body-helpers', () => {
  it('checklist tellen en togglen', () => {
    let md = 'Tekst\n\n- [ ] a\n- [x] b\n'
    expect(checklistStats(md)).toEqual({ done: 1, total: 2 })
    md = toggleChecklistItem(md, 0)
    expect(checklistStats(md)).toEqual({ done: 2, total: 2 })
    md = addChecklistItem(md, 'c')
    expect(checklistStats(md)).toEqual({ done: 2, total: 3 })
    // leeg item telt mee en is aan te vinken
    let empty = '- [ ]\n- [ ] \n- [ ] echt'
    expect(checklistStats(empty)).toEqual({ done: 0, total: 3 })
    empty = toggleChecklistItem(empty, 1)
    expect(checklistStats(empty)).toEqual({ done: 1, total: 3 })
    expect(empty.split('\n')[1].startsWith('- [x]')).toBe(true)
  })
  it('opmerkingen toevoegen en terugparsen', () => {
    let md = 'Beschrijving'
    md = addComment(md, { at: '2026-12-01 10:00', author: 'Joris', text: 'Eerste' })
    md = addComment(md, { at: '2026-12-01 11:00', author: '', text: 'Tweede\nmet regel' })
    const { description, comments } = splitBody(md)
    expect(description).toBe('Beschrijving')
    expect(comments).toHaveLength(2)
    expect(comments[0].author).toBe('Joris')
    expect(comments[1].text).toBe('Tweede\nmet regel')
    // checkboxes in opmerkingen tellen niet mee
    expect(checklistStats(addComment(md, { at: 'x', author: '', text: '- [ ] niet tellen' })).total).toBe(0)
  })
})

describe('util', () => {
  it('slugify', () => {
    expect(slugify('Héllo Wörld! 123')).toBe('hello-world-123')
    expect(slugify('!!!')).toBe('item')
  })
  it('orderBetween', () => {
    expect(orderBetween(1000, 2000)).toBe(1500)
    expect(orderBetween(undefined, 1000)).toBe(0)
    expect(orderBetween(1000, undefined)).toBe(2000)
  })
})

describe('WorkspaceStore (op schijf)', () => {
  let dir: string
  let store: WorkspaceStore
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-test-'))
    store = new WorkspaceStore(dir)
    await store.init()
  })
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true })
  })

  it('voorbeeldbord alleen als daarom gevraagd wordt (allereerste organisatie)', async () => {
    expect((await store.listBoards()).length).toBe(1)
    const other = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-test-'))
    try {
      const s2 = new WorkspaceStore(other)
      expect(await s2.init({ sample: false })).toBe(true)
      expect(await s2.listBoards()).toHaveLength(0)
    } finally {
      await fs.rm(other, { recursive: true, force: true })
    }
  })

  it('init meldt of de organisatie nieuw is (één knop voor nieuw en bestaand)', async () => {
    // beforeEach heeft hem net aangemaakt; nog een keer openen = bestaande organisatie
    expect(await new WorkspaceStore(dir).init()).toBe(false)
    const other = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-test-'))
    try {
      expect(await new WorkspaceStore(other).init()).toBe(true)
    } finally {
      await fs.rm(other, { recursive: true, force: true })
    }
  })

  it('maakt een werkruimte met voorbeeldbord', async () => {
    const info = await store.info()
    expect(info.boards).toHaveLength(1)
    await expect(fs.access(path.join(dir, 'workspace.md'))).resolves.toBeUndefined()
    const data = await store.loadBoard(info.boards[0].slug)
    expect(data.cards.length).toBeGreaterThan(0)
  })

  it('kaarten aanmaken, verplaatsen, archiveren en verwijderen', async () => {
    const { slug } = await store.createBoard('Werk')
    const card = await store.createCard(slug, { title: 'Eerste taak' })
    expect(card.file).toMatch(/^[a-z0-9]+-eerste-taak\.md$/)
    const file = path.join(dir, 'boards', slug, 'cards', card.file)
    expect(await fs.readFile(file, 'utf8')).toContain('title: Eerste taak')

    await store.saveCard(slug, { ...card, column: 'done' })
    expect((await store.loadBoard(slug)).cards[0].column).toBe('done')

    await store.setArchived(slug, card.id, true)
    let data = await store.loadBoard(slug)
    expect(data.cards).toHaveLength(0)
    expect(data.archived).toHaveLength(1)
    await expect(fs.access(path.join(dir, 'boards', slug, 'archive', card.file))).resolves.toBeUndefined()

    await store.setArchived(slug, card.id, false)
    data = await store.loadBoard(slug)
    expect(data.cards).toHaveLength(1)

    await store.deleteCard(slug, card.id)
    data = await store.loadBoard(slug)
    expect(data.cards).toHaveLength(0)
    const trash = await fs.readdir(path.join(dir, '.trash'))
    expect(trash.some((f) => f.includes(card.file))).toBe(true)
  })

  it('bijlagen kopiëren met unieke namen', async () => {
    const { slug } = await store.createBoard('Bijlagen')
    const card = await store.createCard(slug, { title: 'Met bijlage' })
    const src = path.join(dir, 'bron.txt')
    await fs.writeFile(src, 'hallo')
    const [a] = await store.addAttachments(slug, card.id, [src])
    const [b] = await store.addAttachments(slug, card.id, [src])
    expect(a).toBe('bron.txt')
    expect(b).toBe('bron (1).txt')
    const pasted = await store.addAttachmentData(slug, card.id, 'plak.png', new Uint8Array([1, 2, 3]))
    expect(pasted).toBe('plak.png')
    expect(await uniqueName(store.attachmentDir(slug, card.id), 'plak.png')).toBe('plak (1).png')
  })

  it('verwijderen ongedaan maken zet kaart én bijlagen terug', async () => {
    const { slug } = await store.createBoard('Undo')
    let card = await store.createCard(slug, { title: 'Met bijlagen' })
    const src = path.join(dir, 'foto.png')
    await fs.writeFile(src, 'png-data')
    const names = await store.addAttachments(slug, card.id, [src])
    card = await store.saveCard(slug, { ...card, attachments: names })
    const token = await store.deleteCard(slug, card.id)
    expect(token?.cardTrash).toBeTruthy()
    expect(token?.attachmentsTrash).toBeTruthy()
    await expect(fs.access(store.attachmentDir(slug, card.id))).rejects.toThrow()
    await store.undeleteCard(slug, card, token)
    const data = await store.loadBoard(slug)
    expect(data.cards.map((c) => c.id)).toContain(card.id)
    expect(await fs.readFile(path.join(store.attachmentDir(slug, card.id), 'foto.png'), 'utf8')).toBe('png-data')
    // trash is weer leeg voor dit item
    const trash = await fs.readdir(path.join(dir, '.trash'))
    expect(trash.filter((f) => f.includes(card.id))).toHaveLength(0)
  })

  it('oude tijdregistratie blijft bewaard, een lopende timer niet; organisatievelden blijven bewaard', async () => {
    const { slug } = await store.createBoard('Pomo')
    const cardsDir = path.join(dir, 'boards', slug, 'cards')
    await fs.writeFile(
      path.join(cardsDir, 'oud.md'),
      "---\nid: oud\ntitle: Oud\ncolumn: todo\npomodoros: 3\ntimerStart: '2026-12-01T10:00:00.000Z'\ntimerMode: pomodoro\ntimeLog:\n  - start: '2026-11-30T10:00:00.000Z'\n    end: '2026-11-30T11:00:00.000Z'\n---\n"
    )
    const back = (await store.loadBoard(slug)).cards[0]
    expect(back.extra.pomodoros).toBe(3)
    expect(back.extra.timeLog).toBeTruthy()
    expect(back.extra.timerStart).toBeUndefined()
    await store.saveCard(slug, back)
    const text = await fs.readFile(path.join(cardsDir, 'oud.md'), 'utf8')
    expect(text).toContain('pomodoros: 3')
    expect(text).not.toContain('timerStart')
    const settings = await store.readSettings()
    await store.saveSettings({ ...settings, orgName: 'TU/e', orgColor: '#c72125', orgIcon: '🎓', pomodoroSound: false })
    const again = await store.readSettings()
    expect([again.orgName, again.orgColor, again.orgIcon, again.pomodoroSound]).toEqual(['TU/e', '#c72125', '🎓', false])
    expect(again.shortcuts.moveLeft).toBe('Shift+ArrowLeft')
  })

  it('oude instellingen (git, compact, pomodoro-duur, Statistiek-sneltoets) verdwijnen netjes', () => {
    const { settings } = parseWorkspace(
      "---\ncompact: true\ngitAutoCommit: true\npomodoroWork: 50\nshortcuts:\n  viewStats: '5'\n  viewDeadlines: '6'\n  viewTeam: '7'\n  search: F3\n---\n"
    )
    expect(settings).not.toHaveProperty('compact')
    expect(settings).not.toHaveProperty('gitAutoCommit')
    expect(settings).not.toHaveProperty('pomodoroWork')
    expect(settings.shortcuts).not.toHaveProperty('viewStats')
    expect([settings.shortcuts.viewDeadlines, settings.shortcuts.viewTeam, settings.shortcuts.search]).toEqual(['5', '6', 'F3'])
  })

  it('handmatig geschreven kaart zonder frontmatter wordt ingelezen', async () => {
    const { slug } = await store.createBoard('Handmatig')
    await fs.writeFile(path.join(dir, 'boards', slug, 'cards', 'mijn-notitie.md'), '# Handgeschreven\n\nTekst')
    const data = await store.loadBoard(slug)
    expect(data.cards[0].title).toBe('Handgeschreven')
    expect(data.cards[0].column).toBe('todo') // onbekende kolom → eerste kolom
  })

  it('bord dupliceren (met en zonder kaarten) en hernoemen', async () => {
    const { slug } = await store.createBoard('Bron')
    await store.createCard(slug, { title: 'Een' })
    const full = await store.duplicateBoard(slug, true)
    expect(full.title).toBe('Bron (kopie)')
    expect(full.cardCount).toBe(1)
    const empty = await store.duplicateBoard(slug, false)
    expect(empty.slug).not.toBe(full.slug)
    expect((await store.loadBoard(empty.slug)).cards).toHaveLength(0)
    expect((await store.loadBoard(empty.slug)).meta.columns).toEqual((await store.loadBoard(slug)).meta.columns)
    await store.renameBoard(slug, 'Nieuwe naam', '🚀')
    const meta = await store.readBoardMeta(slug)
    expect([meta?.title, meta?.icon]).toEqual(['Nieuwe naam', '🚀'])
  })

  it('deadlines/events opslaan, ophalen en verwijderen', async () => {
    const { slug } = await store.createBoard('Studie')
    const card = await store.createCard(slug, { title: 'Verslag schrijven' })
    const ev = await store.saveEvent(slug, {
      id: '', file: '', title: 'Inleveren verslag', date: '2026-12-18', time: '23:59', kind: 'deadline',
      people: ['Sanne', 'Dr. de Vries'], location: 'Canvas', body: 'PDF, max 20 pagina’s', extra: {}
    })
    expect(ev.file).toMatch(/-inleveren-verslag\.md$/)
    await store.saveEvent(slug, { id: '', file: '', title: 'Tentamenweek', date: '2026-12-01', endDate: '2026-12-05', kind: 'event', people: [], body: '', extra: {} })
    const data = await store.loadBoard(slug)
    expect(data.events.map((e) => e.title)).toEqual(['Tentamenweek', 'Inleveren verslag'])
    const back = data.events[1]
    expect([back.time, back.people, back.location, back.body]).toEqual(['23:59', ['Sanne', 'Dr. de Vries'], 'Canvas', 'PDF, max 20 pagina’s'])
    expect(card.id).toBeTruthy()
    await store.deleteEvent(slug, back)
    expect((await store.loadBoard(slug)).events).toHaveLength(1)
  })

  it('sprints opslaan en ophalen', async () => {
    const { slug } = await store.createBoard('Scrum')
    const s = await store.saveSprint(slug, { slug: '', name: 'Sprint 1', status: 'planned', body: '', extra: {} })
    expect(s.slug).toBe('sprint-1')
    const data = await store.loadBoard(slug)
    expect(data.sprints.map((x) => x.name)).toEqual(['Sprint 1'])
  })

  it('weigert paden buiten de werkruimte', () => {
    expect(store.resolveInside('../../etc/passwd')).toBeNull()
    expect(store.resolveInside('boards/x/board.md')).not.toBeNull()
  })

  it('een vreemd kaart-id (bv. "../cards" uit een gesynchroniseerd bestand) kan geen map weggooien', async () => {
    const { slug } = await store.createBoard('Veilig')
    const cardsDir = path.join(dir, 'boards', slug, 'cards')
    await store.createCard(slug, { title: 'Gewone kaart' })
    await fs.writeFile(path.join(cardsDir, 'vreemd.md'), '---\nid: ../cards\ntitle: Vreemd\ncolumn: todo\n---\n')
    const data = await store.loadBoard(slug)
    const vreemd = data.cards.find((c) => c.title === 'Vreemd')!
    // het id wordt bij het lezen één gewone naam, zonder padtekens
    expect(vreemd.id).not.toMatch(/[\\/]/)
    expect(vreemd.id).not.toBe('..')
    // verwijderen raakt alleen die ene kaart; cards/ en de andere kaart blijven
    await store.deleteCard(slug, vreemd.id)
    const left = (await store.loadBoard(slug)).cards.map((c) => c.title)
    expect(left).toEqual(['Gewone kaart'])
    await expect(fs.access(cardsDir)).resolves.toBeUndefined()

    // ook als zo'n id rechtstreeks binnenkomt: weigeren en niets verplaatsen
    await expect(store.deleteCard(slug, '../cards')).rejects.toThrow(/Ongeldige kaart-id/)
    await expect(store.deleteCard(slug, '..')).rejects.toThrow(/Ongeldige kaart-id/)
    expect((await store.loadBoard(slug)).cards.map((c) => c.title)).toEqual(['Gewone kaart'])
    const card = (await store.loadBoard(slug)).cards[0]
    await expect(store.saveCard(slug, { ...card, id: '..\\..\\x' })).rejects.toThrow(/Ongeldige kaart-id/)
    await expect(store.addAttachmentData(slug, '../..', 'x.txt', new Uint8Array([1]))).rejects.toThrow(/Ongeldige kaart-id/)
    await expect(store.deleteBoard('..')).rejects.toThrow(/Ongeldige bordnaam/)
    await expect(store.deleteSprint(slug, '../board')).rejects.toThrow(/Ongeldige sprintnaam/)
    await expect(fs.access(path.join(dir, 'boards', slug, 'board.md'))).resolves.toBeUndefined()
  })

  it('gelijktijdige opslagen van dezelfde kaart lukken allemaal en de laatste wint', async () => {
    const { slug } = await store.createBoard('Volgorde')
    const card = await store.createCard(slug, { title: 'Start' })
    const cardsDir = path.join(dir, 'boards', slug, 'cards')
    const titles = ['A', 'B', 'C', 'D', 'E', 'F']
    const results = await Promise.allSettled(titles.map((t) => store.saveCard(slug, { ...card, title: t })))
    expect(results.filter((r) => r.status === 'rejected')).toEqual([])
    expect(await fs.readFile(path.join(cardsDir, card.file), 'utf8')).toContain('title: F')
    expect((await fs.readdir(cardsDir)).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  it('een opslag die even moet wachten (bestand vastgehouden) overschrijft een nieuwere niet', async () => {
    const { slug } = await store.createBoard('Vastgehouden')
    const card = await store.createCard(slug, { title: 'Start' })
    const file = path.join(dir, 'boards', slug, 'cards', card.file)
    const realRename = fs.rename
    let held = false
    // de eerste keer houdt "OneDrive" het kaartbestand vast
    const spy = vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      if (!held && String(to) === file) {
        held = true
        throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' })
      }
      return realRename(from, to)
    })
    try {
      await Promise.all([store.saveCard(slug, { ...card, title: 'Oud' }), store.saveCard(slug, { ...card, title: 'Nieuw' })])
    } finally {
      spy.mockRestore()
    }
    expect(held).toBe(true)
    expect(await fs.readFile(file, 'utf8')).toContain('title: Nieuw')
  })

  it('archiveren en meteen terugzetten: de kaart raakt niet kwijt en staat waar de laatste actie hem zette', async () => {
    const { slug } = await store.createBoard('Heen en weer')
    const card = await store.createCard(slug, { title: 'Pingpong' })
    const inCards = (): Promise<boolean> => fs.access(path.join(dir, 'boards', slug, 'cards', card.file)).then(() => true, () => false)
    const inArchive = (): Promise<boolean> => fs.access(path.join(dir, 'boards', slug, 'archive', card.file)).then(() => true, () => false)
    for (let i = 0; i < 5; i++) {
      await Promise.all([store.saveCard(slug, { ...card, archived: true }), store.saveCard(slug, { ...card, archived: undefined })])
      expect([await inCards(), await inArchive()]).toEqual([true, false])
      await Promise.all([store.saveCard(slug, { ...card, archived: undefined }), store.setArchived(slug, card.id, true)])
      expect([await inCards(), await inArchive()]).toEqual([false, true])
      await store.setArchived(slug, card.id, false)
    }
    // en verwijderen direct na opslaan: weg, niet half
    await Promise.all([store.saveCard(slug, { ...card, title: 'Laatste' }), store.deleteCard(slug, card.id)])
    expect([await inCards(), await inArchive()]).toEqual([false, false])
  })

  it('een kaart-bestandsnaam met een pad erin schrijft toch in cards/', async () => {
    const { slug } = await store.createBoard('Bestandsnaam')
    const card = await store.createCard(slug, { title: 'Pad' })
    const saved = await store.saveCard(slug, { ...card, file: '../../buiten.md' })
    expect(saved.file).toBe('buiten.md')
    await expect(fs.access(path.join(dir, 'boards', slug, 'cards', 'buiten.md'))).resolves.toBeUndefined()
    await expect(fs.access(path.join(dir, 'buiten.md'))).rejects.toThrow()
  })
})

describe('kaart-id opschonen', () => {
  it('laat gewone id\'s staan en maakt van padtekens, punten en apparaatnamen een gewone naam', async () => {
    const { cleanId } = await import('../src/main/storage/markdown')
    expect(cleanId('k8f3a2', 'k8f3a2-titel.md')).toBe('k8f3a2')
    expect(cleanId('../cards', 'x.md')).toBe('.._cards')
    expect(cleanId('..', 'x-titel.md')).toBe('x-titel')
    expect(cleanId('a\\b:c', 'x.md')).toBe('a_b_c')
    expect(cleanId('naam. ', 'x.md')).toBe('naam')
    expect(cleanId('CON', 'x.md')).toBe('CON_')
    expect(cleanId(undefined, 'los-bestand.md')).toBe('los-bestand')
    expect(parseCard('---\nid: ../../x\ntitle: T\n---\n', 'f.md').id).toBe('.._.._x')
    // een subtaak blijft bij zijn (opgeschoonde) hoofdtaak horen
    expect(parseCard('---\nid: kind\nparent: ../../x\ntitle: T\n---\n', 'k.md').parent).toBe('.._.._x')
    expect(parseCard('---\nid: kind\nparent: abc123\ntitle: T\n---\n', 'k.md').parent).toBe('abc123')
    expect(parseCard('---\nid: kind\ntitle: T\n---\n', 'k.md').parent).toBeUndefined()
  })
})

describe('Mijn dag per persoon', () => {
  it('leest de oude notatie (zonder naam) en die telt als van jou', () => {
    const card = parseCard('---\nid: a\ntitle: A\ncolumn: todo\nplanned: 2026-12-02\nplanOrder: 1000\n---\n', 'a.md')
    expect(card.planned).toEqual({ '': '2026-12-02' })
    expect(myPlan(card, 'Joris')).toEqual({ date: '2026-12-02', order: 1000 })
    // zodra je hem aanpast, staat hij op jouw naam
    const mine = withMyPlan(card, 'Joris', '2026-12-03', 5)
    expect(mine.planned).toEqual({ Joris: '2026-12-03' })
    expect(mine.planOrder).toEqual({ Joris: 5 })
  })

  it('iedereen een eigen planning in hetzelfde kaartbestand', () => {
    const card = parseCard(
      '---\nid: b\ntitle: B\ncolumn: todo\nplanned:\n  Joris: 2026-12-02\n  Sanne: 2026-12-03\nplanOrder:\n  Joris: 1000\n---\n',
      'b.md'
    )
    expect(myPlan(card, 'Joris')).toEqual({ date: '2026-12-02', order: 1000 })
    expect(myPlan(card, 'Sanne')).toEqual({ date: '2026-12-03', order: undefined })
    expect(myPlan(card, 'Piet')).toBeUndefined()
    const off = withMyPlan(card, 'Joris', null)
    expect(off.planned).toEqual({ Sanne: '2026-12-03' })
    expect(off.planOrder).toBeUndefined()
    const text = serializeCard(off)
    expect(text).toContain('Sanne:')
    expect(text).not.toContain('Joris')
    // helemaal van de planning af: geen planned-veld meer
    expect(serializeCard(withMyPlan(off, 'Sanne', null))).not.toContain('planned')
  })
})

describe('gedeelde organisatie', () => {
  let dir: string
  const memory = (): PersonalStore & { data: Map<string, unknown> } => {
    const data = new Map<string, unknown>()
    return {
      data,
      async get(root) {
        return data.get(root) as never
      },
      async set(root, values) {
        data.set(root, values)
      }
    }
  }
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-share-'))
  })
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true })
  })

  it('niet gedeeld: alles in workspace.md; gedeeld: persoonlijke instellingen per pc', async () => {
    const joris = memory()
    const a = new WorkspaceStore(dir, undefined, joris)
    await a.init()
    const wsFile = path.join(dir, 'workspace.md')
    let s = await a.readSettings()
    await a.saveSettings({ ...s, userName: 'Joris', theme: 'dark', orgName: 'Team' })
    expect(await fs.readFile(wsFile, 'utf8')).toContain('userName: Joris')
    expect(joris.data.size).toBe(0)

    // een planning van vóór het delen (zonder naam)
    const { slug } = await a.createBoard('Project')
    const card = await a.createCard(slug, { title: 'Oud gepland', planned: { '': '2026-12-02' }, planOrder: { '': 7 } })

    // delen aanzetten
    s = await a.readSettings()
    await a.saveSettings({ ...s, shared: true })
    const text = await fs.readFile(wsFile, 'utf8')
    expect(text).toContain('shared: true')
    expect(text).toContain('orgName: Team')
    expect(text).not.toContain('userName')
    expect(text).not.toContain('theme')
    expect(await a.readSettings()).toMatchObject({ userName: 'Joris', theme: 'dark', orgName: 'Team', shared: true })
    // de oude planning staat nu op naam van Joris
    const back = (await a.loadBoard(slug)).cards.find((c) => c.id === card.id)!
    expect(back.planned).toEqual({ Joris: '2026-12-02' })
    expect(back.planOrder).toEqual({ Joris: 7 })
    expect(back.updated).toBe(card.updated)

    // een andere pc (Sanne) opent dezelfde map: eigen (lege) naam, wel dezelfde organisatie
    const sanne = memory()
    const b = new WorkspaceStore(dir, undefined, sanne)
    const sb = await b.readSettings()
    expect(sb).toMatchObject({ userName: '', theme: 'system', orgName: 'Team', shared: true })
    await b.saveSettings({ ...sb, userName: 'Sanne', theme: 'light' })
    expect(await fs.readFile(wsFile, 'utf8')).not.toContain('Sanne')
    expect((await a.readSettings()).userName).toBe('Joris')
    expect((await b.readSettings()).userName).toBe('Sanne')

    // delen weer uit: de instellingen van deze pc gaan terug in workspace.md
    await a.saveSettings({ ...(await a.readSettings()), shared: false })
    const plain = await fs.readFile(wsFile, 'utf8')
    expect(plain).toContain('userName: Joris')
    expect(plain).not.toContain('shared')
  })

  it('conflictkopie van de sync-dienst: één kaart, de oude versie naar .trash', async () => {
    const store = new WorkspaceStore(dir)
    await store.init()
    const { slug } = await store.createBoard('Sync')
    const card = await store.createCard(slug, { title: 'Taak' })
    const cardsDir = path.join(dir, 'boards', slug, 'cards')
    const copyName = card.file.replace(/\.md$/, '-LAPTOP.md')
    // de kopie is nieuwer (bv. de wijziging van iemand anders)
    await fs.writeFile(path.join(cardsDir, copyName), serializeCard({ ...card, title: 'Taak (aangepast)', updated: '2999-01-01T00:00:00.000Z' }))
    const data = await store.loadBoard(slug)
    expect(data.cards.filter((c) => c.id === card.id)).toHaveLength(1)
    const kept = data.cards.find((c) => c.id === card.id)!
    expect(kept.title).toBe('Taak (aangepast)')
    // de nieuwste versie heeft weer de oorspronkelijke bestandsnaam
    expect(kept.file).toBe(card.file)
    expect(await fs.readdir(cardsDir)).toEqual([card.file])
    expect(await fs.readFile(path.join(cardsDir, card.file), 'utf8')).toContain('Taak (aangepast)')
    // de oude versie staat herstelbaar in .trash
    const trash = await fs.readdir(path.join(dir, '.trash'))
    expect(trash.some((f) => f.includes(card.file))).toBe(true)
  })

  it('conflictkopie: opmerkingen van beide versies blijven bewaard en de app krijgt een seintje', async () => {
    const store = new WorkspaceStore(dir)
    const seen: string[] = []
    store.onConflict = (_b, title) => seen.push(title)
    await store.init()
    const { slug } = await store.createBoard('Sync3')
    const comment = (at: string, who: string, text: string): string => `### ${at} · ${who}\n${text}\n`
    const original = `Uitleg\n\n## Opmerkingen\n\n${comment('2026-12-01 10:00', 'Joris', 'Eerste opmerking')}`
    const card = await store.createCard(slug, { title: 'Samen', body: original })
    const cardsDir = path.join(dir, 'boards', slug, 'cards')
    const newer = original.replace('Uitleg', 'Nieuwe uitleg') + '\n' + comment('2026-12-02 09:00', 'Sanne', 'Tweede opmerking')
    await fs.writeFile(path.join(cardsDir, card.file.replace(/\.md$/, '-LAPTOP.md')), serializeCard({ ...card, body: newer, updated: '2999-01-01T00:00:00.000Z' }))
    const kept = (await store.loadBoard(slug)).cards.find((c) => c.id === card.id)!
    expect(kept.body).toContain('Nieuwe uitleg')
    expect(kept.body).toContain('Tweede opmerking')
    expect(kept.body.match(/Eerste opmerking/g)).toHaveLength(1)
    expect(seen).toEqual(['Samen'])
  })

  it('conflictkopie: een opmerking alleen in de oudere versie gaat niet verloren', async () => {
    const store = new WorkspaceStore(dir)
    await store.init()
    const { slug } = await store.createBoard('Sync4')
    const card = await store.createCard(slug, { title: 'Oud', body: 'Tekst\n\n## Opmerkingen\n\n### 2026-12-01 10:00 · Sanne\nAlleen hier\n' })
    const cardsDir = path.join(dir, 'boards', slug, 'cards')
    await fs.writeFile(path.join(cardsDir, card.file.replace(/\.md$/, '-PC.md')), serializeCard({ ...card, body: 'Tekst', updated: '2999-01-01T00:00:00.000Z' }))
    const kept = (await store.loadBoard(slug)).cards.find((c) => c.id === card.id)!
    expect(kept.body).toContain('Alleen hier')
    expect(await fs.readFile(path.join(cardsDir, card.file), 'utf8')).toContain('Alleen hier')
  })

  it('prullenbak: na 30 dagen automatisch weg, recente items en eigen bestanden blijven', async () => {
    const store = new WorkspaceStore(dir)
    await store.init()
    const { slug } = await store.createBoard('Prullenbak')
    const oud = await store.createCard(slug, { title: 'Oud' })
    const nieuw = await store.createCard(slug, { title: 'Nieuw' })
    // een bijlage, zodat ook een map in .trash komt
    const att = store.attachmentDir(slug, oud.id)
    await fs.mkdir(att, { recursive: true })
    await fs.writeFile(path.join(att, 'foto.jpg'), 'x')
    await store.deleteCard(slug, oud.id)
    await store.deleteCard(slug, nieuw.id)
    const trash = path.join(dir, '.trash')
    await fs.writeFile(path.join(trash, 'zelf-neergezet.txt'), 'blijft')
    const before = await fs.readdir(trash)
    // doe alsof "Oud" (kaart + bijlagen) 31 dagen geleden is weggegooid
    const old = new Date(Date.now() - 31 * 86_400_000).toISOString().replace(/[:.]/g, '-')
    for (const f of before.filter((f) => f.includes(oud.id))) {
      await fs.rename(path.join(trash, f), path.join(trash, f.replace(/^[^_]+__/, `${old}__`)))
    }
    expect(await store.purgeTrash()).toBe(2)
    const after = await fs.readdir(trash)
    expect(after.some((f) => f.includes(oud.id))).toBe(false)
    expect(after.some((f) => f.includes(nieuw.id))).toBe(true)
    expect(after).toContain('zelf-neergezet.txt')
    // geen prullenbak: gewoon niets doen
    const leeg = new WorkspaceStore(await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-leeg-')))
    expect(await leeg.purgeTrash()).toBe(0)
  })

  it('kaart tegelijk in cards/ en archive/ (tijdens synchroniseren): alleen de nieuwste tonen', async () => {
    const store = new WorkspaceStore(dir)
    await store.init()
    const { slug } = await store.createBoard('Sync2')
    const card = await store.createCard(slug, { title: 'Actief' })
    const archiveDir = path.join(dir, 'boards', slug, 'archive')
    await fs.mkdir(archiveDir, { recursive: true })
    await fs.writeFile(path.join(archiveDir, card.file), serializeCard({ ...card, archived: true, updated: '2000-01-01T00:00:00.000Z' }))
    const data = await store.loadBoard(slug)
    expect(data.cards.map((c) => c.id)).toContain(card.id)
    expect(data.archived.map((c) => c.id)).not.toContain(card.id)
    // er wordt niets verplaatst of weggegooid
    await expect(fs.access(path.join(archiveDir, card.file))).resolves.toBeUndefined()
  })

  it('herkent cloudmappen en organisaties binnen elkaar', () => {
    const env = { OneDrive: 'C:\\Users\\x\\OneDrive' }
    expect(cloudServiceFor('C:\\Users\\x\\OneDrive\\Kanban-Team', env)).toBe('OneDrive')
    expect(cloudServiceFor('C:\\Users\\x\\OneDrive - TU Eindhoven\\Team', {})).toBe('OneDrive')
    expect(cloudServiceFor('G:\\Mijn Drive\\Team', {})).toBe('Google Drive')
    expect(cloudServiceFor('D:\\Dropbox\\Team', {})).toBe('Dropbox')
    expect(cloudServiceFor('C:\\Kanban\\Persoonlijk', env)).toBeNull()
    const refs = [
      { path: 'C:\\Users\\x\\OneDrive\\Team', name: 'Team', color: '#000', icon: '' },
      { path: 'C:\\Users\\x\\OneDrive\\Team\\Prive', name: 'Privé', color: '#000', icon: '' },
      { path: 'C:\\Users\\x\\OneDrive', name: 'Alles', color: '#000', icon: '' },
      { path: 'C:\\Kanban\\Werk', name: 'Werk', color: '#000', icon: '' }
    ]
    const check = shareCheck('C:\\Users\\x\\OneDrive\\Team', refs, env)
    expect(check.cloud).toBe('OneDrive')
    expect(check.inside.map((o) => o.name)).toEqual(['Privé'])
    expect(check.around.map((o) => o.name)).toEqual(['Alles'])
  })
})

describe('jouw profiel in het team', () => {
  const meta = (): BoardMeta => ({ ...newBoardMeta('b', 'Bord'), team: [{ name: 'Sanne', role: 'Ontwerper' }] })

  it('zet jou bovenaan in het team, met je profielgegevens', () => {
    const m = meta()
    const out = withMember(m, { name: 'Joris', role: 'Projectleider', email: ' ', color: '#22c55e' })
    expect(out.team).toEqual([{ name: 'Joris', role: 'Projectleider', color: '#22c55e' }, { name: 'Sanne', role: 'Ontwerper' }])
    // niets veranderd: hetzelfde object (dan wordt board.md niet opnieuw geschreven)
    expect(withMember(out, { name: 'Joris', role: 'Projectleider', color: '#22c55e' })).toBe(out)
  })

  it('je profielfoto staat bij je teamvermelding en blijft bewaard in board.md', () => {
    const withPhoto = withMember(meta(), { name: 'Joris', photo: 'photos/joris-1a2b3c4d.jpg' })
    expect(withPhoto.team[0]).toEqual({ name: 'Joris', photo: 'photos/joris-1a2b3c4d.jpg' })
    // nieuwe foto = nieuwe naam: de vermelding wordt bijgewerkt
    expect(withMember(withPhoto, { name: 'Joris', photo: 'photos/joris-99999999.jpg' }).team[0].photo).toBe('photos/joris-99999999.jpg')
    const back = parseBoard(serializeBoard(withPhoto), 'b')
    expect(back.team[0].photo).toBe('photos/joris-1a2b3c4d.jpg')
    // een vreemd pad (buiten photos/) wordt genegeerd
    const evil = parseBoard(serializeBoard({ ...withPhoto, team: [{ name: 'X', photo: '../../geheim.jpg' }] }), 'b')
    expect(evil.team[0].photo).toBeUndefined()
  })

  it('werkt je gegevens bij en vervangt je oude naam na hernoemen', () => {
    const m = withMember(meta(), { name: 'Joris' })
    const updated = withMember(m, { name: 'Joris', phone: '0612345678' })
    expect(updated.team[0]).toEqual({ name: 'Joris', phone: '0612345678' })
    const renamed = withMember(updated, { name: 'Joris V.' }, 'Joris')
    expect(renamed.team.map((t) => t.name)).toEqual(['Joris V.', 'Sanne'])
  })

  it('je profielnaam geldt in elke organisatie', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-profile-'))
    try {
      const store = new WorkspaceStore(dir, undefined, {
        get: async () => undefined,
        set: async () => undefined,
        profileName: async () => 'Joris'
      })
      await store.init()
      expect((await store.readSettings()).userName).toBe('Joris')
    } finally {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })
})

describe('export/import', () => {
  it('export bevat kolommen en kaarten', () => {
    const meta = newBoardMeta('b', 'Bord')
    const card = parseCard('---\nid: x\ntitle: Taak\ncolumn: todo\n---\n- [ ] a\n', 'x.md')
    const md = boardToMarkdown({ meta, cards: [card], archived: [], sprints: [], events: [] })
    expect(md).toContain('# Bord')
    expect(md).toContain('## Te doen (1)')
    expect(md).toContain('### Taak')
  })
})

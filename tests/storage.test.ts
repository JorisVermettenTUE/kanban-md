import { describe, expect, it, beforeEach, afterEach } from 'vitest'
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
  newBoardMeta
} from '../src/main/storage/markdown'
import { WorkspaceStore, uniqueName } from '../src/main/storage/workspace'
import { boardToMarkdown, trelloToBoard } from '../src/main/storage/exchange'
import { addChecklistItem, addComment, checklistStats, splitBody, toggleChecklistItem } from '../src/shared/body'
import { orderBetween, slugify } from '../src/shared/util'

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
    await store.saveSettings({ ...settings, orgName: 'TU/e', orgColor: '#c72125', orgIcon: '🎓', pomodoroWork: 50 })
    const again = await store.readSettings()
    expect([again.orgName, again.orgColor, again.orgIcon, again.pomodoroWork]).toEqual(['TU/e', '#c72125', '🎓', 50])
    expect(again.shortcuts.moveLeft).toBe('Shift+ArrowLeft')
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
})

describe('export/import', () => {
  it('Trello-import zet lijsten, labels, checklists en opmerkingen om', () => {
    const { meta, cards } = trelloToBoard({
      name: 'Trello bord',
      lists: [
        { id: 'l1', name: 'To Do', pos: 1 },
        { id: 'l2', name: 'Done', pos: 2 }
      ],
      labels: [{ id: 'lab1', name: 'Urgent', color: 'red' }],
      cards: [{ id: 'c1', name: 'Kaart', idList: 'l1', idLabels: ['lab1'], desc: 'Omschrijving', due: '2026-12-05T12:00:00.000Z' }],
      checklists: [{ id: 'cl', idCard: 'c1', name: 'Taken', checkItems: [{ name: 'A', state: 'complete' }, { name: 'B', state: 'incomplete' }] }],
      actions: [{ type: 'commentCard', date: '2026-11-01T09:30:00.000Z', data: { text: 'Hoi', card: { id: 'c1' } }, memberCreator: { fullName: 'Piet' } }]
    })
    expect(meta.columns.map((c) => c.name)).toEqual(['To Do', 'Done'])
    expect(meta.columns[1].done).toBe(true)
    expect(cards[0].labels).toHaveLength(1)
    expect(cards[0].due).toBe('2026-12-05')
    expect(checklistStats(cards[0].body)).toEqual({ done: 1, total: 2 })
    expect(splitBody(cards[0].body).comments[0].author).toBe('Piet')
  })
  it('export bevat kolommen en kaarten', () => {
    const meta = newBoardMeta('b', 'Bord')
    const card = parseCard('---\nid: x\ntitle: Taak\ncolumn: todo\n---\n- [ ] a\n', 'x.md')
    const md = boardToMarkdown({ meta, cards: [card], archived: [], sprints: [], events: [] })
    expect(md).toContain('# Bord')
    expect(md).toContain('## Te doen (1)')
    expect(md).toContain('### Taak')
  })
})

// De store van het scherm, met een nep-api in plaats van het hoofdproces.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BoardData, Card, DeletedCard } from '../src/shared/types'
import { newBoardMeta, newCard } from '../src/main/storage/markdown'

type Deferred = { cards: Card[]; resolve: () => void }

const pending: Deferred[] = []
/** true = antwoorden van saveMany pas als de test dat zegt (om de volgorde te kunnen omdraaien) */
let holdSaves = false

const api = {
  cards: {
    saveMany: vi.fn((_board: string, cards: Card[]): Promise<Card[]> => {
      const out = cards.map((c) => ({ ...c, updated: new Date().toISOString() }))
      if (!holdSaves) return Promise.resolve(out)
      return new Promise((resolve) => pending.push({ cards: out, resolve: () => resolve(out) }))
    }),
    delete: vi.fn(async (): Promise<DeletedCard | null> => ({ cardTrash: '.trash/x', attachmentsTrash: null })),
    undelete: vi.fn(async (_board: string, card: Card): Promise<Card> => card),
    create: vi.fn()
  }
}

let useStore: typeof import('../src/renderer/src/store').useStore

beforeAll(async () => {
  // de store pakt window.api bij het laden
  ;(globalThis as unknown as { window: unknown }).window = { api }
  ;({ useStore } = await import('../src/renderer/src/store'))
})

const card = (id: string, title: string, column = 'todo'): Card => ({ ...newCard({ column, title }), id, file: `${id}.md` })

function setBoard(cards: Card[]): void {
  const board: BoardData = { meta: newBoardMeta('b', 'Bord'), cards, archived: [], sprints: [], events: [] }
  useStore.setState({ board, boardSlug: 'b', undoStack: [], toasts: [] })
}

const st = (): ReturnType<typeof useStore.getState> => useStore.getState()
const find = (id: string): Card | undefined => st().board?.cards.find((c) => c.id === id) ?? st().board?.archived.find((c) => c.id === id)
const lastToast = (text: string): { text: string; action?: { run: () => void } } => {
  const t = [...st().toasts].reverse().find((x) => x.text.includes(text))
  if (!t) throw new Error(`geen melding met "${text}"`)
  return t
}

beforeEach(() => {
  holdSaves = false
  pending.length = 0
  vi.clearAllMocks()
})

describe('ongedaan maken vanuit een melding', () => {
  it('draait precies de actie van die melding terug, niet een latere andere actie', async () => {
    setBoard([card('a', 'Kaart A'), card('b', 'Kaart B')])
    await st().deleteCard('a')
    const toastA = lastToast('verwijderd')
    // daarna nog iets anders gedaan: kaart B verplaatst
    await st().updateCard({ ...find('b')!, column: 'doing' }, 'verplaatsen')
    toastA.action!.run()
    await vi.waitFor(() => expect(find('a')).toBeDefined())
    expect(api.cards.undelete).toHaveBeenCalledTimes(1)
    // B is niet teruggezet
    expect(find('b')!.column).toBe('doing')
    expect(st().undoStack.map((e) => e.label)).toEqual(['verplaatsen'])
  })

  it('weigert als dezelfde kaart daarna nog is gewijzigd (dan zou die wijziging ook verdwijnen)', async () => {
    setBoard([card('a', 'Kaart A')])
    await st().archiveCard('a')
    const toast = lastToast('gearchiveerd')
    await st().updateCard({ ...find('a')!, title: 'Nieuwe titel' }, 'titel')
    toast.action!.run()
    await vi.waitFor(() => expect(lastToast('niet meer los ongedaan')).toBeDefined())
    expect(find('a')!.title).toBe('Nieuwe titel')
    expect(find('a')!.archived).toBe(true)
    // Ctrl+Z gaat gewoon stap voor stap
    await st().undo()
    expect(find('a')!.title).toBe('Kaart A')
    expect(find('a')!.archived).toBe(true)
    await st().undo()
    expect(find('a')!.archived).toBeUndefined()
  })

  it('een melding van een stap die er niet meer is, doet niets', async () => {
    setBoard([card('a', 'Kaart A')])
    await st().archiveCard('a')
    const toast = lastToast('gearchiveerd')
    await st().undo() // al met Ctrl+Z teruggedraaid
    const saves = api.cards.saveMany.mock.calls.length
    toast.action!.run()
    await vi.waitFor(() => expect(lastToast('kan niet meer ongedaan')).toBeDefined())
    expect(api.cards.saveMany.mock.calls.length).toBe(saves)
  })
})

describe('antwoorden van het opslaan', () => {
  it('een trager antwoord van een oudere opslag draait een nieuwere wijziging niet terug', async () => {
    setBoard([card('a', 'Begin')])
    holdSaves = true
    const first = st().updateCard({ ...find('a')!, title: 'Een' })
    const second = st().updateCard({ ...find('a')!, title: 'Twee' })
    expect(find('a')!.title).toBe('Twee')
    expect(pending).toHaveLength(2)
    pending[1].resolve()
    await second
    pending[0].resolve()
    await first
    expect(find('a')!.title).toBe('Twee')
  })

  it('een verwijderde kaart komt niet terug door een opslag die nog onderweg was', async () => {
    setBoard([card('a', 'Kaart A'), card('b', 'Kaart B')])
    holdSaves = true
    const saving = st().updateCard({ ...find('a')!, title: 'Bijna weg' })
    await st().deleteCard('a')
    pending[0].resolve()
    await saving
    expect(find('a')).toBeUndefined()
    expect(find('b')).toBeDefined()
  })
})

describe('automatisch archiveren en archief opruimen', () => {
  const daysAgo = (n: number): string => new Date(Date.now() - n * 864e5).toISOString()
  const doneCol = (): string => st().board!.meta.columns.find((c) => c.done)!.id
  const klaar = (id: string, dagen: number): Card => ({ ...card(id, id, doneCol()), history: [{ column: doneCol(), at: daysAgo(dagen) }] })

  it('archiveert standaard na 7 dagen in een klaar-kolom', async () => {
    setBoard([])
    setBoard([klaar('oud', 8), klaar('nieuw', 2), card('bezig', 'Bezig', 'doing')])
    await st().autoArchive()
    expect(find('oud')!.archived).toBe(true)
    expect(find('nieuw')!.archived).toBeUndefined()
    expect(find('bezig')!.archived).toBeUndefined()
  })

  it('0 dagen = nooit archiveren', async () => {
    setBoard([])
    setBoard([klaar('oud', 100)])
    useStore.setState({ board: { ...st().board!, meta: { ...st().board!.meta, settings: { ...st().board!.meta.settings, autoArchiveDays: 0 } } } })
    await st().autoArchive()
    expect(find('oud')!.archived).toBeUndefined()
  })

  it('ruimt gearchiveerde kaarten standaard na een jaar op (naar de prullenbak)', async () => {
    setBoard([])
    const oud = { ...card('oud', 'Oud'), archived: true as const, updated: daysAgo(400) }
    const recent = { ...card('recent', 'Recent'), archived: true as const, updated: daysAgo(100) }
    useStore.setState({ board: { ...st().board!, archived: [oud, recent] } })
    await st().autoArchive()
    expect(api.cards.delete).toHaveBeenCalledWith('b', 'oud')
    expect(api.cards.delete).toHaveBeenCalledTimes(1)
    expect(st().board!.archived.map((c) => c.id)).toEqual(['recent'])
    expect(lastToast('Archief opgeruimd').text).toContain('1 kaart')
  })

  it('archief opruimen op "nooit" laat alles staan', async () => {
    setBoard([])
    const oud = { ...card('oud', 'Oud'), archived: true as const, updated: daysAgo(4000) }
    const b = st().board!
    useStore.setState({ board: { ...b, archived: [oud], meta: { ...b.meta, settings: { ...b.meta.settings, archiveCleanupDays: 0 } } } })
    await st().autoArchive()
    expect(api.cards.delete).not.toHaveBeenCalled()
  })
})

import { create } from 'zustand'
import type {
  BoardData,
  BoardEvent,
  BoardMeta,
  Card,
  CardFilter,
  DeletedCard,
  MyDayItem,
  Sprint,
  TeamMember,
  WorkspaceInfo,
  WorkspaceSettings
} from '@shared/types'
import { archiveCleanupAfter, autoArchiveAfter } from '@shared/types'
import { myPlan, nowIso, todayIso, withMyPlan } from '@shared/util'
import { friendlyError } from './errors'

export type View = 'board' | 'list' | 'calendar' | 'backlog' | 'deadlines' | 'team'
export type Modal = 'settings' | 'boardSettings' | 'palette' | 'archive' | null

interface UndoEntry {
  /** vast nummer, zodat "Ongedaan maken" in een melding precies déze actie terugdraait */
  id: number
  label: string
  /** kaarten zoals ze vóór de actie waren; `null` betekent: kaart bestond niet (verwijderen bij undo) */
  before: { id: string; card: Card | null; deleted?: DeletedCard | null }[]
}

interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

interface State {
  ws: WorkspaceInfo | null
  loading: boolean
  boardSlug: string | null
  board: BoardData | null
  view: View
  filter: CardFilter
  sprintFilter: string // 'active' | 'all' | 'backlog' | sprint-slug
  openCardId: string | null
  selectedCardId: string | null
  hoverFamily: string | null
  cardMenu: { id: string; x: number; y: number } | null
  /** focusscherm open */
  focusOpen: boolean
  /** focus-widget: klein zwevend venster naast de app */
  focusWidget: boolean
  /** gekozen duur voor de volgende focusronde (0 = timer zonder eindtijd) */
  focusMinutes: number
  /** lopende focusronde; minutes 0 = timer zonder eindtijd; pausedAt gezet = gepauzeerd */
  focusSession: { start: number; minutes: number; pausedAt?: number; pausedMs: number } | null
  focusBreak: { until: number; minutes: number; long: boolean } | null
  /** "Mijn dag" open i.p.v. een bord */
  myDay: boolean
  /** agenda over al je borden en organisaties */
  agenda: boolean
  /** deadline/afspraak die de Deadlines-tab meteen moet openen */
  openEventId: string | null
  modal: Modal
  settingsTab: string
  undoStack: UndoEntry[]
  toasts: Toast[]
  /** jouw profiel (voor alle organisaties); null = nog niet aangemaakt */
  profile: TeamMember | null

  init(): Promise<void>
  saveProfile(p: TeamMember): Promise<boolean>
  pickWorkspace(): Promise<void>
  openWorkspace(path: string): Promise<void>
  closeWorkspace(): Promise<void>
  refreshWorkspace(): Promise<void>
  saveSettings(s: WorkspaceSettings): Promise<void>

  selectBoard(slug: string | null): Promise<void>
  reloadBoard(): Promise<void>
  createBoard(title: string): Promise<void>
  deleteBoard(slug: string): Promise<void>
  renameBoard(slug: string, title: string, icon?: string): Promise<void>
  duplicateBoard(slug: string, withCards: boolean): Promise<void>
  saveMeta(meta: BoardMeta): Promise<void>

  createCard(partial: Partial<Card>, open?: boolean): Promise<Card | null>
  /** Geeft het nummer van de stap in "ongedaan maken" terug (voor een melding met een knop). */
  updateCard(card: Card, label?: string): Promise<number | undefined>
  /** Ctrl+klik: kaart op Mijn dag zetten (of er weer af halen). */
  toggleMyDay(id: string): Promise<void>
  updateCards(cards: Card[], label?: string): Promise<number | undefined>
  deleteCard(id: string): Promise<void>
  archiveCard(id: string): Promise<void>
  restoreCard(id: string): Promise<void>
  duplicateCard(id: string): Promise<void>
  /** Zonder nummer: de laatste stap (Ctrl+Z). Met nummer: precies die stap (knop in een melding). */
  undo(id?: number): Promise<void>

  saveEvent(e: BoardEvent): Promise<BoardEvent | null>
  deleteEvent(e: BoardEvent): Promise<void>
  saveSprint(s: Sprint): Promise<Sprint | null>
  deleteSprint(slug: string): Promise<void>

  setView(v: View): void
  setFilter(f: CardFilter): void
  setSprintFilter(s: string): void
  openCard(id: string | null): void
  selectCard(id: string | null): void
  setHoverFamily(id: string | null): void
  openCardMenu(id: string, x: number, y: number): void
  openFocus(): void
  setFocus(p: Partial<Pick<State, 'focusSession' | 'focusBreak' | 'focusWidget' | 'focusMinutes'>>): void
  setMyDay(on: boolean): void
  setAgenda(on: boolean): void
  /** borden in een eigen volgorde zetten (slepen in de zijbalk) */
  reorderBoards(slugs: string[]): Promise<void>
  openEvent(id: string | null): void
  openItem(item: MyDayItem): Promise<void>
  closeFocus(): void
  toggleTheme(): void
  closeCardMenu(): void
  autoArchive(): Promise<void>
  setModal(m: Modal, tab?: string): void
  toast(text: string, action?: Toast['action']): void
  dismissToast(id: number): void
}

const api = window.api
let toastSeq = 0
let undoSeq = 0
let autoArchiving = false
const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`
let archiveTimer: ReturnType<typeof setInterval> | undefined
// Per kaart het nummer van de laatst verstuurde wijziging (opslaan, verwijderen, terugzetten). Het antwoord
// van een oudere opslag die later terugkomt, mag een nieuwere wijziging in het scherm niet terugdraaien.
let saveSeq = 0
const lastChange = new Map<string, number>()
const markChange = (id: string): number => {
  const n = ++saveSeq
  lastChange.set(id, n)
  return n
}
// Kaarten die nu worden opgeslagen. Wordt het bord intussen opnieuw ingelezen (bv. door een melding van de
// bestandswachter), dan houden we voor die kaarten de versie in het scherm: op schijf staat dan nog de oude.
const saving = new Map<string, number>()
let unsubscribe: (() => void) | null = null

const lastBoardKey = (ws: string): string => `lastBoard:${ws}`
const safeLS = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  set(k: string, v: string): void {
    try {
      localStorage.setItem(k, v)
    } catch {
      /* negeren */
    }
  }
}

function replaceCard(data: BoardData, card: Card): BoardData {
  const cards = data.cards.filter((c) => c.id !== card.id)
  const archived = data.archived.filter((c) => c.id !== card.id)
  if (card.archived) archived.push(card)
  else cards.push(card)
  return { ...data, cards: cards.sort((a, b) => a.order - b.order), archived }
}

function removeCard(data: BoardData, id: string): BoardData {
  return { ...data, cards: data.cards.filter((c) => c.id !== id), archived: data.archived.filter((c) => c.id !== id) }
}

function findCard(data: BoardData | null, id: string): Card | undefined {
  return data?.cards.find((c) => c.id === id) ?? data?.archived.find((c) => c.id === id)
}

export const useStore = create<State>((set, get) => {
  const fail = (e: unknown): void => {
    console.error(e)
    get().toast(friendlyError(e))
  }

  const pushUndo = (entry: Omit<UndoEntry, 'id'>): number => {
    const id = ++undoSeq
    set((s) => ({ undoStack: [...s.undoStack.slice(-49), { ...entry, id }] }))
    return id
  }

  /** Knop "Ongedaan maken" voor een melding, gekoppeld aan één vaste stap. */
  const undoButton = (undoId: number | undefined): Toast['action'] =>
    undoId === undefined ? undefined : { label: 'Ongedaan maken', run: () => void get().undo(undoId) }

  /** Kaarten opslaan en het antwoord (bestandsnaam, tijdstempel) verwerken, maar alleen als er intussen niets nieuwers met die kaart is gebeurd. */
  const saveAndApply = async (boardSlug: string, cards: Card[]): Promise<void> => {
    const mine = new Map(cards.map((c) => [c.id, markChange(c.id)]))
    for (const c of cards) saving.set(c.id, (saving.get(c.id) ?? 0) + 1)
    let saved: Card[]
    try {
      saved = await api.cards.saveMany(boardSlug, cards)
    } finally {
      for (const c of cards) {
        const n = (saving.get(c.id) ?? 1) - 1
        if (n > 0) saving.set(c.id, n)
        else saving.delete(c.id)
      }
    }
    set((s) => {
      if (!s.board || s.boardSlug !== boardSlug) return {}
      let b = s.board
      for (const c of saved) if (lastChange.get(c.id) === mine.get(c.id)) b = replaceCard(b, c)
      return { board: b }
    })
  }

  const afterOpen = async (ws: WorkspaceInfo | null): Promise<void> => {
    set({ ws, board: null, boardSlug: null, openCardId: null, undoStack: [], filter: {} })
    if (!ws) return
    const remembered = safeLS.get(lastBoardKey(ws.path))
    const slug = ws.boards.find((b) => b.slug === remembered)?.slug ?? ws.boards[0]?.slug ?? null
    await get().selectBoard(slug)
    if (ws.created) {
      // lege map gekozen: meteen naam, kleur en icoon laten kiezen
      set({ modal: 'settings', settingsTab: 'general' })
      get().toast('Nieuwe organisatie aangemaakt: geef hem een naam en kleur')
    }
  }

  return {
    ws: null,
    loading: true,
    boardSlug: null,
    board: null,
    view: 'board',
    filter: {},
    sprintFilter: 'active',
    openCardId: null,
    selectedCardId: null,
    hoverFamily: null,
    cardMenu: null,
    focusOpen: false,
    focusWidget: false,
    focusMinutes: 25,
    focusSession: null,
    focusBreak: null,
    myDay: false,
    agenda: false,
    openEventId: null,
    modal: null,
    settingsTab: 'look',
    undoStack: [],
    toasts: [],
    profile: null,

    async init() {
      unsubscribe?.()
      // de app staat soms dagen open: elk uur nog eens archiveren en opruimen
      clearInterval(archiveTimer)
      archiveTimer = setInterval(() => void get().autoArchive(), 3600_000)
      unsubscribe = api.onChange((e) => {
        if (e.kind === 'conflict')
          get().toast(`"${e.title}" is tegelijk op twee pc's aangepast. De nieuwste versie staat op het bord (opmerkingen van beide zijn bewaard); de andere versie staat in de prullenbak (.trash).`)
        else if (e.kind === 'workspace') void get().refreshWorkspace()
        else if (e.board && e.board === get().boardSlug) void get().reloadBoard()
        else void get().refreshWorkspace()
      })
      try {
        // eerst je profiel (en eenmalig overnemen uit je bestaande naam), zodat je meteen in het team staat
        set({ profile: await api.profile.get() })
        await afterOpen(await api.workspace.current())
      } catch (e) {
        fail(e)
      }
      set({ loading: false })
    },

    async saveProfile(p) {
      try {
        await api.profile.save(p)
        set({ profile: await api.profile.get() })
        await get().refreshWorkspace()
        return true
      } catch (e) {
        fail(e)
        return false
      }
    },

    async pickWorkspace() {
      try {
        const ws = await api.workspace.pick()
        if (ws) await afterOpen(ws)
        if (ws?.added && ws.added > 1) get().toast(`${ws.added} organisaties toegevoegd. Wisselen doe je linksboven.`)
      } catch (e) {
        fail(e)
      }
    },

    async openWorkspace(path) {
      try {
        await afterOpen(await api.workspace.open(path))
      } catch (e) {
        fail(e)
      }
    },

    async closeWorkspace() {
      await api.workspace.close()
      set({ ws: null, board: null, boardSlug: null })
    },

    async refreshWorkspace() {
      const ws = await api.workspace.current()
      set({ ws })
      const slug = get().boardSlug
      if (ws && slug && !ws.boards.some((b) => b.slug === slug)) await get().selectBoard(ws.boards[0]?.slug ?? null)
      else if (slug) await get().reloadBoard()
    },

    async saveSettings(settings) {
      const ws = get().ws
      if (!ws) return
      set({ ws: { ...ws, settings } })
      try {
        await api.workspace.saveSettings(settings)
      } catch (e) {
        fail(e)
      }
    },

    async selectBoard(slug) {
      const ws = get().ws
      set({ boardSlug: slug, openCardId: null, filter: {}, undoStack: [], myDay: false, agenda: false })
      if (!slug) {
        set({ board: null })
        return
      }
      if (ws) safeLS.set(lastBoardKey(ws.path), slug)
      try {
        const board = await api.boards.load(slug)
        if (get().boardSlug !== slug) return
        const view = get().view
        set({
          board,
          sprintFilter: board.meta.settings.sprintsEnabled && board.sprints.some((s) => s.status === 'active') ? 'active' : 'all',
          view: view === 'backlog' && !board.meta.settings.sprintsEnabled ? 'board' : view
        })
        void get().autoArchive()
      } catch (e) {
        fail(e)
      }
    },

    async reloadBoard() {
      const slug = get().boardSlug
      if (!slug) return
      try {
        let board = await api.boards.load(slug)
        if (get().boardSlug === slug) {
          const local = get().board
          if (local) for (const id of saving.keys()) {
            const mine = findCard(local, id)
            if (mine) board = replaceCard(board, mine)
          }
          set({ board })
          void get().autoArchive()
        }
      } catch {
        await get().refreshWorkspace()
      }
    },

    async createBoard(title) {
      try {
        const summary = await api.boards.create(title)
        await get().refreshWorkspace()
        // een nieuw bord begint altijd op de Bord-tab (niet op de tab waar je net was, zoals Team)
        set({ view: 'board' })
        await get().selectBoard(summary.slug)
      } catch (e) {
        fail(e)
      }
    },

    async deleteBoard(slug) {
      try {
        const wasOpen = get().boardSlug === slug
        await api.boards.delete(slug)
        if (wasOpen) set({ boardSlug: null, board: null })
        await get().refreshWorkspace()
        const ws = get().ws
        if (wasOpen) await get().selectBoard(ws?.boards[0]?.slug ?? null)
        get().toast('Bord verplaatst naar de prullenbak (.trash) van deze organisatie')
      } catch (e) {
        fail(e)
      }
    },

    async renameBoard(slug, title, icon) {
      const ws = get().ws
      if (!ws) return
      // direct tonen, dan opslaan
      set({ ws: { ...ws, boards: ws.boards.map((b) => (b.slug === slug ? { ...b, title, icon: icon === undefined ? b.icon : icon || undefined } : b)) } })
      const board = get().board
      if (board && get().boardSlug === slug)
        set({ board: { ...board, meta: { ...board.meta, title, icon: icon === undefined ? board.meta.icon : icon || undefined } } })
      try {
        await api.boards.rename(slug, title, icon)
      } catch (e) {
        fail(e)
        await get().refreshWorkspace()
      }
    },

    async duplicateBoard(slug, withCards) {
      try {
        const summary = await api.boards.duplicate(slug, withCards)
        await get().refreshWorkspace()
        set({ view: 'board' })
        await get().selectBoard(summary.slug)
        get().toast(withCards ? `Bord gedupliceerd als "${summary.title}"` : `Leeg bord met dezelfde opzet: "${summary.title}"`)
      } catch (e) {
        fail(e)
      }
    },

    async saveMeta(meta) {
      const board = get().board
      if (!board) return
      set({ board: { ...board, meta } })
      try {
        await api.boards.saveMeta(meta)
        const ws = get().ws
        if (ws)
          set({
            ws: { ...ws, boards: ws.boards.map((b) => (b.slug === meta.slug ? { ...b, title: meta.title, icon: meta.icon } : b)) }
          })
      } catch (e) {
        fail(e)
      }
    },

    async createCard(partial, open = false) {
      const { board, boardSlug } = get()
      if (!board || !boardSlug) return null
      const column = partial.column ?? board.meta.columns[0]?.id
      const inCol = board.cards.filter((c) => c.column === column)
      const order = partial.order ?? (inCol.length ? Math.max(...inCol.map((c) => c.order)) + 1000 : 1000)
      // in actieve sprint aanmaken als daarop gefilterd wordt
      // sprint: undefined expliciet meegegeven = bewust "nog niet ingepland"
      let sprint = partial.sprint
      if (!('sprint' in partial) && board.meta.settings.sprintsEnabled) {
        const sf = get().sprintFilter
        if (sf === 'active') sprint = board.sprints.find((s) => s.status === 'active')?.slug
        else if (sf !== 'all' && sf !== 'backlog') sprint = sf
      }
      // standaard aan jezelf toewijzen (Instellingen → Algemeen)
      const settings = get().ws?.settings
      const assignee =
        partial.assignee !== undefined || !settings?.autoAssignMe || !settings.userName ? partial.assignee : settings.userName
      try {
        const card = await api.cards.create(boardSlug, { ...partial, column, order, sprint, assignee })
        set((s) => ({ board: s.board ? replaceCard(s.board, card) : s.board }))
        pushUndo({ label: 'kaart aanmaken', before: [{ id: card.id, card: null }] })
        if (open) set({ openCardId: card.id })
        return card
      } catch (e) {
        fail(e)
        return null
      }
    },

    async updateCard(card, label = 'wijziging') {
      return get().updateCards([card], label)
    },

    async toggleMyDay(id) {
      const card = get().board?.cards.find((c) => c.id === id)
      if (!card) return
      const today = todayIso()
      const me = get().ws?.settings.userName ?? ''
      if (myPlan(card, me)?.date === today) {
        await get().updateCard(withMyPlan(card, me, null), 'van mijn dag halen')
        get().toast(`☀️ "${card.title}" van Mijn dag gehaald`)
      } else {
        const undoId = await get().updateCard(withMyPlan(card, me, today, Date.now()), 'op mijn dag zetten')
        get().toast(`☀️ "${card.title}" staat op Mijn dag`, undoButton(undoId))
      }
    },

    async updateCards(cards, label = 'wijziging') {
      const { board, boardSlug } = get()
      if (!board || !boardSlug || cards.length === 0) return undefined
      const before = cards.map((c) => ({ id: c.id, card: findCard(board, c.id) ?? null }))
      // kolomgeschiedenis bijhouden
      const stamped = cards.map((c) => {
        const prev = findCard(board, c.id)
        if (prev && prev.column !== c.column) return { ...c, history: [...c.history, { column: c.column, at: nowIso() }] }
        return c
      })
      let next = board
      for (const c of stamped) next = replaceCard(next, c)
      set({ board: next })
      const undoId = pushUndo({ label, before })
      // hoofdtaak naar andere kolom: aanbieden om subtaken mee te nemen
      const movedIds = new Set(stamped.map((c) => c.id))
      for (const c of stamped) {
        const prev = findCard(board, c.id)
        if (!prev || prev.column === c.column || c.archived) continue
        const kids = next.cards.filter((k) => k.parent === c.id && k.column !== c.column && !movedIds.has(k.id))
        if (!kids.length) continue
        const colName = next.meta.columns.find((x) => x.id === c.column)?.name ?? c.column
        const word = kids.length === 1 ? 'subtaak' : 'subtaken'
        get().toast(`"${c.title}" heeft ${kids.length} ${word} in een andere kolom`, {
          label: `Ook naar "${colName}"`,
          run: () => {
            const cur = get().board
            if (!cur) return
            const fresh = cur.cards.filter((k) => kids.some((x) => x.id === k.id))
            void get().updateCards(fresh.map((k) => ({ ...k, column: c.column })), 'subtaken meeverplaatsen')
          }
        })
      }
      try {
        await saveAndApply(boardSlug, stamped)
      } catch (e) {
        fail(e)
        await get().reloadBoard()
      }
      return undoId
    },

    async deleteCard(id) {
      const { board, boardSlug } = get()
      const card = findCard(board, id)
      if (!board || !boardSlug || !card) return
      set({
        board: removeCard(board, id),
        openCardId: get().openCardId === id ? null : get().openCardId,
        selectedCardId: get().selectedCardId === id ? null : get().selectedCardId
      })
      try {
        // een opslag van deze kaart die nog onderweg is, mag hem niet terug in beeld zetten
        markChange(id)
        const deleted = await api.cards.delete(boardSlug, id)
        const undoId = pushUndo({ label: 'kaart verwijderen', before: [{ id, card, deleted }] })
        get().toast(`"${card.title}" verwijderd`, undoButton(undoId))
      } catch (e) {
        fail(e)
      }
    },

    async archiveCard(id) {
      const card = findCard(get().board, id)
      if (!card) return
      const undoId = await get().updateCard({ ...card, archived: true }, 'archiveren')
      set({ openCardId: null })
      get().toast(`"${card.title}" gearchiveerd`, undoButton(undoId))
    },

    async restoreCard(id) {
      const card = findCard(get().board, id)
      if (!card) return
      await get().updateCard({ ...card, archived: undefined }, 'herstellen')
    },

    async duplicateCard(id) {
      const card = findCard(get().board, id)
      if (!card) return
      const { id: _id, file: _f, created: _c, updated: _u, history: _h, attachments: _a, cover: _cv, ...rest } = card
      const copy = await get().createCard({ ...rest, title: `${card.title} (kopie)`, order: card.order + 1, archived: undefined }, false)
      if (copy) set({ openCardId: copy.id })
    },

    async undo(undoId) {
      const { undoStack, boardSlug, board } = get()
      // Ctrl+Z: de laatste stap; de knop in een melding: precies de stap waar die melding over ging
      const idx = undoId === undefined ? undoStack.length - 1 : undoStack.findIndex((e) => e.id === undoId)
      const entry = undoStack[idx]
      if (!entry || !boardSlug || !board) {
        get().toast(undoId === undefined ? 'Niets om ongedaan te maken' : 'Dit kan niet meer ongedaan worden gemaakt')
        return
      }
      // Is dezelfde kaart daarna nog gewijzigd? Dan zou terugdraaien die latere wijziging ook wissen.
      const ids = new Set(entry.before.map((b) => b.id))
      if (undoStack.slice(idx + 1).some((e) => e.before.some((b) => ids.has(b.id)))) {
        const key = get().ws?.settings.shortcuts.undo
        get().toast(
          `"${entry.label}" kan niet meer los ongedaan worden gemaakt: de kaart is daarna nog gewijzigd. ` +
            (key ? `Gebruik ${key} om stap voor stap terug te gaan.` : 'Gebruik "Ongedaan maken" om stap voor stap terug te gaan.')
        )
        return
      }
      set((s) => ({ undoStack: s.undoStack.filter((e) => e.id !== entry.id) }))
      // het scherm bijwerken op de staat van nú (niet die van vóór de wachttijd), alleen op hetzelfde bord
      const apply = (fn: (b: BoardData) => BoardData): void =>
        set((s) => (s.board && s.boardSlug === boardSlug ? { board: fn(s.board) } : {}))
      try {
        const toSave: Card[] = []
        for (const { id, card, deleted } of entry.before) {
          if (card === null) {
            markChange(id)
            apply((b) => removeCard(b, id))
            await api.cards.delete(boardSlug, id)
          } else if (deleted !== undefined) {
            // verwijderde kaart: bestand + bijlagen uit .trash terugzetten
            markChange(id)
            const restored = await api.cards.undelete(boardSlug, card, deleted)
            apply((b) => replaceCard(b, restored))
          } else {
            toSave.push(card)
          }
        }
        if (toSave.length) {
          apply((b) => toSave.reduce(replaceCard, b))
          await saveAndApply(boardSlug, toSave)
        }
        get().toast(`Ongedaan: ${entry.label}`)
      } catch (e) {
        fail(e)
        await get().reloadBoard()
      }
    },

    async saveEvent(ev) {
      const { board, boardSlug } = get()
      if (!board || !boardSlug) return null
      try {
        const saved = await api.events.save(boardSlug, ev)
        set((s) => {
          if (!s.board || s.boardSlug !== boardSlug) return {}
          const events = [...s.board.events.filter((x) => x.id !== saved.id), saved].sort((a, b) =>
            (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))
          )
          return { board: { ...s.board, events } }
        })
        return saved
      } catch (e) {
        fail(e)
        return null
      }
    },

    async deleteEvent(ev) {
      const { board, boardSlug } = get()
      if (!board || !boardSlug) return
      set({ board: { ...board, events: board.events.filter((x) => x.id !== ev.id) } })
      try {
        await api.events.delete(boardSlug, ev)
        get().toast(`"${ev.title}" verwijderd (staat in .trash)`)
      } catch (e) {
        fail(e)
      }
    },

    async saveSprint(sprint) {
      const { board, boardSlug } = get()
      if (!board || !boardSlug) return null
      try {
        const saved = await api.sprints.save(boardSlug, sprint)
        set((s) =>
          s.board
            ? { board: { ...s.board, sprints: [...s.board.sprints.filter((x) => x.slug !== saved.slug), saved] } }
            : {}
        )
        return saved
      } catch (e) {
        fail(e)
        return null
      }
    },

    async deleteSprint(slug) {
      const { board, boardSlug } = get()
      if (!board || !boardSlug) return
      const affected = board.cards.filter((c) => c.sprint === slug).map((c) => ({ ...c, sprint: undefined }))
      await get().updateCards(affected, 'sprint verwijderen')
      await api.sprints.delete(boardSlug, slug)
      set((s) => (s.board ? { board: { ...s.board, sprints: s.board.sprints.filter((x) => x.slug !== slug) } } : {}))
    },


    setView: (view) => {
      // zoektekst hoort bij het soort tab (kaarten / deadlines / personen): bij wisselen leegmaken
      const kind = (v: View): string => (v === 'team' || v === 'deadlines' ? v : 'cards')
      const f = get().filter
      if (f.text && kind(view) !== kind(get().view)) set({ view, filter: { ...f, text: '' } })
      else set({ view })
    },
    setFilter: (filter) => set({ filter }),
    setSprintFilter: (sprintFilter) => set({ sprintFilter }),
    openCard: (openCardId) => set(openCardId ? { openCardId, selectedCardId: openCardId } : { openCardId }),
    selectCard: (selectedCardId) => set({ selectedCardId }),
    openCardMenu: (id, x, y) => set({ cardMenu: { id, x, y }, selectedCardId: id }),
    openFocus: () => set({ focusOpen: true, focusWidget: false, openCardId: null, cardMenu: null, modal: null }),
    closeFocus: () => set({ focusOpen: false }),
    setFocus: (p) => set(p),
    setMyDay: (myDay) => set({ myDay, agenda: false, openCardId: null }),
    setAgenda: (agenda) => set({ agenda, myDay: false, openCardId: null }),
    async reorderBoards(slugs) {
      const ws = get().ws
      if (!ws) return
      const pos = (slug: string): number => slugs.indexOf(slug)
      set({ ws: { ...ws, boards: [...ws.boards].sort((a, b) => pos(a.slug) - pos(b.slug)) } })
      try {
        await api.boards.reorder(slugs)
      } catch (e) {
        fail(e)
        await get().refreshWorkspace()
      }
    },
    openEvent: (openEventId) => (openEventId ? set({ openEventId, view: 'deadlines', myDay: false, agenda: false }) : set({ openEventId })),
    async openItem(item) {
      if (get().ws?.path !== item.wsPath) await get().openWorkspace(item.wsPath)
      if (get().boardSlug !== item.board.slug) await get().selectBoard(item.board.slug)
      set({ myDay: false, agenda: false })
      if (item.kind === 'event') get().openEvent(item.id)
      else {
        if (get().view !== 'board' && get().view !== 'list') set({ view: 'board' })
        set({ openCardId: item.id, selectedCardId: item.id })
      }
    },
    toggleTheme() {
      const ws = get().ws
      if (!ws) return
      const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
      const next = current === 'dark' ? 'light' : 'dark'
      void get().saveSettings({ ...ws.settings, theme: next })
    },
    closeCardMenu: () => set({ cardMenu: null }),
    setHoverFamily: (hoverFamily) => {
      if (get().hoverFamily !== hoverFamily) set({ hoverFamily })
    },

    async autoArchive() {
      const { board, boardSlug } = get()
      if (!board || !boardSlug || autoArchiving) return
      const days = autoArchiveAfter(board.meta.settings)
      const cleanupDays = archiveCleanupAfter(board.meta.settings)
      autoArchiving = true
      try {
        // 1. kaarten die al een tijd in een klaar-kolom staan → archief
        if (days > 0) {
          const doneCols = new Set(board.meta.columns.filter((c) => c.done).map((c) => c.id))
          const cutoff = Date.now() - days * 864e5
          const lastEntered = (c: Card): number => {
            for (let i = c.history.length - 1; i >= 0; i--) if (c.history[i].column === c.column) return Date.parse(c.history[i].at)
            return Date.parse(c.updated)
          }
          const old = board.cards.filter((c) => doneCols.has(c.column) && lastEntered(c) < cutoff)
          if (old.length) {
            const undoId = await get().updateCards(old.map((c) => ({ ...c, archived: true })), 'automatisch archiveren')
            get().toast(`${count(old.length, 'afgeronde kaart', 'afgeronde kaarten')} gearchiveerd (langer dan ${count(days, 'dag', 'dagen')} klaar)`, undoButton(undoId))
          }
        }
        // 2. lang gearchiveerde kaarten → prullenbak (.trash), daar nog 30 dagen terug te halen
        if (cleanupDays > 0) {
          const cur = get().board
          if (!cur || get().boardSlug !== boardSlug) return
          const cutoff = Date.now() - cleanupDays * 864e5
          // `updated` van een gearchiveerde kaart = moment van archiveren (of de laatste wijziging daarna)
          const stale = cur.archived.filter((c) => Date.parse(c.updated) < cutoff)
          if (!stale.length) return
          const gone = new Set<string>()
          for (const c of stale) {
            try {
              await api.cards.delete(boardSlug, c.id)
              gone.add(c.id)
            } catch {
              /* bv. even in gebruik door OneDrive: de volgende keer opnieuw */
            }
          }
          if (!gone.size) return
          set((st) => (st.board && st.boardSlug === boardSlug ? { board: { ...st.board, archived: st.board.archived.filter((c) => !gone.has(c.id)) } } : {}))
          get().toast(`Archief opgeruimd: ${count(gone.size, 'kaart', 'kaarten')} ouder dan ${count(cleanupDays, 'dag', 'dagen')} naar de prullenbak (.trash, nog 30 dagen terug te halen)`)
        }
      } finally {
        autoArchiving = false
      }
    },
    setModal: (modal, tab) => set({ modal, settingsTab: tab ?? get().settingsTab }),

    toast(text, action) {
      const id = ++toastSeq
      set((s) => ({ toasts: [...s.toasts, { id, text, action }] }))
      // lange meldingen blijven langer staan, zodat je ze kunt lezen
      setTimeout(() => get().dismissToast(id), Math.max(action ? 6000 : 3500, text.length * 60))
    },
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
  }
})


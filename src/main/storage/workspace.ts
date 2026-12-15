// Alle bestands-I/O van een werkruimte (map met Markdown-bestanden).
import { promises as fs } from 'fs'
import path from 'path'
import {
  BoardData,
  BoardEvent,
  BoardMeta,
  BoardSummary,
  Card,
  DeletedCard,
  PersonalSettings,
  Sprint,
  WorkspaceInfo,
  WorkspaceSettings,
  defaultWorkspaceSettings
} from '@shared/types'
import { newId, nowIso, plusDays, slugify } from '@shared/util'
import { mergeComments } from '@shared/body'
import {
  WORKSPACE_README,
  newBoardMeta,
  newCard,
  parseBoard,
  parseCard,
  parseEvent,
  parseSprint,
  parseWorkspace,
  pickPersonal,
  serializeBoard,
  serializeCard,
  serializeEvent,
  serializeSprint,
  serializeWorkspace
} from './markdown'

export type WriteListener = (absPath: string) => void

/** Opslag van persoonlijke instellingen per pc (config.json), los van de (gedeelde) werkmap. */
export interface PersonalStore {
  get(root: string): Promise<Partial<PersonalSettings> | undefined>
  set(root: string, values: PersonalSettings): Promise<void>
  /** naam uit je profiel: die geldt in elke organisatie */
  profileName?(): Promise<string | undefined>
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

async function listMd(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    return entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.md')).map((e) => e.name)
  } catch {
    return []
  }
}

/**
 * Eén map- of bestandsnaam binnen de map van de app (bord, kaart-id, sprint): nooit een pad. Zo kan een
 * vreemd id (bv. "../cards" uit een gesynchroniseerd bestand) nooit een andere map laten verwijderen.
 */
export function segment(name: string, what: string): string {
  // ":" alleen op Windows (daar wijst het naar een verborgen stroom in een bestand); op een Mac mag een map zo heten
  const bad = process.platform === 'win32' ? /[\\/:\x00]/ : /[\\/\x00]/
  if (!name || name === '.' || name === '..' || bad.test(name)) throw new Error(`Ongeldige ${what}: "${name}"`)
  return name
}

// Eén ding tegelijk per sleutel (een bestand of een kaart), in de volgorde waarin het binnenkwam.
// Zonder dit kan een oudere opslag die even moest wachten (OneDrive of de virusscanner houdt het bestand
// vast) een nieuwere overschrijven, of lopen archiveren en terugzetten van dezelfde kaart door elkaar.
// Gedeeld door alle WorkspaceStores, ook de losse voor andere organisaties (Mijn dag, Snel vastleggen).
const tails = new Map<string, Promise<unknown>>()

/** Voert `fn` uit zodra alles wat eerder met dezelfde sleutel begon klaar is (gelukt of mislukt). */
export function exclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const run = (tails.get(key) ?? Promise.resolve()).then(fn)
  const tail = run.catch(() => undefined)
  tails.set(key, tail)
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key)
  })
  return run
}

/** Sleutel voor een pad: Windows-paden zijn niet hoofdlettergevoelig. */
const pathKey = (p: string): string => {
  const abs = path.resolve(p)
  return process.platform === 'win32' ? abs.toLowerCase() : abs
}

let tmpSeq = 0

/** Unieke bestandsnaam binnen een map: "foto.png" → "foto (1).png". */
export async function uniqueName(dir: string, name: string): Promise<string> {
  const safe = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'bestand'
  const ext = path.extname(safe)
  const base = safe.slice(0, safe.length - ext.length)
  let candidate = safe
  let i = 1
  while (await exists(path.join(dir, candidate))) candidate = `${base} (${i++})${ext}`
  return candidate
}

export class WorkspaceStore {
  private wsBody = WORKSPACE_README
  /** Wordt aangeroepen als een conflictkopie (twee versies van één kaart) is opgelost. */
  onConflict: (board: string, title: string) => void = () => {}

  constructor(
    public readonly root: string,
    private readonly onWrite: WriteListener = () => {},
    private readonly personal?: PersonalStore
  ) {}

  // ----- paden -----
  boardDir(slug: string): string {
    return path.join(this.root, 'boards', segment(slug, 'bordnaam'))
  }
  private cardsDir(board: string, archived = false): string {
    return path.join(this.boardDir(board), archived ? 'archive' : 'cards')
  }
  attachmentDir(board: string, cardId: string): string {
    return path.join(this.boardDir(board), 'attachments', segment(cardId, 'kaart-id'))
  }
  private sprintsDir(board: string): string {
    return path.join(this.boardDir(board), 'sprints')
  }
  private eventsDir(board: string): string {
    return path.join(this.boardDir(board), 'events')
  }

  async saveEvent(board: string, ev: BoardEvent): Promise<BoardEvent> {
    const e = { ...ev, id: ev.id || newId() }
    if (!e.file) e.file = `${e.id}-${slugify(e.title, 'deadline')}.md`
    await this.writeFile(path.join(this.eventsDir(board), path.basename(e.file)), serializeEvent(e))
    return e
  }

  async deleteEvent(board: string, ev: BoardEvent): Promise<void> {
    await this.moveToTrash(path.join(this.eventsDir(board), path.basename(ev.file)))
  }


  /** Veilig pad binnen de werkruimte (voorkomt ../-trucs). */
  resolveInside(rel: string): string | null {
    const abs = path.resolve(this.root, rel)
    const rootWithSep = path.resolve(this.root) + path.sep
    return abs.startsWith(rootWithSep) ? abs : null
  }

  // ----- schrijven -----
  /** Schrijft via een tijdelijk bestand; schrijfacties naar hetzelfde bestand gaan één voor één, op volgorde. */
  writeFile(abs: string, content: string | Buffer): Promise<void> {
    return exclusive(`file:${pathKey(abs)}`, async () => {
      await fs.mkdir(path.dirname(abs), { recursive: true })
      // eigen naam per keer: twee schrijfacties in dezelfde milliseconde zitten elkaar niet in de weg
      const tmp = `${abs}.${process.pid}.${++tmpSeq}.tmp`
      this.onWrite(abs)
      await fs.writeFile(tmp, content)
      // Windows/OneDrive houdt een bestand soms even vast (EPERM/EBUSY): een paar keer opnieuw proberen
      for (let attempt = 0; ; attempt++) {
        try {
          await fs.rename(tmp, abs)
          break
        } catch (e) {
          const code = (e as NodeJS.ErrnoException).code
          if (attempt < 4 && (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES')) {
            await new Promise((r) => setTimeout(r, 100 * (attempt + 1)))
            continue
          }
          await fs.rm(tmp, { force: true }).catch(() => undefined)
          throw e
        }
      }
      this.onWrite(abs)
    })
  }

  /** Verplaatst naar .trash en geeft het trash-pad (relatief) terug, zodat het hersteld kan worden. */
  private moveToTrash(abs: string): Promise<string | null> {
    return exclusive(`file:${pathKey(abs)}`, async () => {
      if (!(await exists(abs))) return null
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const rel = path.relative(this.root, abs).replace(/[\\/]/g, '__')
      const target = path.join(this.root, '.trash', `${stamp}__${rel}`)
      await fs.mkdir(path.dirname(target), { recursive: true })
      this.onWrite(abs)
      await fs.rename(abs, target)
      return path.relative(this.root, target)
    })
  }

  /**
   * Gooit alles weg wat langer dan `days` dagen in .trash staat, net als de Prullenbak van Windows.
   * De leeftijd komt uit de tijdstempel vooraan de naam (die zet moveToTrash erbij); bestanden zonder
   * zo'n tijdstempel (bv. er zelf in gezet) blijven staan. Geeft het aantal weggegooide items terug.
   */
  async purgeTrash(days = 30, now = Date.now()): Promise<number> {
    const dir = path.join(this.root, '.trash')
    let names: string[]
    try {
      names = await fs.readdir(dir)
    } catch {
      return 0
    }
    let removed = 0
    for (const name of names) {
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z__/.exec(name)
      if (!m) continue
      const at = Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`)
      if (isNaN(at) || now - at < days * 86_400_000) continue
      try {
        await fs.rm(path.join(dir, name), { recursive: true, force: true })
        removed++
      } catch {
        /* bv. even in gebruik door OneDrive: de volgende keer opnieuw */
      }
    }
    return removed
  }

  /** Zet een item uit .trash terug op zijn oorspronkelijke plek. */
  private async restoreFromTrash(trashRel: string, originalAbs: string): Promise<void> {
    const src = this.resolveInside(trashRel)
    if (!src || !src.startsWith(path.join(this.root, '.trash') + path.sep) || !(await exists(src))) return
    let dest = originalAbs
    if (await exists(dest)) {
      // bestaat er alweer iets (bv. nieuwe bijlagen), voeg dan de inhoud samen
      const st = await fs.stat(src)
      if (st.isDirectory()) {
        for (const f of await fs.readdir(src)) {
          const name = await uniqueName(dest, f)
          this.onWrite(path.join(dest, name))
          await fs.rename(path.join(src, f), path.join(dest, name))
        }
        await fs.rm(src, { recursive: true, force: true })
        return
      }
      dest = path.join(path.dirname(dest), await uniqueName(path.dirname(dest), path.basename(dest)))
    }
    await fs.mkdir(path.dirname(dest), { recursive: true })
    this.onWrite(dest)
    await fs.rename(src, dest)
  }

  // ----- werkruimte -----
  /** Map klaarzetten als werkruimte. Geeft `true` als hier nog geen organisatie stond (nieuw aangemaakt). */
  async init(opts: { sample?: boolean } = {}): Promise<boolean> {
    await fs.mkdir(this.root, { recursive: true })
    const wsFile = path.join(this.root, 'workspace.md')
    const isNew = !(await exists(wsFile))
    if (isNew) {
      const { settings } = parseWorkspace('')
      await this.writeFile(wsFile, serializeWorkspace(settings, WORKSPACE_README))
    }
    // voorbeeldbord alleen in een nieuwe organisatie, niet als je zelf alle borden hebt verwijderd
    // (of als OneDrive de map even niet kan lezen)
    // en alleen bij je allereerste organisatie (opts.sample); daarna begin je met een lege organisatie
    if (isNew && opts.sample !== false && (await this.listBoards()).length === 0) await this.createSampleBoard()
    return isNew
  }

  /**
   * Instellingen van deze werkruimte. Bij een gedeelde organisatie komen de persoonlijke instellingen
   * (naam, thema, sneltoetsen, …) van deze pc; anders staat alles gewoon in workspace.md.
   */
  async readSettings(): Promise<WorkspaceSettings> {
    let settings: WorkspaceSettings
    try {
      const parsed = parseWorkspace(await fs.readFile(path.join(this.root, 'workspace.md'), 'utf8'))
      this.wsBody = parsed.body || WORKSPACE_README
      settings = parsed.settings
    } catch {
      settings = parseWorkspace('').settings
    }
    if (settings.shared && this.personal) {
      const mine = (await this.personal.get(this.root)) ?? {}
      const defaults = pickPersonal(defaultWorkspaceSettings())
      settings = {
        ...settings,
        ...defaults,
        ...mine,
        shortcuts: { ...defaults.shortcuts, ...mine.shortcuts }
      }
    }
    // je profielnaam geldt in elke organisatie
    const name = await this.personal?.profileName?.()
    return name ? { ...settings, userName: name } : settings
  }

  async saveSettings(settings: WorkspaceSettings): Promise<void> {
    const file = path.join(this.root, 'workspace.md')
    if (settings.shared && this.personal) {
      const wasShared = await fs.readFile(file, 'utf8').then((t) => parseWorkspace(t).settings.shared, () => false)
      await this.personal.set(this.root, pickPersonal(settings))
      await this.writeFile(file, serializeWorkspace(settings, this.wsBody))
      // net gedeeld: planningen zonder naam (oude notatie) worden van jou, zodat ze niet bij anderen opduiken
      if (!wasShared) await this.claimUnnamedPlans(settings.userName)
    } else {
      await this.writeFile(file, serializeWorkspace(settings, this.wsBody, true))
    }
  }

  /** Zet Mijn dag-planningen zonder naam op naam van `me` (zonder `updated` aan te passen). */
  private async claimUnnamedPlans(me: string): Promise<void> {
    if (!me) return
    for (const b of await this.listBoards()) {
      for (const archived of [false, true]) {
        const dir = this.cardsDir(b.slug, archived)
        for (const f of await listMd(dir)) {
          const abs = path.join(dir, f)
          try {
            const card = parseCard(await fs.readFile(abs, 'utf8'), f)
            const date = card.planned?.['']
            if (date === undefined) continue
            const order = card.planOrder?.['']
            const planned = { ...card.planned }
            const planOrder = { ...card.planOrder }
            delete planned['']
            delete planOrder['']
            if (planned[me] === undefined) {
              planned[me] = date
              if (order !== undefined) planOrder[me] = order
            }
            await this.writeFile(abs, serializeCard({ ...card, planned, planOrder }))
          } catch {
            /* onleesbaar bestand overslaan */
          }
        }
      }
    }
  }

  async info(): Promise<WorkspaceInfo> {
    return {
      path: this.root,
      settings: await this.readSettings(),
      boards: await this.listBoards()
    }
  }

  // ----- borden -----
  async listBoards(): Promise<BoardSummary[]> {
    const dir = path.join(this.root, 'boards')
    let entries: string[] = []
    try {
      entries = (await fs.readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name)
    } catch {
      return []
    }
    const out: BoardSummary[] = []
    for (const slug of entries) {
      const meta = await this.readBoardMeta(slug)
      if (!meta) continue
      out.push({
        slug,
        title: meta.title,
        icon: meta.icon,
        cardCount: (await listMd(this.cardsDir(slug))).length
      })
    }
    // eigen volgorde (gesleept in de zijbalk); borden die er nog niet in staan daarna op naam
    const order = await this.boardOrder()
    const rank = (slug: string): number => {
      const i = order.indexOf(slug)
      return i < 0 ? Number.MAX_SAFE_INTEGER : i
    }
    return out.sort((a, b) => rank(a.slug) - rank(b.slug) || a.title.localeCompare(b.title, 'nl'))
  }

  /** Volgorde van de borden: boards/.order.json, gedeeld met iedereen in de organisatie. */
  private async boardOrder(): Promise<string[]> {
    try {
      const v = JSON.parse(await fs.readFile(path.join(this.root, 'boards', '.order.json'), 'utf8')) as unknown
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }

  async reorderBoards(slugs: string[]): Promise<void> {
    await this.writeFile(path.join(this.root, 'boards', '.order.json'), JSON.stringify(slugs, null, 2) + '\n')
  }

  async readBoardMeta(slug: string): Promise<BoardMeta | null> {
    try {
      const text = await fs.readFile(path.join(this.boardDir(slug), 'board.md'), 'utf8')
      return parseBoard(text, slug)
    } catch {
      return null
    }
  }

  async createBoard(title: string, meta?: BoardMeta): Promise<BoardSummary> {
    let slug = slugify(title, 'bord')
    let i = 2
    while (await exists(this.boardDir(slug))) slug = `${slugify(title, 'bord')}-${i++}`
    const m = meta ? { ...meta, slug } : newBoardMeta(slug, title)
    await this.saveBoardMeta(m)
    await fs.mkdir(this.cardsDir(slug), { recursive: true })
    return { slug, title: m.title, icon: m.icon, cardCount: 0 }
  }

  async saveBoardMeta(meta: BoardMeta): Promise<void> {
    await this.writeFile(path.join(this.boardDir(meta.slug), 'board.md'), serializeBoard(meta))
  }

  /** Kopie van een bord; zonder kaarten = alleen kolommen, labels en instellingen. */
  async duplicateBoard(slug: string, withCards: boolean): Promise<BoardSummary> {
    const meta = await this.readBoardMeta(slug)
    if (!meta) throw new Error(`Bord "${slug}" niet gevonden`)
    const title = `${meta.title} (kopie)`
    const summary = await this.createBoard(title, { ...meta, title, created: nowIso() })
    if (withCards) {
      for (const sub of ['cards', 'attachments', 'sprints', 'archive', 'events']) {
        const src = path.join(this.boardDir(slug), sub)
        if (!(await exists(src))) continue
        const dest = path.join(this.boardDir(summary.slug), sub)
        this.onWrite(dest)
        await fs.cp(src, dest, { recursive: true })
      }
      summary.cardCount = (await listMd(this.cardsDir(summary.slug))).length
    }
    return summary
  }

  async renameBoard(slug: string, title: string, icon?: string): Promise<void> {
    const meta = await this.readBoardMeta(slug)
    if (!meta) throw new Error(`Bord "${slug}" niet gevonden`)
    await this.saveBoardMeta({ ...meta, title, icon: icon === undefined ? meta.icon : icon || undefined })
  }

  async deleteBoard(slug: string): Promise<void> {
    await this.moveToTrash(this.boardDir(slug))
  }

  async loadBoard(slug: string): Promise<BoardData> {
    const meta = await this.readBoardMeta(slug)
    if (!meta) throw new Error(`Bord "${slug}" niet gevonden`)
    let cards = await this.readCards(slug, false)
    let archived = await this.readCards(slug, true)
    // staat een kaart (even) in cards/ én in archive/, bv. tijdens het synchroniseren: alleen de nieuwste tonen
    const activeById = new Map(cards.map((c) => [c.id, c]))
    const archivedById = new Map(archived.map((c) => [c.id, c]))
    cards = cards.filter((c) => {
      const a = archivedById.get(c.id)
      return !a || a.updated <= c.updated
    })
    archived = archived.filter((a) => {
      const c = activeById.get(a.id)
      return !c || a.updated > c.updated
    })
    // kaarten in onbekende kolom → eerste kolom
    const colIds = new Set(meta.columns.map((c) => c.id))
    for (const c of [...cards, ...archived]) if (!colIds.has(c.column) && meta.columns[0]) c.column = meta.columns[0].id
    const sprints: Sprint[] = []
    for (const f of await listMd(this.sprintsDir(slug))) {
      try {
        const text = await fs.readFile(path.join(this.sprintsDir(slug), f), 'utf8')
        sprints.push(parseSprint(text, f.replace(/\.md$/i, '')))
      } catch {
        /* onleesbaar bestand overslaan */
      }
    }
    sprints.sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999') || a.name.localeCompare(b.name))
    const events: BoardEvent[] = []
    for (const f of await listMd(this.eventsDir(slug))) {
      try {
        events.push(parseEvent(await fs.readFile(path.join(this.eventsDir(slug), f), 'utf8'), f))
      } catch {
        /* onleesbaar bestand overslaan */
      }
    }
    events.sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
    return { meta, cards, archived, sprints, events }
  }

  private async readCards(board: string, archived: boolean): Promise<Card[]> {
    const dir = this.cardsDir(board, archived)
    const byId = new Map<string, Card[]>()
    for (const f of await listMd(dir)) {
      try {
        const text = await fs.readFile(path.join(dir, f), 'utf8')
        const card = parseCard(text, f)
        card.archived = archived ? true : undefined
        byId.set(card.id, [...(byId.get(card.id) ?? []), card])
      } catch {
        /* onleesbaar bestand overslaan */
      }
    }
    const out: Card[] = []
    for (const group of byId.values()) out.push(group.length === 1 ? group[0] : await this.resolveConflict(board, dir, group))
    return out.sort((a, b) => a.order - b.order)
  }

  /**
   * Conflictkopie van OneDrive/Google Drive/Dropbox (twee bestanden met hetzelfde id, bv. "abc-taak-LAPTOP.md"):
   * de nieuwste versie blijft, de andere gaat naar .trash (herstelbaar). Opmerkingen uit de andere versie worden
   * overgenomen, zodat die nooit verdwijnen. De winnaar krijgt de oorspronkelijke (kortste) bestandsnaam terug.
   * De app laat een melding zien, zodat je weet dat je even moet kijken.
   */
  private async resolveConflict(board: string, dir: string, group: Card[]): Promise<Card> {
    const sorted = [...group].sort((a, b) => b.updated.localeCompare(a.updated) || a.file.length - b.file.length)
    let winner = sorted[0]
    const losers = sorted.slice(1)
    const merged = mergeComments(winner.body, losers.map((l) => l.body))
    if (merged !== winner.body) {
      winner = { ...winner, body: merged }
      try {
        await this.writeFile(path.join(dir, winner.file), serializeCard(winner))
      } catch {
        /* lukt het nu niet, dan de volgende keer */
      }
    }
    for (const l of losers) {
      try {
        await this.moveToTrash(path.join(dir, l.file))
      } catch {
        /* bv. al door een andere pc opgeruimd */
      }
    }
    this.onConflict(board, winner.title)
    const original = group.map((c) => c.file).sort((a, b) => a.length - b.length)[0]
    if (original !== winner.file) {
      try {
        const from = path.join(dir, winner.file)
        const to = path.join(dir, original)
        if (!(await exists(to))) {
          this.onWrite(from)
          this.onWrite(to)
          await fs.rename(from, to)
          return { ...winner, file: original }
        }
      } catch {
        /* laten staan onder de huidige naam */
      }
    }
    return winner
  }

  // ----- kaarten -----
  async createCard(board: string, partial: Partial<Card>): Promise<Card> {
    const meta = await this.readBoardMeta(board)
    const column = partial.column ?? meta?.columns[0]?.id ?? 'todo'
    const card = newCard({ ...partial, column, id: newId(), file: '' })
    return this.saveCard(board, card)
  }

  /**
   * Alles wat één kaart verandert (opslaan, archiveren, verwijderen, terugzetten) gaat één voor één, in de
   * volgorde waarin het binnenkwam. De plek in de rij wordt meteen bij de aanroep vastgelegd.
   */
  private cardLock<T>(board: string, id: string, fn: () => Promise<T>): Promise<T> {
    return exclusive(`card:${pathKey(this.boardDir(board))}|${id}`, fn)
  }

  async saveCard(board: string, card: Card): Promise<Card> {
    segment(card.id, 'kaart-id')
    return this.cardLock(board, card.id, () => this.writeCard(board, card))
  }

  private async writeCard(board: string, card: Card): Promise<Card> {
    const c: Card = { ...card, updated: nowIso() }
    // alleen een bestandsnaam, nooit een pad naar een andere map
    c.file = path.basename(c.file || '')
    if (!c.file || c.file === '.' || c.file === '..') c.file = `${c.id}-${slugify(c.title, 'kaart')}.md`
    const target = path.join(this.cardsDir(board, !!c.archived), c.file)
    const other = path.join(this.cardsDir(board, !c.archived), c.file)
    await this.writeFile(target, serializeCard(c))
    await exclusive(`file:${pathKey(other)}`, async () => {
      if (await exists(other)) {
        this.onWrite(other)
        await fs.unlink(other).catch(() => undefined)
      }
    })
    return c
  }

  /** Alle kaarten meteen in de rij zetten (niet pas na de vorige), zodat de volgorde van aanroepen blijft gelden. */
  saveCards(board: string, cards: Card[]): Promise<Card[]> {
    return Promise.all(cards.map((c) => this.saveCard(board, c)))
  }

  async findCard(board: string, id: string): Promise<{ card: Card; abs: string } | null> {
    for (const archived of [false, true]) {
      const dir = this.cardsDir(board, archived)
      const files = await listMd(dir)
      const quick = files.filter((f) => f === `${id}.md` || f.startsWith(`${id}-`))
      for (const f of [...quick, ...files.filter((f) => !quick.includes(f))]) {
        const abs = path.join(dir, f)
        const card = parseCard(await fs.readFile(abs, 'utf8'), f)
        if (card.id === id) {
          card.archived = archived ? true : undefined
          return { card, abs }
        }
      }
    }
    return null
  }

  async deleteCard(board: string, id: string): Promise<DeletedCard | null> {
    // eerst controleren, zodat er bij een ongeldig id helemaal niets verplaatst wordt
    const attachments = this.attachmentDir(board, id)
    return this.cardLock(board, id, async () => {
      const found = await this.findCard(board, id)
      if (!found) return null
      const cardTrash = await this.moveToTrash(found.abs)
      const attachmentsTrash = await this.moveToTrash(attachments)
      return { cardTrash, attachmentsTrash }
    })
  }

  /** Maakt verwijderen ongedaan: kaartbestand én bijlagen komen terug. */
  async undeleteCard(board: string, card: Card, token: DeletedCard | null): Promise<Card> {
    const attachments = this.attachmentDir(board, card.id)
    return this.cardLock(board, card.id, async () => {
      if (token?.attachmentsTrash) await this.restoreFromTrash(token.attachmentsTrash, attachments)
      if (token?.cardTrash) await this.restoreFromTrash(token.cardTrash, this.cardPath(board, card))
      // schrijf de bekende staat terug (zekerheid als het trash-bestand ontbrak)
      return this.writeCard(board, card)
    })
  }

  async setArchived(board: string, id: string, archived: boolean): Promise<Card> {
    segment(id, 'kaart-id')
    return this.cardLock(board, id, async () => {
      const found = await this.findCard(board, id)
      if (!found) throw new Error('Kaart niet gevonden')
      return this.writeCard(board, { ...found.card, archived: archived ? true : undefined })
    })
  }

  cardPath(board: string, card: Card): string {
    return path.join(this.cardsDir(board, !!card.archived), path.basename(card.file))
  }

  // ----- bijlagen -----
  async addAttachments(board: string, cardId: string, files: string[]): Promise<string[]> {
    const dir = this.attachmentDir(board, cardId)
    await fs.mkdir(dir, { recursive: true })
    const names: string[] = []
    for (const src of files) {
      const stat = await fs.stat(src)
      if (!stat.isFile()) continue
      const name = await uniqueName(dir, path.basename(src))
      const dest = path.join(dir, name)
      this.onWrite(dest)
      await fs.copyFile(src, dest)
      names.push(name)
    }
    return names
  }

  async addAttachmentData(board: string, cardId: string, name: string, data: Uint8Array): Promise<string> {
    const dir = this.attachmentDir(board, cardId)
    await fs.mkdir(dir, { recursive: true })
    const unique = await uniqueName(dir, name)
    await this.writeFile(path.join(dir, unique), Buffer.from(data))
    return unique
  }

  attachmentPath(board: string, cardId: string, name: string): string {
    const p = path.join(this.attachmentDir(board, cardId), path.basename(name))
    return p
  }

  async removeAttachment(board: string, cardId: string, name: string): Promise<void> {
    await this.moveToTrash(this.attachmentPath(board, cardId, name))
  }

  // ----- sprints -----
  async saveSprint(board: string, sprint: Sprint): Promise<Sprint> {
    const s = { ...sprint }
    if (!s.slug) {
      let slug = slugify(s.name, 'sprint')
      let i = 2
      while (await exists(path.join(this.sprintsDir(board), `${slug}.md`))) slug = `${slugify(s.name, 'sprint')}-${i++}`
      s.slug = slug
    }
    await this.writeFile(path.join(this.sprintsDir(board), `${segment(s.slug, 'sprintnaam')}.md`), serializeSprint(s))
    return s
  }

  async deleteSprint(board: string, slug: string): Promise<void> {
    await this.moveToTrash(path.join(this.sprintsDir(board), `${segment(slug, 'sprintnaam')}.md`))
  }


  // ----- voorbeeldbord -----
  private async createSampleBoard(): Promise<void> {
    const { slug } = await this.createBoard('Mijn eerste bord')
    const samples: Partial<Card>[] = [
      {
        title: 'Welkom bij Kanban MD 👋',
        column: 'todo',
        labels: ['docs'],
        body:
          'Elke kaart is een **Markdown-bestand** in `boards/mijn-eerste-bord/cards/`.\n\n' +
          '- [x] App geopend\n- [ ] Een kaart naar een andere kolom slepen\n- [ ] Een bestand op deze kaart slepen\n- [ ] Instellingen bekijken (Ctrl+,)\n- [ ] Ctrl+K proberen: zoek naar een kaart of opdracht\n'
      },
      {
        title: 'Labels, prioriteit en deadline',
        column: 'todo',
        labels: ['feature'],
        priority: 'high',
        due: plusDays(3),
        body: 'Open een kaart om labels, prioriteit, deadline en bijlagen in te stellen.\n\nLinks naar andere kaarten: [[Welkom bij Kanban MD 👋]]\n'
      },
      {
        title: 'Bewerk me ook buiten de app',
        column: 'doing',
        labels: ['verbetering'],
        body: 'Open dit bestand in je favoriete editor; het bord werkt **live** bij.\n'
      },
      { title: 'Werkmap gekozen', column: 'done', body: '' }
    ]
    let order = 1000
    for (const s of samples) {
      await this.createCard(slug, { ...s, order })
      order += 1000
    }
  }
}

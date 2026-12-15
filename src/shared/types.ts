// Gedeelde types tussen main-proces en renderer.

export interface Column {
  id: string
  name: string
  color?: string
  collapsed?: boolean
  /** kaarten in deze kolom gelden als "af" (voor sprints/statistieken) */
  done?: boolean
}

export interface Label {
  id: string
  name: string
  color: string
}

export type Priority = 'low' | 'medium' | 'high' | 'urgent'
export const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'urgent']

export interface CardDisplay {
  labels: boolean
  priority: boolean
  due: boolean
  assignee: boolean
  checklist: boolean
  attachments: boolean
  comments: boolean
  cover: boolean
  description: boolean
  subtasks: boolean
}

export type SwimlaneMode = 'none' | 'assignee' | 'priority' | 'label'

export interface CardFilter {
  text?: string
  labels?: string[]
  priorities?: Priority[]
  assignees?: string[]
  due?: 'any' | 'overdue' | 'week' | 'none'
}

export interface BoardSettings {
  sprintsEnabled: boolean
  background?: string
  backgroundImage?: string
  swimlanes: SwimlaneMode
  cardDisplay: CardDisplay
  /** kaarten in een "klaar"-kolom automatisch archiveren na zoveel dagen (leeg = standaard 7, 0 = uit) */
  autoArchiveDays?: number
  /** gearchiveerde kaarten na zoveel dagen naar de prullenbak (leeg = standaard 365, 0 = nooit) */
  archiveCleanupDays?: number
}

/** Contactgegevens van een persoon */
export interface Contact {
  name: string
  role?: string
  email?: string
  phone?: string
  notes?: string
}

/** Teamlid van een bord (opgeslagen onder `team:` in board.md); kaarten kun je aan teamleden toewijzen */
export interface TeamMember extends Contact {
  color?: string
  /**
   * Profielfoto: pad binnen de werkruimte (bv. `photos/joris-1a2b3c4d.jpg`); bij je eigen profiel binnen de app-map van
   * deze pc. Bij opslaan van je profiel mag het ook een nieuwe foto zijn als `data:image/jpeg;base64,…`.
   */
  photo?: string
}

export interface BoardMeta {
  slug: string
  title: string
  icon?: string
  columns: Column[]
  labels: Label[]
  team: TeamMember[]
  /** andere contacten (begeleider, opdrachtgever, …): niet toewijsbaar */
  contacts: Contact[]
  settings: BoardSettings
  notes: string
  created?: string
  /** onbekende frontmatter-velden blijven behouden */
  extra: Record<string, unknown>
}

export interface ColumnVisit {
  column: string
  at: string
}

export interface Card {
  id: string
  /** bestandsnaam binnen cards/ of archive/ */
  file: string
  title: string
  column: string
  order: number
  labels: string[]
  priority?: Priority
  due?: string
  assignee?: string
  cover?: string
  sprint?: string
  parent?: string
  /** per persoon (naam → YYYY-MM-DD) ingepland op "Mijn dag"; de sleutel '' = zonder naam (oude notatie) */
  planned?: Record<string, string>
  /** per persoon de volgorde binnen de dagplanning */
  planOrder?: Record<string, number>
  attachments: string[]
  history: ColumnVisit[]
  created: string
  updated: string
  archived?: boolean
  body: string
  extra: Record<string, unknown>
}

export type SprintStatus = 'planned' | 'active' | 'completed'

export interface Sprint {
  slug: string
  name: string
  start?: string
  end?: string
  goal?: string
  status: SprintStatus
  completedAt?: string
  body: string
  extra: Record<string, unknown>
}

export interface WorkspaceSettings {
  theme: string // 'light' | 'dark' | 'system'
  accent: string
  fontSize: number
  userName: string
  /** nieuwe kaarten automatisch aan userName toewijzen */
  autoAssignMe: boolean
  shortcuts: Record<string, string>
  language: 'nl'
  /** naam/kleur/icoon van deze werkruimte, bv. "TU/e" of "Persoonlijk" */
  orgName: string
  orgColor: string
  orgIcon: string
  /** geluid + melding aan het eind van een focusronde of pauze */
  pomodoroSound: boolean
  /** deze organisatie wordt met anderen gedeeld (via een gedeelde cloudmap) */
  shared: boolean
}

/**
 * Persoonlijke instellingen: per pc bewaard (config.json), niet in de werkmap.
 * Zo heeft iedereen in een gedeelde map een eigen naam, thema en sneltoetsen.
 */
export const PERSONAL_SETTING_KEYS = ['userName', 'autoAssignMe', 'theme', 'accent', 'fontSize', 'shortcuts', 'pomodoroSound'] as const
export type PersonalSettings = Pick<WorkspaceSettings, (typeof PERSONAL_SETTING_KEYS)[number]>

export interface WorkspaceRef {
  path: string
  name: string
  color: string
  icon: string
  shared?: boolean
}

export interface OrgLook {
  orgName: string
  orgColor: string
  orgIcon: string
}

/** Controle bij een gedeelde organisatie: staat de map in een cloudmap en overlapt hij met andere organisaties? */
export interface ShareCheck {
  /** 'OneDrive' | 'Google Drive' | 'Dropbox', of null als de map daar niet in lijkt te staan */
  cloud: string | null
  /** andere organisaties van jou die binnen deze map staan (worden dus mee gedeeld) */
  inside: { name: string; path: string }[]
  /** organisaties waar deze map zelf binnen staat */
  around: { name: string; path: string }[]
}

/** Machine-instellingen (niet in de werkmap, want ze gelden voor deze pc) */
export interface AppPrefs {
  /** Electron-accelerator, bv. "Ctrl+Alt+K"; leeg = uit */
  captureHotkey: string
  /** sluiten = naar systeemvak (app blijft draaien voor de sneltoets) */
  closeToTray: boolean
  openAtLogin: boolean
}

export interface CaptureBoard {
  slug: string
  title: string
  icon?: string
  columns: { id: string; name: string; color?: string }[]
  team: string[]
}

export interface CaptureContext {
  workspaces: WorkspaceRef[]
  current: string | null
  lastWorkspace?: string
  lastBoard?: string
  theme: 'light' | 'dark'
  accent: string
}

export interface MyDayItem {
  key: string
  wsPath: string
  org: { name: string; color: string; icon: string; shared?: boolean }
  board: { slug: string; title: string; icon?: string }
  kind: 'card' | 'event'
  id: string
  title: string
  date?: string
  endDate?: string
  time?: string
  priority?: Priority
  column?: { id: string; name: string; color?: string; first: boolean }
  assignee?: string
  mine: boolean
  checklist?: { done: number; total: number }
  /** ingepland op Mijn dag (datum) en volgorde */
  planned?: string
  planOrder?: number
  /** kaart staat in een klaar-kolom */
  done?: boolean
  eventKind?: EventKind
  people?: string[]
  /** eigen kleur van een afspraak */
  color?: string
}

export interface MyDayResult {
  items: MyDayItem[]
  names: Record<string, string>
}

/** Agenda: alle deadlines en afspraken van al je borden, en welke borden er zijn. */
export interface AgendaBoard {
  key: string
  wsPath: string
  org: { name: string; color: string; icon: string; shared?: boolean }
  slug: string
  title: string
  icon?: string
  /** aantal open kaarten met een deadline */
  cardDeadlines: number
}
export interface AgendaResult {
  items: MyDayItem[]
  boards: AgendaBoard[]
}

export interface DeletedCard {
  cardTrash: string | null
  attachmentsTrash: string | null
}

export interface BoardSummary {
  slug: string
  title: string
  icon?: string
  cardCount: number
}

export interface WorkspaceInfo {
  path: string
  settings: WorkspaceSettings
  boards: BoardSummary[]
  /** Alleen direct na openen: in deze map stond nog geen organisatie, hij is nu aangemaakt. */
  created?: boolean
  /** Alleen direct na kiezen: zoveel organisaties uit de gekozen map zijn aan je lijst toegevoegd. */
  added?: number
}

export type EventKind = 'deadline' | 'event' | 'meeting'

/** Belangrijke deadline/event op bordniveau, opgeslagen als events/<id>-<titel>.md */
export interface BoardEvent {
  id: string
  file: string
  title: string
  /** YYYY-MM-DD */
  date: string
  /** HH:MM (optioneel) */
  time?: string
  /** einddatum voor meerdaagse events */
  endDate?: string
  kind: EventKind
  color?: string
  done?: boolean
  /** gekoppelde personen (namen van teamleden of contacten) */
  people: string[]
  location?: string
  body: string
  extra: Record<string, unknown>
}

export interface BoardData {
  meta: BoardMeta
  cards: Card[]
  archived: Card[]
  sprints: Sprint[]
  events: BoardEvent[]
}

export interface ChangeEvent {
  /** conflict = een kaart is tegelijk op twee pc's aangepast (alleen een melding, het bord herlaadt al) */
  kind: 'board' | 'workspace' | 'conflict'
  board?: string
  /** titel van de kaart bij een conflict */
  title?: string
}

export const DEFAULT_SHORTCUTS: Record<string, string> = {
  palette: 'Ctrl+K',
  newCard: 'N',
  search: '/',
  undo: 'Ctrl+Z',
  viewBoard: '1',
  viewList: '2',
  viewCalendar: '3',
  viewBacklog: '4',
  viewDeadlines: '5',
  viewTeam: '6',
  settings: 'Ctrl+,',
  openCard: 'Enter',
  moveLeft: 'Shift+ArrowLeft',
  moveRight: 'Shift+ArrowRight',
  moveUp: 'Shift+ArrowUp',
  moveDown: 'Shift+ArrowDown',
  archiveCard: 'E',
  deleteCard: 'Delete',
  switchOrg: 'Ctrl+O',
  focus: 'F',
  toggleTheme: 'Ctrl+Shift+L',
  myDay: 'M'
}

export const SHORTCUT_LABELS: Record<string, string> = {
  palette: 'Opdrachten openen (zoeken naar alles)',
  newCard: 'Nieuwe kaart (eerste kolom)',
  search: 'Zoeken',
  undo: 'Ongedaan maken',
  viewBoard: 'Bordweergave',
  viewList: 'Lijstweergave',
  viewCalendar: 'Kalenderweergave',
  viewBacklog: 'Sprints',
  viewDeadlines: 'Deadlines',
  viewTeam: 'Team',
  settings: 'Instellingen',
  openCard: 'Geselecteerde kaart openen',
  moveLeft: 'Kaart naar vorige kolom',
  moveRight: 'Kaart naar volgende kolom',
  moveUp: 'Kaart omhoog',
  moveDown: 'Kaart omlaag',
  archiveCard: 'Geselecteerde kaart archiveren',
  deleteCard: 'Geselecteerde kaart verwijderen',
  switchOrg: 'Andere organisatie kiezen',
  focus: 'Focusmodus (geen afleiding)',
  toggleTheme: 'Licht/donker wisselen',
  myDay: 'Mijn dag'
}

export function defaultWorkspaceSettings(): WorkspaceSettings {
  return {
    theme: 'system',
    accent: '#5b6cff',
    fontSize: 14,
    userName: '',
    autoAssignMe: true,
    shortcuts: { ...DEFAULT_SHORTCUTS },
    language: 'nl',
    orgName: '',
    orgColor: '#5b6cff',
    orgIcon: '',
    pomodoroSound: true,
    shared: false
  }
}

export function defaultCardDisplay(): CardDisplay {
  return {
    labels: true,
    priority: true,
    due: true,
    assignee: true,
    checklist: true,
    attachments: true,
    comments: true,
    cover: true,
    description: false,
    subtasks: true
  }
}

export const DEFAULT_AUTO_ARCHIVE_DAYS = 7
export const DEFAULT_ARCHIVE_CLEANUP_DAYS = 365

/** Na hoeveel dagen in een klaar-kolom een kaart naar het archief gaat; 0 = nooit. */
export function autoArchiveAfter(s: BoardSettings): number {
  return s.autoArchiveDays === undefined ? DEFAULT_AUTO_ARCHIVE_DAYS : Math.max(0, s.autoArchiveDays)
}

/** Na hoeveel dagen in het archief een kaart naar de prullenbak gaat; 0 = nooit. */
export function archiveCleanupAfter(s: BoardSettings): number {
  return s.archiveCleanupDays === undefined ? DEFAULT_ARCHIVE_CLEANUP_DAYS : Math.max(0, s.archiveCleanupDays)
}

export function defaultBoardSettings(): BoardSettings {
  return {
    sprintsEnabled: false,
    swimlanes: 'none',
    cardDisplay: defaultCardDisplay()
  }
}

export interface Api {
  workspace: {
    current(): Promise<WorkspaceInfo | null>
    pick(): Promise<WorkspaceInfo | null>
    open(path: string): Promise<WorkspaceInfo>
    close(): Promise<void>
    recent(): Promise<WorkspaceRef[]>
    forget(path: string): Promise<void>
    /** volgorde van je organisaties (gesleept op het startscherm) */
    reorder(paths: string[]): Promise<void>
    /** Naam, kleur en icoon van een (niet per se geopende) organisatie aanpassen. */
    updateOrg(path: string, look: OrgLook): Promise<void>
    /** Map van een organisatie naar de Prullenbak van Windows (alleen als er niets anders in staat). */
    trash(path: string): Promise<{ ok: boolean; error?: string }>
    saveSettings(settings: WorkspaceSettings): Promise<void>
    reveal(): Promise<void>
    shareCheck(): Promise<ShareCheck>
  }
  boards: {
    create(title: string): Promise<BoardSummary>
    load(slug: string): Promise<BoardData>
    saveMeta(meta: BoardMeta): Promise<void>
    delete(slug: string): Promise<void>
    duplicate(slug: string, withCards: boolean): Promise<BoardSummary>
    rename(slug: string, title: string, icon?: string): Promise<void>
    /** volgorde van de borden (gesleept in de zijbalk) */
    reorder(slugs: string[]): Promise<void>
    reveal(slug: string): Promise<void>
    exportMarkdown(slug: string): Promise<string | null>
  }
  cards: {
    create(board: string, card: Partial<Card>): Promise<Card>
    saveMany(board: string, cards: Card[]): Promise<Card[]>
    delete(board: string, id: string): Promise<DeletedCard | null>
    undelete(board: string, card: Card, token: DeletedCard | null): Promise<Card>
  }
  attachments: {
    add(board: string, cardId: string, paths: string[]): Promise<string[]>
    addData(board: string, cardId: string, name: string, data: ArrayBuffer): Promise<string>
    open(board: string, cardId: string, name: string): Promise<void>
    reveal(board: string, cardId: string, name: string): Promise<void>
    remove(board: string, cardId: string, name: string): Promise<void>
    url(board: string, cardId: string, name: string): string
    pathForFile(file: File): string
  }
  events: {
    save(board: string, event: BoardEvent): Promise<BoardEvent>
    delete(board: string, ev: BoardEvent): Promise<void>
  }
  sprints: {
    save(board: string, sprint: Sprint): Promise<Sprint>
    delete(board: string, slug: string): Promise<void>
  }
  shell: {
    openExternal(url: string): Promise<void>
    /** file:///-link: opent een document op deze pc, of toont het bestand in de verkenner */
    openFile(url: string): Promise<void>
  }
  /** jouw profiel: één keer per pc, geldt voor alle organisaties (je staat ermee in elk team) */
  profile: {
    get(): Promise<TeamMember | null>
    save(p: TeamMember): Promise<void>
  }
  app: {
    getPrefs(): Promise<AppPrefs>
    setPrefs(p: AppPrefs): Promise<{ ok: boolean; error?: string }>
    /** vensterstand voor de focusmodus */
    focusWindow(mode: 'normal' | 'full'): Promise<void>
    /** titelbalk van het venster licht/donker laten meekleuren */
    theme(theme: string): Promise<void>
    /** versienummer van de app, bv. 0.1.0 */
    version(): Promise<string>
    /** nieuwere versie op GitHub? null = niet (of geen internet) */
    checkUpdate(): Promise<{ version: string; url: string } | null>
  }
  /** klein zwevend focus-widget (eigen venster); de timer loopt in het hoofdvenster */
  focus: {
    /** widget openen of sluiten (vanuit het hoofdvenster) */
    widget(open: boolean): Promise<void>
    /** hoofdvenster → widget: stand van de timer */
    publish(state: FocusWidgetState): Promise<void>
    /** widget: laatst bekende stand opvragen */
    state(): Promise<FocusWidgetState | null>
    /** widget → hoofdvenster: knop ingedrukt */
    action(a: FocusAction): Promise<void>
    onState(cb: (s: FocusWidgetState) => void): () => void
    onAction(cb: (a: FocusAction) => void): () => void
    onWidgetClosed(cb: () => void): () => void
  }
  capture: {
    context(): Promise<CaptureContext>
    boards(wsPath: string): Promise<{ boards: CaptureBoard[]; userName: string; autoAssignMe: boolean }>
    create(wsPath: string, board: string, card: Partial<Card>): Promise<Card>
    close(): Promise<void>
    onOpen(cb: () => void): () => void
  }
  myday: {
    collect(includeUnassigned: boolean): Promise<MyDayResult>
    complete(wsPath: string, board: string, id: string): Promise<void>
    reopen(wsPath: string, board: string, id: string): Promise<void>
    /** inplannen (datum) of van de planning halen (null) */
    plan(wsPath: string, board: string, id: string, date: string | null, order?: number): Promise<void>
    reorder(items: { wsPath: string; board: string; id: string; order: number }[]): Promise<void>
  }
  agenda: {
    collect(): Promise<AgendaResult>
  }
  calendar: {
    openIcs(fileName: string, content: string): Promise<void>
  }
  onChange(cb: (e: ChangeEvent) => void): () => void
}

/** Stand van de focus-timer voor het zwevende widget. */
export interface FocusWidgetState {
  session: { start: number; minutes: number; pausedAt?: number; pausedMs: number } | null
  brk: { until: number; minutes: number; long: boolean } | null
  /** gekozen duur voor de volgende ronde (0 = timer zonder eindtijd) */
  minutes: number
  theme: 'light' | 'dark'
  accent: string
}
export type FocusAction = 'start' | 'pause' | 'resume' | 'stop' | 'skipBreak' | 'expand'

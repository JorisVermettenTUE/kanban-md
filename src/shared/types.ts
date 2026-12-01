// Gedeelde types tussen main-proces en renderer.

export type FieldType = 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'url'

export interface FieldDef {
  id: string
  name: string
  type: FieldType
  options?: string[]
  showOnCard?: boolean
}

export interface Column {
  id: string
  name: string
  color?: string
  wipLimit?: number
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
  points: boolean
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

export interface SavedFilter {
  name: string
  filter: CardFilter
}

export interface BoardSettings {
  sprintsEnabled: boolean
  storyPoints: boolean
  background?: string
  backgroundImage?: string
  swimlanes: SwimlaneMode
  cardDisplay: CardDisplay
  savedFilters: SavedFilter[]
  /** kaarten in een "klaar"-kolom automatisch archiveren na zoveel dagen (0/leeg = uit) */
  autoArchiveDays?: number
}

/** Teamlid van een bord (opgeslagen onder `team:` in board.md) */
export interface TeamMember {
  name: string
  role?: string
  color?: string
  email?: string
  /** max. aantal kaarten tegelijk open (persoonlijke WIP-limiet) */
  wipLimit?: number
  /** capaciteit in story points per sprint */
  capacity?: number
}

export interface BoardMeta {
  slug: string
  title: string
  icon?: string
  columns: Column[]
  labels: Label[]
  fields: FieldDef[]
  team: TeamMember[]
  settings: BoardSettings
  notes: string
  created?: string
  /** onbekende frontmatter-velden blijven behouden */
  extra: Record<string, unknown>
}

export interface TimeEntry {
  start: string
  end: string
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
  points?: number
  parent?: string
  fields: Record<string, unknown>
  attachments: string[]
  timeLog: TimeEntry[]
  timerStart?: string
  /** 'pomodoro' als de lopende timer een pomodoro is */
  timerMode?: 'pomodoro'
  /** aantal afgeronde pomodoro's */
  pomodoros?: number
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

export interface Template {
  slug: string
  name: string
  labels: string[]
  priority?: Priority
  body: string
}

export interface CustomTheme {
  name: string
  base: 'light' | 'dark'
  vars: Record<string, string>
}

export interface WorkspaceSettings {
  theme: string // 'light' | 'dark' | 'system' | naam van custom thema
  accent: string
  fontSize: number
  compact: boolean
  userName: string
  /** nieuwe kaarten automatisch aan userName toewijzen */
  autoAssignMe: boolean
  shortcuts: Record<string, string>
  customThemes: CustomTheme[]
  customCss: string
  gitAutoCommit: boolean
  language: 'nl'
  /** naam/kleur/icoon van deze werkruimte, bv. "TU/e" of "Persoonlijk" */
  orgName: string
  orgColor: string
  orgIcon: string
  pomodoroWork: number
  pomodoroBreak: number
  pomodoroLongBreak: number
  pomodoroSound: boolean
}

export interface WorkspaceRef {
  path: string
  name: string
  color: string
  icon: string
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
  org: { name: string; color: string; icon: string }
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
  eventKind?: EventKind
  timerRunning?: boolean
}

export interface MyDayResult {
  items: MyDayItem[]
  names: Record<string, string>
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
  templates: Template[]
}

export type EventKind = 'deadline' | 'event' | 'milestone' | 'meeting'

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
  /** gekoppelde kaart-id's */
  cards: string[]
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
  kind: 'board' | 'workspace'
  board?: string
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
  viewStats: '5',
  viewDeadlines: '6',
  viewTeam: '7',
  settings: 'Ctrl+,',
  openCard: 'Enter',
  moveLeft: 'Shift+ArrowLeft',
  moveRight: 'Shift+ArrowRight',
  moveUp: 'Shift+ArrowUp',
  moveDown: 'Shift+ArrowDown',
  archiveCard: 'E',
  deleteCard: 'Delete',
  toggleTimer: 'T',
  pomodoro: 'P',
  switchOrg: 'Ctrl+O',
  focus: 'F',
  toggleTheme: 'Ctrl+Shift+L',
  myDay: 'M'
}

export const SHORTCUT_LABELS: Record<string, string> = {
  palette: 'Command palette openen',
  newCard: 'Nieuwe kaart (eerste kolom)',
  search: 'Zoeken',
  undo: 'Ongedaan maken',
  viewBoard: 'Bordweergave',
  viewList: 'Lijstweergave',
  viewCalendar: 'Kalenderweergave',
  viewBacklog: 'Sprints',
  viewStats: 'Statistieken',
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
  toggleTimer: 'Timer starten/stoppen (geselecteerde kaart)',
  pomodoro: 'Pomodoro starten (geselecteerde kaart)',
  switchOrg: 'Andere organisatie/werkruimte kiezen',
  focus: 'Focusmodus (geselecteerde kaart)',
  toggleTheme: 'Licht/donker wisselen',
  myDay: 'Mijn dag'
}

export function defaultWorkspaceSettings(): WorkspaceSettings {
  return {
    theme: 'system',
    accent: '#5b6cff',
    fontSize: 14,
    compact: false,
    userName: '',
    autoAssignMe: true,
    shortcuts: { ...DEFAULT_SHORTCUTS },
    customThemes: [],
    customCss: '',
    gitAutoCommit: false,
    language: 'nl',
    orgName: '',
    orgColor: '#5b6cff',
    orgIcon: '',
    pomodoroWork: 25,
    pomodoroBreak: 5,
    pomodoroLongBreak: 15,
    pomodoroSound: true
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
    points: true,
    cover: true,
    description: false,
    subtasks: true
  }
}

export function defaultBoardSettings(): BoardSettings {
  return {
    sprintsEnabled: false,
    storyPoints: false,
    swimlanes: 'none',
    cardDisplay: defaultCardDisplay(),
    savedFilters: []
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
    create(): Promise<WorkspaceInfo | null>
    saveSettings(settings: WorkspaceSettings): Promise<void>
    reveal(): Promise<void>
  }
  boards: {
    create(title: string): Promise<BoardSummary>
    load(slug: string): Promise<BoardData>
    saveMeta(meta: BoardMeta): Promise<void>
    delete(slug: string): Promise<void>
    duplicate(slug: string, withCards: boolean): Promise<BoardSummary>
    rename(slug: string, title: string, icon?: string): Promise<void>
    reveal(slug: string): Promise<void>
    exportMarkdown(slug: string): Promise<string | null>
    importTrello(): Promise<BoardSummary | null>
  }
  cards: {
    create(board: string, card: Partial<Card>): Promise<Card>
    save(board: string, card: Card): Promise<Card>
    saveMany(board: string, cards: Card[]): Promise<Card[]>
    delete(board: string, id: string): Promise<DeletedCard | null>
    undelete(board: string, card: Card, token: DeletedCard | null): Promise<Card>
    archive(board: string, id: string): Promise<Card>
    restore(board: string, id: string): Promise<Card>
    reveal(board: string, card: Card): Promise<void>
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
  templates: {
    save(template: Template): Promise<Template>
    delete(slug: string): Promise<void>
  }
  shell: {
    openExternal(url: string): Promise<void>
  }
  app: {
    getPrefs(): Promise<AppPrefs>
    setPrefs(p: AppPrefs): Promise<{ ok: boolean; error?: string }>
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
  }
  calendar: {
    openIcs(fileName: string, content: string): Promise<void>
  }
  onChange(cb: (e: ChangeEvent) => void): () => void
}

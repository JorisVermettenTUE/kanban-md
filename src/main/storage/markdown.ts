// Pure (de)serialisatie van Markdown-bestanden met YAML-frontmatter.
// Geen Electron- of fs-afhankelijkheden: volledig unit-testbaar.
import * as yaml from 'js-yaml'
import {
  BoardEvent,
  BoardMeta,
  Card,
  Contact,
  Column,
  DEFAULT_SHORTCUTS,
  Label,
  PERSONAL_SETTING_KEYS,
  PersonalSettings,
  Priority,
  PRIORITIES,
  Sprint,
  SprintStatus,
  WorkspaceSettings,
  defaultBoardSettings,
  defaultCardDisplay,
  defaultWorkspaceSettings
} from '@shared/types'
import { newId, nowIso, PHOTO_RE } from '@shared/util'

type Data = Record<string, unknown>

const FM_RE = /^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?/

export function splitFrontmatter(text: string): { data: Data; body: string } {
  const m = FM_RE.exec(text)
  if (!m) return { data: {}, body: text.replace(/\r\n/g, '\n') }
  let data: Data = {}
  try {
    const parsed = yaml.load(m[1], { schema: yaml.CORE_SCHEMA })
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Data
  } catch {
    data = {}
  }
  return { data, body: text.slice(m[0].length).replace(/\r\n/g, '\n').replace(/^\n+/, '') }
}

export function joinFrontmatter(data: Data, body: string): string {
  const clean: Data = {}
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null || v === '') continue
    if (Array.isArray(v) && v.length === 0) continue
    if (isPlainObject(v) && Object.keys(v).length === 0) continue
    clean[k] = v
  }
  const fm = yaml.dump(clean, { lineWidth: -1, noRefs: true, schema: yaml.CORE_SCHEMA, sortKeys: false })
  const b = body.replace(/\s+$/, '')
  return `---\n${fm}---\n${b ? '\n' + b + '\n' : ''}`
}

function isPlainObject(v: unknown): v is Data {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

const str = (v: unknown): string | undefined =>
  v === undefined || v === null || v === '' ? undefined : String(v)
const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}
const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => String(x)) : typeof v === 'string' && v ? [v] : []

function withoutKey(o: Data, key: string): Data {
  const { [key]: _drop, ...rest } = o
  return rest
}

function pickExtra(data: Data, known: string[]): Data {
  const extra: Data = {}
  for (const [k, v] of Object.entries(data)) if (!known.includes(k)) extra[k] = v
  return extra
}

// ---------- Kaarten ----------

const CARD_KEYS = [
  'id', 'title', 'column', 'order', 'labels', 'priority', 'due', 'assignee', 'sprint',
  'parent', 'planned', 'planOrder', 'cover', 'attachments', 'history', 'created',
  'updated', 'archived'
]

/**
 * Het id van een kaart wordt ook een map- en bestandsnaam (bijlagen, nieuwe kaartbestanden). Een id uit een
 * bestand dat iemand anders (of een sync-dienst) heeft geschreven, mag dus nooit naar een andere map wijzen:
 * geen / of \ of : enz., geen "." of "..", geen Windows-apparaatnaam. Lukt dat niet, dan de bestandsnaam.
 */
export function cleanId(raw: string | undefined, file: string): string {
  return cleanIdPart(raw) ?? cleanIdPart(file.replace(/\.md$/i, '')) ?? 'kaart'
}

function cleanIdPart(v: string | undefined): string | undefined {
  const id = (v ?? '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim()
    .replace(/[. ]+$/, '') // Windows haalt punten en spaties aan het eind weg
  if (!id) return undefined
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(id) ? `${id}_` : id
}

export function parseCard(text: string, file: string): Card {
  const { data, body } = splitFrontmatter(text)
  const priority = str(data.priority) as Priority | undefined
  const created = str(data.created) ?? nowIso()
  return {
    id: cleanId(str(data.id), file),
    file,
    title: str(data.title) ?? firstHeading(body) ?? file.replace(/\.md$/i, ''),
    column: str(data.column) ?? '',
    order: num(data.order) ?? 0,
    labels: strArr(data.labels),
    priority: priority && PRIORITIES.includes(priority) ? priority : undefined,
    due: str(data.due),
    assignee: str(data.assignee),
    sprint: str(data.sprint),
    // zelfde opschoning als het id, zodat een subtaak bij zijn hoofdtaak blijft horen
    parent: cleanIdPart(str(data.parent)),
    ...parsePlan(data.planned, data.planOrder),
    cover: str(data.cover),
    attachments: strArr(data.attachments),
    history: Array.isArray(data.history)
      ? (data.history as Data[])
          .filter(isPlainObject)
          .map((e) => ({ column: String(e.column), at: String(e.at) }))
      : [],
    created,
    updated: str(data.updated) ?? created,
    archived: data.archived === true || data.archived === 'true' ? true : undefined,
    body,
    // oude tijdregistratie (timeLog/pomodoros) blijft als onbekend veld bewaard; een lopende timer niet
    extra: pickExtra(data, [...CARD_KEYS, 'timerStart', 'timerMode'])
  }
}

/**
 * Mijn dag per persoon: `planned: { Joris: 2026-12-02 }` en `planOrder: { Joris: 1000 }`.
 * De oude notatie (`planned: 2026-12-02`, `planOrder: 1000`) komt onder de lege naam ''.
 */
function parsePlan(rawPlanned: unknown, rawOrder: unknown): Pick<Card, 'planned' | 'planOrder'> {
  const planned: Record<string, string> = {}
  const planOrder: Record<string, number> = {}
  if (isPlainObject(rawPlanned)) {
    for (const [name, v] of Object.entries(rawPlanned)) {
      const d = str(v)
      if (d) planned[name] = d
    }
  } else if (str(rawPlanned)) planned[''] = str(rawPlanned)!
  if (isPlainObject(rawOrder)) {
    for (const [name, v] of Object.entries(rawOrder)) {
      const n = num(v)
      if (n !== undefined && planned[name]) planOrder[name] = n
    }
  } else if (num(rawOrder) !== undefined && planned['']) planOrder[''] = num(rawOrder)!
  return {
    planned: Object.keys(planned).length ? planned : undefined,
    planOrder: Object.keys(planOrder).length ? planOrder : undefined
  }
}

function serializePlan(card: Card): { planned?: Data; planOrder?: Data } {
  const planned = card.planned && Object.keys(card.planned).length ? { ...card.planned } : undefined
  if (!planned) return {}
  const planOrder: Data = {}
  for (const [name, v] of Object.entries(card.planOrder ?? {})) if (planned[name] !== undefined && v !== undefined) planOrder[name] = v
  return { planned, planOrder }
}

function firstHeading(body: string): string | undefined {
  const m = /^#\s+(.+)$/m.exec(body)
  return m ? m[1].trim() : undefined
}

export function serializeCard(card: Card): string {
  const data: Data = {
    id: card.id,
    title: card.title,
    column: card.column,
    order: card.order,
    labels: card.labels,
    priority: card.priority,
    due: card.due,
    assignee: card.assignee,
    sprint: card.sprint,
    parent: card.parent,
    ...serializePlan(card),
    cover: card.cover,
    attachments: card.attachments,
    history: card.history,
    created: card.created,
    updated: card.updated,
    archived: card.archived ? true : undefined,
    ...card.extra
  }
  return joinFrontmatter(data, card.body)
}

function stripEmpty(o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') out[k] = v
  return out
}

export function newCard(partial: Partial<Card> & { column: string }): Card {
  const now = nowIso()
  return {
    id: newId(),
    file: '',
    title: 'Nieuwe kaart',
    order: 1000,
    labels: [],
    attachments: [],
    history: [{ column: partial.column, at: now }],
    created: now,
    updated: now,
    body: '',
    extra: {},
    ...partial
  }
}

// ---------- Borden ----------

const BOARD_KEYS = ['title', 'icon', 'columns', 'labels', 'team', 'contacts', 'settings', 'created']

export function defaultColumns(): Column[] {
  return [
    { id: 'todo', name: 'Te doen', color: '#8b93a7' },
    { id: 'doing', name: 'Bezig', color: '#f5a524' },
    { id: 'review', name: 'Review', color: '#a66cff' },
    { id: 'done', name: 'Klaar', color: '#17c964', done: true }
  ]
}

export function defaultLabels(): Label[] {
  return [
    { id: 'bug', name: 'Bug', color: '#f31260' },
    { id: 'feature', name: 'Feature', color: '#006fee' },
    { id: 'verbetering', name: 'Verbetering', color: '#17c964' },
    { id: 'docs', name: 'Docs', color: '#7e868c' }
  ]
}

export function parseBoard(text: string, slug: string): BoardMeta {
  const { data, body } = splitFrontmatter(text)
  const settingsRaw: Data = isPlainObject(data.settings) ? { ...data.settings } : {}
  // story points bestaan niet meer: oude instelling negeren
  delete settingsRaw.storyPoints
  // opgeslagen filters bestaan niet meer
  delete settingsRaw.savedFilters
  const settingsIn = settingsRaw
  const defaults = defaultBoardSettings()
  const columns = Array.isArray(data.columns)
    ? (data.columns as Data[]).filter(isPlainObject).map((c, i) => ({
        id: str(c.id) ?? `kolom-${i + 1}`,
        name: str(c.name) ?? str(c.id) ?? `Kolom ${i + 1}`,
        color: str(c.color),
        collapsed: c.collapsed === true ? true : undefined,
        done: c.done === true ? true : undefined
      }))
    : defaultColumns()
  return {
    slug,
    title: str(data.title) ?? slug,
    icon: str(data.icon),
    columns,
    labels: Array.isArray(data.labels)
      ? (data.labels as Data[]).filter(isPlainObject).map((l) => ({
          id: str(l.id) ?? str(l.name) ?? newId(),
          name: str(l.name) ?? str(l.id) ?? 'Label',
          color: str(l.color) ?? '#888888'
        }))
      : [],
    settings: {
      ...defaults,
      ...settingsIn,
      cardDisplay: {
        ...defaultCardDisplay(),
        ...(isPlainObject(settingsIn.cardDisplay) ? withoutKey(settingsIn.cardDisplay, 'points') : {})
      }
    } as BoardMeta['settings'],
    team: parsePeople(data.team).map((m) => ({ ...m.contact, color: str(m.raw.color), photo: photoPath(m.raw.photo) })),
    contacts: parsePeople(data.contacts).map((m) => m.contact),
    notes: body.replace(/\s+$/, ''),
    created: str(data.created),
    extra: pickExtra(data, BOARD_KEYS)
  }
}

function photoPath(v: unknown): string | undefined {
  const s = str(v)
  return s && PHOTO_RE.test(s) ? s : undefined
}

function parsePeople(v: unknown): { contact: Contact; raw: Data }[] {
  if (!Array.isArray(v)) return []
  return (v as Data[])
    .filter(isPlainObject)
    .map((m) => ({
      raw: m,
      contact: { name: str(m.name) ?? '', role: str(m.role), email: str(m.email), phone: str(m.phone), notes: str(m.notes) }
    }))
    .filter((m) => m.contact.name)
}

export function serializeBoard(meta: BoardMeta): string {
  const data: Data = {
    title: meta.title,
    icon: meta.icon,
    created: meta.created,
    columns: meta.columns.map((c) => stripEmpty({ ...c })),
    labels: meta.labels,
    team: meta.team.map((m) => stripEmpty({ ...m })),
    contacts: meta.contacts.map((m) => stripEmpty({ ...m })),
    settings: meta.settings,
    ...meta.extra
  }
  return joinFrontmatter(data, meta.notes)
}

export function newBoardMeta(slug: string, title: string): BoardMeta {
  return {
    slug,
    title,
    columns: defaultColumns(),
    labels: defaultLabels(),
    team: [],
    contacts: [],
    settings: defaultBoardSettings(),
    notes: '',
    created: nowIso(),
    extra: {}
  }
}

// ---------- Deadlines / events ----------

const EVENT_KEYS = ['id', 'title', 'date', 'time', 'endDate', 'kind', 'color', 'done', 'people', 'location']
const EVENT_KINDS = ['deadline', 'event', 'meeting']

export function parseEvent(text: string, file: string): BoardEvent {
  const { data, body } = splitFrontmatter(text)
  // 'milestone' bestaat niet meer: wordt een gewoon event
  const rawKind = str(data.kind) ?? 'deadline'
  const kind = rawKind === 'milestone' ? 'event' : rawKind
  return {
    id: str(data.id) ?? file.replace(/\.md$/i, ''),
    file,
    title: str(data.title) ?? firstHeading(body) ?? file.replace(/\.md$/i, ''),
    date: str(data.date) ?? '',
    time: str(data.time),
    endDate: str(data.endDate),
    kind: (EVENT_KINDS.includes(kind) ? kind : 'deadline') as BoardEvent['kind'],
    color: str(data.color),
    done: data.done === true || data.done === 'true' ? true : undefined,
    people: strArr(data.people),
    location: str(data.location),
    body: body.replace(/\s+$/, ''),
    extra: pickExtra(data, EVENT_KEYS)
  }
}

export function serializeEvent(e: BoardEvent): string {
  return joinFrontmatter(
    {
      id: e.id,
      title: e.title,
      date: e.date,
      time: e.time,
      endDate: e.endDate,
      kind: e.kind,
      color: e.color,
      done: e.done ? true : undefined,
      people: e.people,
      location: e.location,
      ...e.extra
    },
    e.body
  )
}

// ---------- Sprints ----------

const SPRINT_KEYS = ['name', 'start', 'end', 'goal', 'status', 'completedAt']

export function parseSprint(text: string, slug: string): Sprint {
  const { data, body } = splitFrontmatter(text)
  const status = str(data.status) as SprintStatus | undefined
  return {
    slug,
    name: str(data.name) ?? slug,
    start: str(data.start),
    end: str(data.end),
    goal: str(data.goal),
    status: status === 'active' || status === 'completed' ? status : 'planned',
    completedAt: str(data.completedAt),
    body,
    extra: pickExtra(data, SPRINT_KEYS)
  }
}

export function serializeSprint(s: Sprint): string {
  return joinFrontmatter(
    {
      name: s.name,
      status: s.status,
      start: s.start,
      end: s.end,
      goal: s.goal,
      completedAt: s.completedAt,
      ...s.extra
    },
    s.body
  )
}

// ---------- Werkruimte ----------

export function parseWorkspace(text: string): { settings: WorkspaceSettings; body: string } {
  const { data, body } = splitFrontmatter(text)
  const d = defaultWorkspaceSettings()
  const settings: WorkspaceSettings = {
    ...d,
    theme: ['light', 'dark', 'system'].includes(str(data.theme) ?? '') ? (str(data.theme) as string) : d.theme,
    accent: str(data.accent) ?? d.accent,
    fontSize: num(data.fontSize) ?? d.fontSize,
    userName: str(data.userName) ?? '',
    autoAssignMe: data.autoAssignMe !== false,
    shortcuts: parseShortcuts(data.shortcuts),
    orgName: str(data.orgName) ?? '',
    orgColor: str(data.orgColor) ?? d.orgColor,
    orgIcon: str(data.orgIcon) ?? '',
    pomodoroSound: data.pomodoroSound !== false,
    shared: data.shared === true || data.shared === 'true'
  }
  return { settings, body }
}

/** Alleen de persoonlijke instellingen (die bij een gedeelde organisatie per pc worden bewaard). */
export function pickPersonal(settings: WorkspaceSettings): PersonalSettings {
  const out = {} as Record<string, unknown>
  for (const k of PERSONAL_SETTING_KEYS) out[k] = settings[k]
  return out as unknown as PersonalSettings
}

/** Alleen bekende sneltoetsen; de oude standaard 6/7 (toen er nog een Statistiek-tab op 5 zat) schuift door naar 5/6. */
function parseShortcuts(raw: unknown): Record<string, string> {
  const saved = isPlainObject(raw) ? (raw as Record<string, string>) : {}
  const out: Record<string, string> = { ...DEFAULT_SHORTCUTS }
  for (const k of Object.keys(DEFAULT_SHORTCUTS)) if (typeof saved[k] === 'string') out[k] = saved[k]
  if ('viewStats' in saved) {
    if (saved.viewDeadlines === '6') out.viewDeadlines = '5'
    if (saved.viewTeam === '7') out.viewTeam = '6'
  }
  return out
}

/**
 * workspace.md bevat alleen wat voor iedereen geldt (naam, kleur en icoon van de organisatie, gedeeld ja/nee).
 * Persoonlijke instellingen staan per pc in config.json; alleen zonder die opslag (bv. in tests) komen ze hier.
 */
export function serializeWorkspace(settings: WorkspaceSettings, body: string, includePersonal = false): string {
  const personal: Data = includePersonal
    ? {
        theme: settings.theme,
        accent: settings.accent,
        fontSize: settings.fontSize,
        userName: settings.userName,
        autoAssignMe: settings.autoAssignMe ? undefined : false,
        shortcuts: settings.shortcuts,
        pomodoroSound: settings.pomodoroSound ? undefined : false
      }
    : {}
  return joinFrontmatter(
    {
      ...personal,
      orgName: settings.orgName,
      orgColor: settings.orgColor,
      orgIcon: settings.orgIcon,
      shared: settings.shared ? true : undefined
    },
    body
  )
}

export const WORKSPACE_README =
  '# Kanban MD-organisatie\n\nDeze map wordt beheerd door **Kanban MD**. Alles is gewone Markdown:\n\n' +
  '- `workspace.md` — naam, kleur en icoon van de organisatie (je eigen instellingen staan op je eigen pc)\n' +
  '- `boards/<bord>/board.md` — kolommen, labels, team, contacten en bordnotities\n' +
  '- `boards/<bord>/cards/*.md` — één bestand per kaart\n' +
  '- `boards/<bord>/attachments/<kaart-id>/` — bijlagen\n' +
  '- `boards/<bord>/archive/` — gearchiveerde kaarten\n' +
  '- `boards/<bord>/sprints/*.md` — sprints (als ingeschakeld)\n' +
  '- `boards/<bord>/events/*.md` — deadlines en afspraken\n' +
  '- `photos/` — profielfoto\'s van teamleden\n' +
  '\n' +
  'Je kunt deze bestanden gerust zelf bewerken; de app werkt live bij.\n'

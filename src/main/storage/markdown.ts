// Pure (de)serialisatie van Markdown-bestanden met YAML-frontmatter.
// Geen Electron- of fs-afhankelijkheden: volledig unit-testbaar.
import * as yaml from 'js-yaml'
import {
  BoardEvent,
  BoardMeta,
  Card,
  Column,
  CustomTheme,
  DEFAULT_SHORTCUTS,
  Label,
  Priority,
  PRIORITIES,
  Sprint,
  SprintStatus,
  Template,
  WorkspaceSettings,
  defaultBoardSettings,
  defaultCardDisplay,
  defaultWorkspaceSettings
} from '@shared/types'
import { newId, nowIso } from '@shared/util'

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

function pickExtra(data: Data, known: string[]): Data {
  const extra: Data = {}
  for (const [k, v] of Object.entries(data)) if (!known.includes(k)) extra[k] = v
  return extra
}

// ---------- Kaarten ----------

const CARD_KEYS = [
  'id', 'title', 'column', 'order', 'labels', 'priority', 'due', 'assignee', 'sprint', 'points',
  'parent', 'cover', 'attachments', 'fields', 'timeLog', 'timerStart', 'timerMode', 'pomodoros', 'history', 'created',
  'updated', 'archived'
]

export function parseCard(text: string, file: string): Card {
  const { data, body } = splitFrontmatter(text)
  const priority = str(data.priority) as Priority | undefined
  const created = str(data.created) ?? nowIso()
  return {
    id: str(data.id) ?? file.replace(/\.md$/i, ''),
    file,
    title: str(data.title) ?? firstHeading(body) ?? file.replace(/\.md$/i, ''),
    column: str(data.column) ?? '',
    order: num(data.order) ?? 0,
    labels: strArr(data.labels),
    priority: priority && PRIORITIES.includes(priority) ? priority : undefined,
    due: str(data.due),
    assignee: str(data.assignee),
    sprint: str(data.sprint),
    points: num(data.points),
    parent: str(data.parent),
    cover: str(data.cover),
    attachments: strArr(data.attachments),
    fields: isPlainObject(data.fields) ? { ...data.fields } : {},
    timeLog: Array.isArray(data.timeLog)
      ? (data.timeLog as Data[])
          .filter(isPlainObject)
          .map((e) => ({ start: String(e.start), end: String(e.end) }))
      : [],
    timerStart: str(data.timerStart),
    timerMode: data.timerMode === 'pomodoro' ? 'pomodoro' : undefined,
    pomodoros: num(data.pomodoros),
    history: Array.isArray(data.history)
      ? (data.history as Data[])
          .filter(isPlainObject)
          .map((e) => ({ column: String(e.column), at: String(e.at) }))
      : [],
    created,
    updated: str(data.updated) ?? created,
    archived: data.archived === true || data.archived === 'true' ? true : undefined,
    body,
    extra: pickExtra(data, CARD_KEYS)
  }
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
    points: card.points,
    parent: card.parent,
    cover: card.cover,
    attachments: card.attachments,
    fields: stripEmpty(card.fields),
    timeLog: card.timeLog,
    timerStart: card.timerStart,
    timerMode: card.timerStart ? card.timerMode : undefined,
    pomodoros: card.pomodoros || undefined,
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
    fields: {},
    attachments: [],
    timeLog: [],
    history: [{ column: partial.column, at: now }],
    created: now,
    updated: now,
    body: '',
    extra: {},
    ...partial
  }
}

// ---------- Borden ----------

const BOARD_KEYS = ['title', 'icon', 'columns', 'labels', 'fields', 'team', 'settings', 'created']

export function defaultColumns(): Column[] {
  return [
    { id: 'todo', name: 'Te doen', color: '#8b93a7' },
    { id: 'doing', name: 'Bezig', color: '#f5a524', wipLimit: 3 },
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
  const settingsIn = isPlainObject(data.settings) ? data.settings : {}
  const defaults = defaultBoardSettings()
  const columns = Array.isArray(data.columns)
    ? (data.columns as Data[]).filter(isPlainObject).map((c, i) => ({
        id: str(c.id) ?? `kolom-${i + 1}`,
        name: str(c.name) ?? str(c.id) ?? `Kolom ${i + 1}`,
        color: str(c.color),
        wipLimit: num(c.wipLimit),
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
    fields: Array.isArray(data.fields)
      ? (data.fields as Data[]).filter(isPlainObject).map((f) => ({
          id: str(f.id) ?? newId(),
          name: str(f.name) ?? 'Veld',
          type: (str(f.type) ?? 'text') as BoardMeta['fields'][number]['type'],
          options: Array.isArray(f.options) ? strArr(f.options) : undefined,
          showOnCard: f.showOnCard === true ? true : undefined
        }))
      : [],
    settings: {
      ...defaults,
      ...settingsIn,
      cardDisplay: {
        ...defaultCardDisplay(),
        ...(isPlainObject(settingsIn.cardDisplay) ? settingsIn.cardDisplay : {})
      },
      savedFilters: Array.isArray(settingsIn.savedFilters)
        ? (settingsIn.savedFilters as BoardMeta['settings']['savedFilters'])
        : []
    } as BoardMeta['settings'],
    team: Array.isArray(data.team)
      ? (data.team as Data[])
          .filter(isPlainObject)
          .map((m) => ({
            name: str(m.name) ?? '',
            role: str(m.role),
            color: str(m.color),
            email: str(m.email),
            wipLimit: num(m.wipLimit),
            capacity: num(m.capacity)
          }))
          .filter((m) => m.name)
      : [],
    notes: body.replace(/\s+$/, ''),
    created: str(data.created),
    extra: pickExtra(data, BOARD_KEYS)
  }
}

export function serializeBoard(meta: BoardMeta): string {
  const data: Data = {
    title: meta.title,
    icon: meta.icon,
    created: meta.created,
    columns: meta.columns.map((c) => stripEmpty({ ...c })),
    labels: meta.labels,
    team: meta.team.map((m) => stripEmpty({ ...m })),
    fields: meta.fields.map((f) => stripEmpty({ ...f })),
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
    fields: [],
    team: [],
    settings: defaultBoardSettings(),
    notes: '',
    created: nowIso(),
    extra: {}
  }
}

// ---------- Deadlines / events ----------

const EVENT_KEYS = ['id', 'title', 'date', 'time', 'endDate', 'kind', 'color', 'done', 'cards', 'location']
const EVENT_KINDS = ['deadline', 'event', 'milestone', 'meeting']

export function parseEvent(text: string, file: string): BoardEvent {
  const { data, body } = splitFrontmatter(text)
  const kind = str(data.kind) ?? 'deadline'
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
    cards: strArr(data.cards),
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
      cards: e.cards,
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

// ---------- Sjablonen ----------

export function parseTemplate(text: string, slug: string): Template {
  const { data, body } = splitFrontmatter(text)
  const priority = str(data.priority) as Priority | undefined
  return {
    slug,
    name: str(data.name) ?? slug,
    labels: strArr(data.labels),
    priority: priority && PRIORITIES.includes(priority) ? priority : undefined,
    body
  }
}

export function serializeTemplate(t: Template): string {
  return joinFrontmatter({ name: t.name, labels: t.labels, priority: t.priority }, t.body)
}

export function defaultTemplates(): Template[] {
  return [
    {
      slug: 'bug',
      name: 'Bugmelding',
      labels: ['bug'],
      priority: 'high',
      body:
        '## Wat gebeurt er?\n\n\n## Wat had je verwacht?\n\n\n## Stappen om te reproduceren\n\n1. \n\n## Checklist\n\n- [ ] Reproduceren\n- [ ] Oorzaak gevonden\n- [ ] Opgelost\n- [ ] Getest\n'
    },
    {
      slug: 'feature',
      name: 'Nieuwe feature',
      labels: ['feature'],
      body:
        '## Doel\n\n\n## Acceptatiecriteria\n\n- [ ] Criterium 1\n- [ ] Criterium 2\n\n## Notities\n\n'
    }
  ]
}

// ---------- Werkruimte ----------

export function parseWorkspace(text: string): { settings: WorkspaceSettings; body: string } {
  const { data, body } = splitFrontmatter(text)
  const d = defaultWorkspaceSettings()
  const settings: WorkspaceSettings = {
    ...d,
    theme: str(data.theme) ?? d.theme,
    accent: str(data.accent) ?? d.accent,
    fontSize: num(data.fontSize) ?? d.fontSize,
    compact: data.compact === true,
    userName: str(data.userName) ?? '',
    autoAssignMe: data.autoAssignMe !== false,
    shortcuts: {
      ...DEFAULT_SHORTCUTS,
      ...(isPlainObject(data.shortcuts) ? (data.shortcuts as Record<string, string>) : {})
    },
    customThemes: Array.isArray(data.customThemes) ? (data.customThemes as CustomTheme[]) : [],
    customCss: str(data.customCss) ?? '',
    gitAutoCommit: data.gitAutoCommit === true,
    orgName: str(data.orgName) ?? '',
    orgColor: str(data.orgColor) ?? d.orgColor,
    orgIcon: str(data.orgIcon) ?? '',
    pomodoroWork: num(data.pomodoroWork) ?? d.pomodoroWork,
    pomodoroBreak: num(data.pomodoroBreak) ?? d.pomodoroBreak,
    pomodoroLongBreak: num(data.pomodoroLongBreak) ?? d.pomodoroLongBreak,
    pomodoroSound: data.pomodoroSound !== false
  }
  return { settings, body }
}

export function serializeWorkspace(settings: WorkspaceSettings, body: string): string {
  const { language: _l, ...rest } = settings
  return joinFrontmatter(
    {
      ...rest,
      compact: settings.compact || undefined,
      gitAutoCommit: settings.gitAutoCommit || undefined,
      pomodoroSound: settings.pomodoroSound ? undefined : false,
      autoAssignMe: settings.autoAssignMe ? undefined : false
    },
    body
  )
}

export const WORKSPACE_README =
  '# Kanban-werkruimte\n\nDeze map wordt beheerd door **Kanban MD**. Alles is gewone Markdown:\n\n' +
  '- `workspace.md` — app-instellingen (thema, sneltoetsen, …)\n' +
  '- `boards/<bord>/board.md` — kolommen, labels, velden en bordnotities\n' +
  '- `boards/<bord>/cards/*.md` — één bestand per kaart\n' +
  '- `boards/<bord>/attachments/<kaart-id>/` — bijlagen\n' +
  '- `boards/<bord>/archive/` — gearchiveerde kaarten\n' +
  '- `boards/<bord>/sprints/*.md` — sprints (als ingeschakeld)\n' +
  '- `templates/*.md` — kaartsjablonen\n\n' +
  'Je kunt deze bestanden gerust zelf bewerken; de app werkt live bij.\n'

// Achtergrondfuncties: systeemvak, globale sneltoets + mini-venster "Snel vastleggen", "Mijn dag" en .ics.
import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, screen, shell, Tray } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import type { AgendaBoard, AgendaResult, AppPrefs, CaptureBoard, CaptureContext, Card, MyDayItem, MyDayResult, TeamMember, WorkspaceRef } from '@shared/types'
import { checklistStats } from '@shared/body'
import { myPlan, plusDays, todayIso, withMyPlan } from '@shared/util'
import { WorkspaceStore } from './storage/workspace'
import { parseWorkspace } from './storage/markdown'
import { personalStore, readConfig, readPrefs, updateConfig } from './config'
import { getProfile, saveProfile } from './profile'
import { appUrl, guardNavigation } from './navigation'

export interface BackgroundDeps {
  getWin(): BrowserWindow | null
  getStore(): WorkspaceStore | null
  showMain(): void
  quit(): void
  rendererUrl(hash: string): { url?: string; file?: string; hash: string }
}

let tray: Tray | null = null
let capture: BrowserWindow | null = null
let deps: BackgroundDeps
const iconPath = (): string => path.join(__dirname, '../../resources/icon.png')

/** Store voor een werkruimte: de geopende (met watcher) of een losse voor een andere organisatie. */
export function storeFor(wsPath: string): WorkspaceStore {
  const cur = deps.getStore()
  if (cur && path.resolve(cur.root) === path.resolve(wsPath)) return cur
  return new WorkspaceStore(path.resolve(wsPath), undefined, personalStore)
}

/** Je recente organisaties (naam, kleur, icoon, gedeeld) voor de wisselaar, Mijn dag en Snel vastleggen. */
export async function workspaceRefs(): Promise<WorkspaceRef[]> {
  const cfg = await readConfig()
  const out: WorkspaceRef[] = []
  for (const r of cfg.recent) {
    try {
      const { settings } = parseWorkspace(await fs.readFile(path.join(r, 'workspace.md'), 'utf8'))
      out.push({ path: r, name: settings.orgName || path.basename(r), color: settings.orgColor, icon: settings.orgIcon, shared: settings.shared || undefined })
    } catch {
      /* map weg */
    }
  }
  return out
}

/** Laat het hoofdvenster een bord herladen na een schrijfactie vanuit het mini-venster / Mijn dag. */
function notifyMain(wsPath: string, board: string): void {
  const cur = deps.getStore()
  if (cur && path.resolve(cur.root) === path.resolve(wsPath)) {
    deps.getWin()?.webContents.send('ws:change', { kind: 'board', board })
    deps.getWin()?.webContents.send('ws:change', { kind: 'workspace' })
  }
}

// ---------- systeemvak ----------
export function createTray(): void {
  if (tray) return
  const img = nativeImage.createFromPath(iconPath()).resize({ width: 16, height: 16 })
  tray = new Tray(img)
  tray.setToolTip('Kanban MD')
  tray.on('click', () => deps.showMain())
  void refreshTrayMenu()
}

async function refreshTrayMenu(): Promise<void> {
  if (!tray) return
  const prefs = await readPrefs()
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Kanban MD openen', click: () => deps.showMain() },
      { label: `Snel vastleggen${prefs.captureHotkey ? `  (${prefs.captureHotkey})` : ''}`, click: () => void openCapture() },
      { type: 'separator' },
      { label: 'Afsluiten', click: () => deps.quit() }
    ])
  )
}

// ---------- sneltoets ----------
let registered = ''
function toAccelerator(s: string): string {
  return s
    .split('+')
    .map((p) => ({ ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', ' ': 'Space' })[p] ?? p)
    .join('+')
}

export function registerHotkey(hotkey: string): { ok: boolean; error?: string } {
  if (registered) globalShortcut.unregister(registered)
  registered = ''
  if (!hotkey) return { ok: true }
  const acc = toAccelerator(hotkey)
  try {
    const ok = globalShortcut.register(acc, () => void openCapture())
    if (!ok) return { ok: false, error: `${hotkey} is al in gebruik door een ander programma` }
    registered = acc
    return { ok: true }
  } catch {
    return { ok: false, error: `${hotkey} is geen geldige sneltoets` }
  }
}

// ---------- mini-venster ----------
export async function openCapture(): Promise<void> {
  if (!capture || capture.isDestroyed()) {
    capture = new BrowserWindow({
      width: 560,
      height: 340,
      frame: false,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      title: 'Snel vastleggen',
      backgroundColor: '#1e2128',
      icon: iconPath(),
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    capture.on('blur', () => capture?.hide())
    const target = deps.rendererUrl('capture')
    guardNavigation(capture.webContents, appUrl(target.url, target.file ?? ''), (url) => shell.openExternal(url))
    if (target.url) await capture.loadURL(`${target.url}#capture`)
    else await capture.loadFile(target.file!, { hash: 'capture' })
  }
  // midden-boven op het scherm waar de muis is
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const [w] = capture.getSize()
  capture.setPosition(Math.round(display.workArea.x + (display.workArea.width - w) / 2), Math.round(display.workArea.y + display.workArea.height * 0.18))
  capture.webContents.send('capture:open')
  capture.show()
  capture.focus()
}

let cachedPrefs: AppPrefs | null = null
/** Laatst toegepaste voorkeuren (synchroon, voor het close-event van het venster). */
export function currentPrefs(): AppPrefs | null {
  return cachedPrefs
}

export async function applyPrefs(p: AppPrefs): Promise<{ ok: boolean; error?: string }> {
  cachedPrefs = p
  const res = registerHotkey(p.captureHotkey)
  try {
    app.setLoginItemSettings({ openAtLogin: p.openAtLogin, args: ['--hidden'] })
  } catch {
    /* niet ondersteund (bv. dev) */
  }
  await refreshTrayMenu()
  return res
}

// ---------- Mijn dag ----------
async function collectMyDay(includeUnassigned: boolean): Promise<MyDayResult> {
  const items: MyDayItem[] = []
  const names: Record<string, string> = {}
  const today = todayIso()
  const horizon = plusDays(14)
  for (const ref of await workspaceRefs()) {
    const s = storeFor(ref.path)
    const settings = await s.readSettings()
    const me = settings.userName
    names[ref.path] = me
    const org = { name: ref.name, color: ref.color, icon: ref.icon, shared: ref.shared }
    for (const b of await s.listBoards()) {
      let data
      try {
        data = await s.loadBoard(b.slug)
      } catch {
        continue
      }
      const done = new Set(data.meta.columns.filter((c) => c.done).map((c) => c.id))
      const firstCol = data.meta.columns[0]?.id
      const board = { slug: b.slug, title: data.meta.title, icon: data.meta.icon }
      for (const c of data.cards) {
        const isDone = done.has(c.column)
        const mine = !!me && c.assignee === me
        // jouw planning (bij een gedeelde organisatie heeft iedereen een eigen dag)
        const plan = myPlan(c, me)
        // ingepland voor vandaag (ook als het al af is), of eerder ingepland en niet af
        const plannedRelevant = !!plan && (plan.date === today || (plan.date < today && !isDone))
        if (!plannedRelevant) {
          if (isDone) continue
          // jouw kaarten (met of zonder deadline); optioneel ook kaarten zonder persoon
          if (!mine && !(includeUnassigned && !c.assignee)) continue
        }
        const col = data.meta.columns.find((x) => x.id === c.column)
        const cl = checklistStats(c.body)
        items.push({
          key: `${ref.path}|${b.slug}|${c.id}`,
          wsPath: ref.path,
          org,
          board,
          kind: 'card',
          id: c.id,
          title: c.title,
          date: c.due,
          priority: c.priority,
          column: col ? { id: col.id, name: col.name, color: col.color, first: col.id === firstCol } : undefined,
          assignee: c.assignee,
          mine,
          checklist: cl.total ? cl : undefined,
          planned: plan?.date,
          planOrder: plan?.order,
          done: isDone
        })
      }
      for (const ev of data.events) {
        if (ev.done || !ev.date) continue
        const end = ev.endDate && ev.endDate > ev.date ? ev.endDate : ev.date
        if (ev.date > horizon && end > horizon) continue
        if (end < today && end < plusDays(-30)) continue
        items.push({
          key: `${ref.path}|${b.slug}|ev-${ev.id}`,
          wsPath: ref.path,
          org,
          board,
          kind: 'event',
          id: ev.id,
          title: ev.title,
          date: ev.date,
          endDate: ev.endDate,
          time: ev.time,
          mine: true,
          eventKind: ev.kind,
          people: ev.people
        })
      }
    }
  }
  return { items, names }
}

// ---------- Agenda ----------
/** Alle open deadlines en afspraken, en alle open kaarten met een deadline, van al je organisaties. */
async function collectAgenda(): Promise<AgendaResult> {
  const items: MyDayItem[] = []
  const boards: AgendaBoard[] = []
  const oldest = plusDays(-60)
  for (const ref of await workspaceRefs()) {
    const s = storeFor(ref.path)
    const org = { name: ref.name, color: ref.color, icon: ref.icon, shared: ref.shared }
    let list
    try {
      list = await s.listBoards()
    } catch {
      continue
    }
    for (const b of list) {
      let data
      try {
        data = await s.loadBoard(b.slug)
      } catch {
        continue
      }
      const done = new Set(data.meta.columns.filter((c) => c.done).map((c) => c.id))
      const board = { slug: b.slug, title: data.meta.title, icon: data.meta.icon }
      let cardDeadlines = 0
      for (const c of data.cards) {
        if (!c.due || done.has(c.column)) continue
        cardDeadlines++
        const col = data.meta.columns.find((x) => x.id === c.column)
        items.push({
          key: `${ref.path}|${b.slug}|${c.id}`,
          wsPath: ref.path,
          org,
          board,
          kind: 'card',
          id: c.id,
          title: c.title,
          date: c.due,
          priority: c.priority,
          column: col ? { id: col.id, name: col.name, color: col.color, first: col.id === data.meta.columns[0]?.id } : undefined,
          assignee: c.assignee,
          mine: true
        })
      }
      for (const ev of data.events) {
        if (ev.done || !ev.date) continue
        const end = ev.endDate && ev.endDate > ev.date ? ev.endDate : ev.date
        if (end < oldest) continue
        items.push({
          key: `${ref.path}|${b.slug}|ev-${ev.id}`,
          wsPath: ref.path,
          org,
          board,
          kind: 'event',
          id: ev.id,
          title: ev.title,
          date: ev.date,
          endDate: ev.endDate,
          time: ev.time,
          mine: true,
          eventKind: ev.kind,
          people: ev.people
        })
      }
      boards.push({ key: `${ref.path}|${b.slug}`, wsPath: ref.path, org, ...board, cardDeadlines })
    }
  }
  items.sort((a, b) => (a.date! + (a.time ?? '')).localeCompare(b.date! + (b.time ?? '')))
  return { items, boards }
}

/** Wijzig één kaart in een (mogelijk andere) werkruimte en laat het hoofdvenster verversen. */
async function updateCardAt(wsPath: string, board: string, id: string, fn: (c: Card, cols: { id: string; done?: boolean }[]) => Card | null): Promise<void> {
  const s = storeFor(wsPath)
  const data = await s.loadBoard(board)
  const card = data.cards.find((c) => c.id === id)
  if (!card) return
  const next = fn(card, data.meta.columns)
  if (!next) return
  await s.saveCard(board, next)
  notifyMain(wsPath, board)
}

async function reopenCard(wsPath: string, board: string, id: string): Promise<void> {
  await updateCardAt(wsPath, board, id, (card, cols) => {
    const doneIds = new Set(cols.filter((c) => c.done).map((c) => c.id))
    if (!doneIds.has(card.column)) return null
    // terug naar de laatste kolom waar hij vóór "klaar" stond, anders de eerste kolom
    const prev = [...card.history].reverse().find((h) => !doneIds.has(h.column) && cols.some((c) => c.id === h.column))
    const target = prev?.column ?? cols.find((c) => !c.done)?.id
    if (!target) return null
    return { ...card, column: target, history: [...card.history, { column: target, at: new Date().toISOString() }] }
  })
}

async function completeCard(wsPath: string, board: string, id: string): Promise<void> {
  const s = storeFor(wsPath)
  const data = await s.loadBoard(board)
  const card = data.cards.find((c) => c.id === id)
  const doneCol = data.meta.columns.find((c) => c.done) ?? data.meta.columns[data.meta.columns.length - 1]
  if (!card || !doneCol) return
  const now = new Date().toISOString()
  const updated: Card = {
    ...card,
    column: doneCol.id,
    history: [...card.history, { column: doneCol.id, at: now }]
  }
  await s.saveCard(board, updated)
  notifyMain(wsPath, board)
}

// ---------- IPC ----------
export function registerBackgroundIpc(d: BackgroundDeps): void {
  deps = d
  const h = <A extends unknown[], R>(channel: string, fn: (...args: A) => Promise<R> | R): void => {
    ipcMain.handle(channel, (_e, ...args) => fn(...(args as A)))
  }

  h('profile:get', () => getProfile(storeFor))
  h('profile:save', async (p: TeamMember) => saveProfile(p, storeFor, (await readConfig()).recent))

  h('app:getPrefs', () => readPrefs())
  h('app:setPrefs', async (p: AppPrefs) => {
    const res = await applyPrefs(p)
    if (res.ok) await updateConfig((c) => (c.prefs = p))
    else await applyPrefs(await readPrefs()) // oude sneltoets terugzetten
    return res
  })

  h('capture:context', async (): Promise<CaptureContext> => {
    const cfg = await readConfig()
    const refs = await workspaceRefs()
    const cur = deps.getStore()?.root ?? null
    let theme: 'light' | 'dark' = 'dark'
    let accent = '#5b6cff'
    const wsForTheme = cfg.capture?.workspace ?? cur ?? refs[0]?.path
    if (wsForTheme) {
      try {
        const st = await storeFor(wsForTheme).readSettings()
        accent = st.accent
        theme = st.theme === 'light' ? 'light' : 'dark'
        if (st.theme === 'system') theme = nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
      } catch {
        /* standaard */
      }
    }
    return { workspaces: refs, current: cur, lastWorkspace: cfg.capture?.workspace, lastBoard: cfg.capture?.board, theme, accent }
  })

  h('capture:boards', async (wsPath: string) => {
    const s = storeFor(wsPath)
    const settings = await s.readSettings()
    const boards: CaptureBoard[] = []
    for (const b of await s.listBoards()) {
      const meta = await s.readBoardMeta(b.slug)
      if (!meta) continue
      boards.push({
        slug: b.slug,
        title: meta.title,
        icon: meta.icon,
        columns: meta.columns.map((c) => ({ id: c.id, name: c.name, color: c.color })),
        team: meta.team.map((m) => m.name)
      })
    }
    return { boards, userName: settings.userName, autoAssignMe: settings.autoAssignMe }
  })

  h('capture:create', async (wsPath: string, board: string, card: Partial<Card>) => {
    const s = storeFor(wsPath)
    const data = await s.loadBoard(board)
    const col = card.column ?? data.meta.columns[0]?.id
    const inCol = data.cards.filter((c) => c.column === col)
    const order = inCol.length ? Math.max(...inCol.map((c) => c.order)) + 1000 : 1000
    const created = await s.createCard(board, { ...card, column: col, order })
    await updateConfig((c) => (c.capture = { workspace: wsPath, board }))
    notifyMain(wsPath, board)
    return created
  })

  h('capture:close', () => {
    capture?.hide()
  })

  h('myday:collect', (includeUnassigned: boolean) => collectMyDay(includeUnassigned))
  h('agenda:collect', () => collectAgenda())
  h('myday:complete', (wsPath: string, board: string, id: string) => completeCard(wsPath, board, id))
  h('myday:reopen', (wsPath: string, board: string, id: string) => reopenCard(wsPath, board, id))
  const meIn = async (wsPath: string): Promise<string> => (await storeFor(wsPath).readSettings()).userName
  h('myday:plan', async (wsPath: string, board: string, id: string, date: string | null, order?: number) => {
    const me = await meIn(wsPath)
    await updateCardAt(wsPath, board, id, (c) => withMyPlan(c, me, date, date ? order ?? Date.now() : undefined))
  })
  h('myday:reorder', async (items: { wsPath: string; board: string; id: string; order: number }[]) => {
    for (const it of items) {
      const me = await meIn(it.wsPath)
      await updateCardAt(it.wsPath, it.board, it.id, (c) => {
        const plan = myPlan(c, me)
        return !plan || plan.order === it.order ? null : withMyPlan(c, me, plan.date, it.order)
      })
    }
  })

  h('cal:openIcs', async (fileName: string, content: string) => {
    const safe = fileName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 80) || 'afspraak'
    const file = path.join(app.getPath('temp'), `${safe}.ics`)
    await fs.writeFile(file, content, 'utf8')
    const err = await shell.openPath(file)
    if (err) throw new Error(err)
  })
}

export function disposeBackground(): void {
  globalShortcut.unregisterAll()
  tray?.destroy()
  tray = null
}

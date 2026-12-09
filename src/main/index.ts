import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, Notification, protocol, screen, shell } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { BoardEvent, BoardMeta, Card, DeletedCard, OrgLook, Sprint, WorkspaceInfo, WorkspaceRef, WorkspaceSettings } from '@shared/types'
import { WorkspaceStore } from './storage/workspace'
import { WorkspaceWatcher } from './storage/watcher'
import { boardToMarkdown } from './storage/exchange'
import { personalStore, readConfig, readPrefs, updateConfig } from './config'
import { addRecent, findOrganisations, removeRecent, samePath } from './recent'
import { applyPrefs, createTray, currentPrefs, disposeBackground, openCapture, registerBackgroundIpc, storeFor, workspaceRefs } from './background'
import { shareCheck } from './share'
import { ensureMe, userPhotoPath } from './profile'
import { checkForUpdate } from './update'
import { appUrl, guardNavigation } from './navigation'
import { chromeCandidates, localFileAction, opensInChrome } from './localFile'
import { spawn } from 'child_process'

// aparte app-data voor tests, zodat je eigen recente werkmappen niet worden aangepast
if (process.env['KANBAN_USER_DATA']) app.setPath('userData', process.env['KANBAN_USER_DATA'])

// Zelfde ID als de snelkoppelingen (electron-builder appId). Zonder dit ziet Windows het vastgemaakte
// taakbalkicoon en het draaiende venster als twee apps: klikken minimaliseert dan niet maar start opnieuw.
app.setAppUserModelId('nl.kanbanmd.app')

// Maar één exemplaar: een tweede start (bv. via de snelkoppeling) haalt het bestaande venster naar voren.
if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}
app.on('second-instance', () => showMain())

protocol.registerSchemesAsPrivileged([
  { scheme: 'kanban', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])

let win: BrowserWindow | null = null
let store: WorkspaceStore | null = null
let watcher: WorkspaceWatcher | null = null
let quitting = false
const startHidden = process.argv.includes('--hidden')
const rendererIndex = (): string => path.join(__dirname, '../renderer/index.html')

function showMain(): void {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/** Windows-titelbalk (en systeemmenu's) laten meekleuren met licht/donker in de app. */
function applyTitleBarTheme(theme: string): void {
  nativeTheme.themeSource = theme === 'light' || theme === 'dark' ? theme : 'system'
}

// ---------- werkruimte openen ----------
async function openWorkspace(root: string): Promise<WorkspaceInfo> {
  await watcher?.stop()
  const abs = path.resolve(root)
  const w = new WorkspaceWatcher(abs, (e) => win?.webContents.send('ws:change', e))
  const s = new WorkspaceStore(abs, (p) => w.markWritten(p), personalStore)
  s.onConflict = (board, title) => win?.webContents.send('ws:change', { kind: 'conflict', board, title })
  const created = await s.init()
  // oude items uit de prullenbak (.trash) opruimen, op de achtergrond
  void s.purgeTrash().catch(() => undefined)
  const info = await s.info()
  applyTitleBarTheme(info.settings.theme)
  w.start()
  store = s
  watcher = w
  // via de wachtrij, zodat een gelijktijdige wijziging (bv. vensterpositie, profiel) niet verloren gaat
  await updateConfig((c) => {
    c.recent = addRecent(c.recent, abs)
    c.last = abs
  })
  win?.setTitle(`Kanban MD — ${path.basename(abs)}`)
  return created ? { ...info, created } : info
}

// Wat de app zelf in een organisatiemap zet (plus wat Windows en sync-diensten er neerzetten)
const OWN_ENTRIES = new Set(['workspace.md', 'boards', 'photos', '.trash', 'desktop.ini', 'thumbs.db', '.ds_store', '.dropbox', '.dropbox.attr'])

/**
 * Organisatie verwijderen: de hele map naar de Prullenbak (terug te zetten). Alleen als het echt een
 * organisatiemap is en er geen andere bestanden in staan, zodat je nooit per ongeluk bv. je Documenten weggooit.
 */
async function trashWorkspace(p: string): Promise<{ ok: boolean; error?: string }> {
  const abs = path.resolve(p)
  const exists = await fs.access(path.join(abs, 'workspace.md')).then(() => true, () => false)
  if (!exists) return { ok: false, error: 'Deze map is geen Kanban-organisatie (workspace.md ontbreekt). Haal hem alleen uit de lijst.' }
  const others = (await fs.readdir(abs)).filter((e) => !OWN_ENTRIES.has(e.toLowerCase()) && !e.startsWith('~$') && !e.endsWith('.tmp'))
  if (others.length)
    return {
      ok: false,
      error: `In deze map staat ook iets anders dan de organisatie (${others.slice(0, 3).join(', ')}${others.length > 3 ? ', …' : ''}). Verwijder de map zelf via Verkenner, of haal hem alleen uit de lijst.`
    }
  if (store && path.resolve(store.root) === abs) {
    await watcher?.stop()
    store = null
    watcher = null
    win?.setTitle('Kanban MD')
  }
  try {
    await shell.trashItem(abs)
  } catch (e) {
    return { ok: false, error: `Verwijderen lukte niet: ${e instanceof Error ? e.message : String(e)}` }
  }
  await updateConfig((c) => {
    c.recent = removeRecent(c.recent, abs)
    if (c.last && samePath(c.last, abs)) c.last = undefined
  })
  return { ok: true }
}

function need(): WorkspaceStore {
  if (!store) throw new Error('Geen organisatie geopend')
  return store
}

// ---------- vensterstand voor de focusmodus ----------
type FocusWindowMode = 'normal' | 'full' | 'compact'
let focusMode: FocusWindowMode = 'normal'
let savedBounds: Electron.Rectangle | null = null
let savedMaximized = false

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Wacht op een venster-event, met een maximale wachttijd. */
function waitFor(w: BrowserWindow, event: 'leave-full-screen' | 'unmaximize', act: () => void, ms = 700): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = (): void => {
      if (done) return
      done = true
      resolve()
    }
    w.once(event as 'unmaximize', finish)
    act()
    setTimeout(finish, ms)
  })
}

async function leaveFullScreen(w: BrowserWindow): Promise<void> {
  if (!w.isFullScreen()) return
  await waitFor(w, 'leave-full-screen', () => w.setFullScreen(false))
  // Windows zet een eerder gemaximaliseerd venster pas daarna terug: even laten bezinken
  await wait(200)
}

const COMPACT = { width: 300, height: 190 }

function compactBounds(w: BrowserWindow): Electron.Rectangle {
  const wa = screen.getDisplayMatching(w.getBounds()).workArea
  return { ...COMPACT, x: wa.x + wa.width - COMPACT.width - 16, y: wa.y + wa.height - COMPACT.height - 16 }
}

/**
 * Windows zet na het verlaten van schermvullend (of bij een eerder gemaximaliseerd venster) soms
 * met vertraging de oude grootte terug. Kort na het verkleinen houden we daarom het kleine formaat vast.
 */
function guardCompact(w: BrowserWindow): void {
  const until = Date.now() + 1500
  const enforce = (): void => {
    if (w.isDestroyed() || focusMode === 'normal' || focusMode === 'full' || Date.now() > until) return cleanup()
    const b = w.getBounds()
    if (w.isMaximized() || w.isFullScreen() || b.width > COMPACT.width + 40 || b.height > COMPACT.height + 40) {
      if (w.isFullScreen()) w.setFullScreen(false)
      if (w.isMaximized()) w.unmaximize()
      w.setBounds(compactBounds(w))
    }
  }
  const timer = setInterval(enforce, 100)
  const cleanup = (): void => {
    clearInterval(timer)
    w.removeListener('resize', enforce)
    w.removeListener('maximize', enforce)
  }
  w.on('resize', enforce)
  w.on('maximize', enforce)
  setTimeout(cleanup, 1600)
}

/** normal = gewoon venster, full = schermvullend, compact = klein zwevend venster rechtsonder */
async function applyFocusWindow(mode: FocusWindowMode): Promise<void> {
  const w = win
  if (!w || mode === focusMode) return
  // uit de kleine stand: terug naar de oude grootte
  if (focusMode === 'compact') {
    w.setAlwaysOnTop(false)
    w.setMinimumSize(720, 480)
    if (savedBounds) w.setBounds(savedBounds)
    if (savedMaximized) w.maximize()
  }
  if (mode === 'compact') {
    await leaveFullScreen(w)
    savedMaximized = w.isMaximized()
    if (savedMaximized) {
      await waitFor(w, 'unmaximize', () => w.unmaximize())
      await wait(50)
    }
    savedBounds = w.getNormalBounds()
    w.setMinimumSize(240, 150)
    w.setBounds(compactBounds(w))
    w.setAlwaysOnTop(true, 'floating')
    focusMode = 'compact'
    guardCompact(w)
  } else if (mode === 'full') {
    w.setFullScreen(true)
  } else {
    await leaveFullScreen(w)
  }
  focusMode = mode
}

// vensteracties na elkaar uitvoeren, zodat snelle wissels elkaar niet kruisen
let focusQueue: Promise<void> = Promise.resolve()
function setFocusWindow(mode: FocusWindowMode): Promise<void> {
  focusQueue = focusQueue.then(() => applyFocusWindow(mode)).catch(() => undefined)
  return focusQueue
}

// ---------- IPC ----------
function registerIpc(): void {
  const h = <A extends unknown[], R>(channel: string, fn: (...args: A) => Promise<R> | R): void => {
    ipcMain.handle(channel, (_e, ...args) => fn(...(args as A)))
  }

  h('ws:current', async () => (store ? store.info() : null))
  // één knop voor nieuw én bestaand: een lege map wordt een nieuwe organisatie, een bestaande wordt geopend
  // en een map mét organisaties erin (bv. na opnieuw installeren) voegt ze allemaal in één keer toe
  h('ws:pick', async () => {
    const res = await dialog.showOpenDialog(win!, {
      title: 'Kies een map: een lege map wordt een nieuwe organisatie, een map met organisaties wordt toegevoegd',
      buttonLabel: 'Deze map gebruiken',
      properties: ['openDirectory', 'createDirectory']
    })
    const dir = res.filePaths[0]
    if (res.canceled || !dir) return null
    const found = await findOrganisations(dir)
    if (found.self) return openWorkspace(dir)
    if (found.inside.length) {
      await updateConfig((c) => {
        for (const p of [...found.inside].reverse()) c.recent = addRecent(c.recent, p)
      })
      const info = await openWorkspace(found.inside[0])
      return { ...info, added: found.inside.length }
    }
    if (found.otherFiles)
      throw new Error(
        'In deze map staan al andere bestanden, maar geen organisatie. Kies een lege map voor een nieuwe organisatie, of de map van een bestaande organisatie.'
      )
    return openWorkspace(dir)
  })
  h('ws:open', (p: string) => openWorkspace(p))
  h('ws:close', async () => {
    await watcher?.stop()
    store = null
    watcher = null
    await updateConfig((c) => (c.last = undefined))
    win?.setTitle('Kanban MD')
  })
  h('ws:recent', (): Promise<WorkspaceRef[]> => workspaceRefs())
  h('ws:forget', async (p: string) => {
    await updateConfig((c) => (c.recent = removeRecent(c.recent, p)))
  })
  h('ws:updateOrg', async (p: string, look: OrgLook) => {
    const s = storeFor(p)
    const cur = await s.readSettings()
    await s.saveSettings({ ...cur, orgName: look.orgName.trim(), orgColor: look.orgColor || cur.orgColor, orgIcon: look.orgIcon })
  })
  h('ws:trash', async (p: string) => trashWorkspace(p))
  h('ws:saveSettings', async (s: WorkspaceSettings) => {
    await need().saveSettings(s)
  })
  h('ws:reveal', async () => {
    await shell.openPath(need().root)
  })
  h('ws:shareCheck', async () => shareCheck(need().root, await workspaceRefs()))

  h('board:create', (title: string) => need().createBoard(title))
  // bij het openen van een bord: jij staat altijd in het team
  h('board:load', async (slug: string) => ensureMe(need(), await need().loadBoard(slug)))
  h('board:saveMeta', (meta: BoardMeta) => need().saveBoardMeta(meta))
  h('board:delete', (slug: string) => need().deleteBoard(slug))
  h('board:duplicate', (slug: string, withCards: boolean) => need().duplicateBoard(slug, withCards))
  h('board:rename', (slug: string, title: string, icon?: string) => need().renameBoard(slug, title, icon))
  h('board:reveal', async (slug: string) => {
    await shell.openPath(need().boardDir(slug))
  })
  h('board:export', async (slug: string) => {
    const data = await need().loadBoard(slug)
    const res = await dialog.showSaveDialog(win!, {
      title: 'Bord exporteren',
      defaultPath: `${slug}.md`,
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    })
    if (res.canceled || !res.filePath) return null
    await fs.writeFile(res.filePath, boardToMarkdown(data))
    return res.filePath
  })

  h('card:create', (board: string, card: Partial<Card>) => need().createCard(board, card))
  h('card:saveMany', (board: string, cards: Card[]) => need().saveCards(board, cards))
  h('card:delete', (board: string, id: string) => need().deleteCard(board, id))
  h('card:undelete', (board: string, card: Card, token: DeletedCard | null) => need().undeleteCard(board, card, token))

  h('att:add', (board: string, cardId: string, paths: string[]) => need().addAttachments(board, cardId, paths))
  h('att:addData', (board: string, cardId: string, name: string, data: ArrayBuffer) =>
    need().addAttachmentData(board, cardId, name, new Uint8Array(data))
  )
  h('att:open', async (board: string, cardId: string, name: string) => {
    const err = await shell.openPath(need().attachmentPath(board, cardId, name))
    if (err) throw new Error(err)
  })
  h('att:reveal', (board: string, cardId: string, name: string) => {
    shell.showItemInFolder(need().attachmentPath(board, cardId, name))
  })
  h('att:remove', (board: string, cardId: string, name: string) => need().removeAttachment(board, cardId, name))

  h('sprint:save', (board: string, sprint: Sprint) => need().saveSprint(board, sprint))
  h('sprint:delete', (board: string, slug: string) => need().deleteSprint(board, slug))
  h('event:save', (board: string, ev: BoardEvent) => need().saveEvent(board, ev))
  h('event:delete', (board: string, ev: BoardEvent) => need().deleteEvent(board, ev))


  h('app:focusWindow', (mode: FocusWindowMode) => setFocusWindow(mode))
  h('app:theme', (theme: string) => applyTitleBarTheme(theme))
  h('app:version', () => app.getVersion())
  h('app:checkUpdate', () => checkForUpdate())
  h('shell:openExternal', async (url: string) => {
    if (/^(https?|mailto|tel):/i.test(url)) await shell.openExternal(url)
  })
  // link naar een bestand op deze pc: documenten openen, al het andere alleen tonen in de verkenner
  h('shell:openFile', async (url: string) => {
    const a = localFileAction(url)
    if (a.kind === 'invalid') throw new Error('Geen geldige link naar een bestand op deze pc.')
    const st = await fs.stat(a.path).catch(() => null)
    if (!st) throw new Error(`Bestand niet gevonden: ${a.path}`)
    if (a.kind === 'open' && st.isFile()) {
      if (opensInChrome(a.path)) {
        const chrome = (await Promise.all(chromeCandidates().map(async (c) => ((await fs.stat(c).catch(() => null))?.isFile() ? c : null)))).find(Boolean)
        if (chrome) {
          // zonder shell: het pad gaat als één argument mee en kan niets anders starten
          spawn(chrome, [pathToFileURL(a.path).href + (a.page ? `#page=${a.page}` : '')], { detached: true, stdio: 'ignore' }).unref()
          return
        }
      }
      const err = await shell.openPath(a.path)
      if (err) throw new Error(err)
    } else shell.showItemInFolder(a.path)
  })
}

// ---------- venster ----------
async function createWindow(): Promise<void> {
  const cfg = await readConfig()
  const b = cfg.bounds
  win = new BrowserWindow({
    width: b?.width ?? 1400,
    height: b?.height ?? 900,
    x: b?.x,
    y: b?.y,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: 'Kanban MD',
    backgroundColor: '#16181d',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../../resources/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  if (b?.maximized) win.maximize()
  win.on('ready-to-show', () => {
    if (!startHidden) win?.show()
  })
  win.on('close', (e) => {
    if (!win) return
    // in de kleine focusstand de echte venstergrootte bewaren
    const bounds = focusMode === 'compact' && savedBounds ? savedBounds : win.getNormalBounds()
    void updateConfig((c) => (c.bounds = { ...bounds, maximized: win?.isMaximized() }))
    // sluiten = naar het systeemvak, zodat de sneltoets voor Snel vastleggen blijft werken
    // (moet synchroon beslist worden, anders sluit Windows het venster al)
    if (!quitting && currentPrefs()?.closeToTray) {
      e.preventDefault()
      win.hide()
      void readConfig().then(async (cfg) => {
        if (cfg.trayHintShown) return
        await updateConfig((c) => (c.trayHintShown = true))
        new Notification({
          title: 'Kanban MD draait op de achtergrond',
          body: 'Klik op het icoon rechtsonder (systeemvak) om terug te gaan, of druk op je sneltoets voor Snel vastleggen. Uitzetten kan bij Instellingen → Algemeen.'
        }).show()
      })
    }
  })
  guardNavigation(win.webContents, appUrl(process.env['ELECTRON_RENDERER_URL'], rendererIndex()), (url) => shell.openExternal(url))

  if (process.env['ELECTRON_RENDERER_URL']) await win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else await win.loadFile(rendererIndex())
}

function buildMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Bestand',
        submenu: [
          // herladen en ontwikkelaarstools alleen tijdens het ontwikkelen
          ...(app.isPackaged ? [] : ([{ role: 'reload', label: 'Herladen' }, { role: 'toggleDevTools', label: 'Ontwikkelaarstools' }] as const)),
          { label: 'Snel vastleggen…', click: () => void openCapture() },
          { type: 'separator' },
          { role: 'quit', label: 'Afsluiten' }
        ]
      },
      {
        label: 'Bewerken',
        submenu: [
          { role: 'cut', label: 'Knippen' },
          { role: 'copy', label: 'Kopiëren' },
          { role: 'paste', label: 'Plakken' },
          { role: 'selectAll', label: 'Alles selecteren' }
        ]
      },
      {
        label: 'Beeld',
        submenu: [
          { role: 'zoomIn', label: 'Inzoomen' },
          { role: 'zoomOut', label: 'Uitzoomen' },
          { role: 'resetZoom', label: 'Zoom herstellen' },
          { role: 'togglefullscreen', label: 'Volledig scherm' }
        ]
      }
    ])
  )
}

app.whenReady().then(async () => {
  protocol.handle('kanban', async (req) => {
    // kanban://ws/<relatief pad binnen werkruimte>, kanban://me/photos/<foto> = je eigen profielfoto op deze pc
    const url = new URL(req.url)
    if (url.host === 'me') {
      const abs = userPhotoPath(decodeURIComponent(url.pathname.replace(/^\//, '')))
      return abs ? net.fetch(pathToFileURL(abs).toString()) : new Response('Verboden', { status: 403 })
    }
    if (!store || url.host !== 'ws') return new Response('Niet gevonden', { status: 404 })
    const rel = decodeURIComponent(url.pathname.replace(/^\//, ''))
    const abs = store.resolveInside(rel)
    if (!abs) return new Response('Verboden', { status: 403 })
    return net.fetch(pathToFileURL(abs).toString())
  })
  registerIpc()
  registerBackgroundIpc({
    getWin: () => win,
    getStore: () => store,
    showMain,
    quit: () => {
      quitting = true
      app.quit()
    },
    rendererUrl: () =>
      process.env['ELECTRON_RENDERER_URL']
        ? { url: process.env['ELECTRON_RENDERER_URL'], hash: 'capture' }
        : { file: rendererIndex(), hash: 'capture' }
  })
  buildMenu()

  const fromEnv = process.env['KANBAN_WORKSPACE']
  if (fromEnv) await openWorkspace(fromEnv)
  else {
    const cfg = await readConfig()
    if (cfg.last) {
      try {
        await fs.access(cfg.last)
        await openWorkspace(cfg.last)
      } catch {
        /* laatste werkruimte bestaat niet meer */
      }
    }
  }
  await createWindow()
  // systeemvak + sneltoets (niet tijdens geautomatiseerde tests)
  if (!process.env['KANBAN_WORKSPACE']) {
    createTray()
    const res = await applyPrefs(await readPrefs())
    if (!res.ok) console.warn('Sneltoets niet geregistreerd:', res.error)
  }
})

app.on('before-quit', () => {
  quitting = true
})

app.on('will-quit', () => disposeBackground())

app.on('window-all-closed', async () => {
  await watcher?.stop()
  app.quit()
})

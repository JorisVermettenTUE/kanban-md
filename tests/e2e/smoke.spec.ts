import { test, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { pathToFileURL } from 'url'

let app: ElectronApplication
let page: Page
let ws: string
let userData: string

test.beforeAll(async () => {
  ws = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-'))
  userData = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-ud-'))
  // een bestaand profiel, zodat de vraag "Maak je profiel" de andere tests niet blokkeert
  await fs.writeFile(path.join(userData, 'config.json'), JSON.stringify({ recent: [], profile: { name: 'Tester', color: '#22c55e' } }))
  app = await electron.launch({
    args: [path.join(__dirname, '../..')],
    env: { ...process.env, KANBAN_WORKSPACE: ws, KANBAN_USER_DATA: userData }
  })
  page = await app.firstWindow()
  await page.waitForSelector('.column')
})

test.afterAll(async () => {
  await app?.close()
  await fs.rm(ws, { recursive: true, force: true })
  await fs.rm(userData, { recursive: true, force: true })
})

async function cardFiles(board: string): Promise<string[]> {
  return fs.readdir(path.join(ws, 'boards', board, 'cards'))
}

async function readCard(board: string, title: string): Promise<string> {
  for (const f of await cardFiles(board)) {
    const text = await fs.readFile(path.join(ws, 'boards', board, 'cards', f), 'utf8')
    if (text.includes(`title: ${title}`)) return text
  }
  throw new Error(`kaart ${title} niet gevonden op schijf`)
}

test('voorbeeldbord wordt getoond', async () => {
  await expect(page.locator('.h1')).toHaveText('Mijn eerste bord')
  await expect(page.locator('.column')).toHaveCount(4)
  await expect(page.locator('.card')).toHaveCount(4)
  await page.screenshot({ path: 'test-results/board.png' })
})

test('kaart toevoegen schrijft een Markdown-bestand', async () => {
  const first = page.locator('.column').first()
  await first.locator('.quick-add-btn').click()
  await first.locator('.quick-add-input').fill('E2E kaart')
  await first.locator('.quick-add-input').press('Enter')
  // één nieuwe kaart opent meteen het kaartscherm
  await expect(page.locator('.card-detail')).toBeVisible()
  await expect(page.locator('.title-input')).toHaveValue('E2E kaart')
  await page.screenshot({ path: 'test-results/nieuw.png' })
  await page.keyboard.press('Escape')
  await expect(page.locator('.card-detail')).toHaveCount(0)
  await expect(page.locator('.card', { hasText: 'E2E kaart' })).toBeVisible()
  await expect.poll(async () => (await readCard('mijn-eerste-bord', 'E2E kaart')).includes('column: todo')).toBe(true)
})

test('kaart slepen naar andere kolom past column aan', async () => {
  const card = page.locator('.card', { hasText: 'E2E kaart' })
  const target = page.locator('.column').nth(2).locator('.card-list')
  const inReview = async (): Promise<boolean> => (await readCard('mijn-eerste-bord', 'E2E kaart')).includes('column: review')
  // rustig slepen; bij een trage eerste start (bv. virusscanner) nog een keer proberen
  for (let attempt = 0; attempt < 3 && !(await inReview()); attempt++) {
    await expect(page.locator('.card-detail')).toHaveCount(0)
    const from = (await card.boundingBox())!
    const to = (await target.boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + from.width / 2 + 20, from.y + 20, { steps: 8 })
    await page.waitForTimeout(100)
    await page.mouse.move(to.x + to.width / 2, to.y + to.height - 10, { steps: 25 })
    await page.waitForTimeout(150)
    await page.mouse.up()
    await expect.poll(inReview, { timeout: 3000 }).toBe(true).catch(() => undefined)
    if (await page.locator('.card-detail').count()) await page.keyboard.press('Escape')
  }
  await expect.poll(inReview).toBe(true)
  await expect(page.locator('.column').nth(2).locator('.card', { hasText: 'E2E kaart' })).toBeVisible()
})

test('kaartdetail: beschrijving, label en opmerking worden opgeslagen', async () => {
  // vlak na het slepen (vorige test) kan een klik nog in de loslaat-animatie vallen: zo nodig opnieuw klikken
  await expect(async () => {
    if (!(await page.locator('.card-detail').count())) await page.locator('.card', { hasText: 'E2E kaart' }).click()
    await expect(page.locator('.card-detail')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 10_000 })
  await page.locator('.cm-content').click()
  await page.keyboard.type('Hallo **wereld**')
  await page.locator('.label.toggle', { hasText: 'Bug' }).click()
  await page.locator('textarea[placeholder^="Opmerking"]').fill('Eerste opmerking')
  await page.locator('textarea[placeholder^="Opmerking"]').press('Control+Enter')
  await page.screenshot({ path: 'test-results/detail.png' })
  await page.keyboard.press('Escape')
  await expect(page.locator('.card-detail')).toHaveCount(0)
  await expect
    .poll(async () => {
      const t = await readCard('mijn-eerste-bord', 'E2E kaart')
      return t.includes('Hallo **wereld**') && t.includes('- bug') && t.includes('## Opmerkingen') && t.includes('Eerste opmerking')
    })
    .toBe(true)
})

test('externe wijziging verschijnt live', async () => {
  const file = path.join(ws, 'boards', 'mijn-eerste-bord', 'cards', 'extern.md')
  await fs.writeFile(file, '---\ntitle: Van buitenaf\ncolumn: doing\n---\nGeschreven in een editor\n')
  await expect(page.locator('.card', { hasText: 'Van buitenaf' })).toBeVisible({ timeout: 10_000 })
})

test('sprints aanzetten toont Sprints-tab', async () => {
  await page.keyboard.press('Control+k')
  await page.locator('.palette-input').fill('sprints aanzetten')
  await page.keyboard.press('Enter')
  await expect(page.locator('.view-tab', { hasText: 'Sprints' })).toBeVisible()
  await page.locator('.view-tab', { hasText: 'Sprints' }).click()
  await page.locator('button', { hasText: 'Nieuwe sprint' }).click()
  await expect(page.locator('.modal-head', { hasText: 'Sprint' })).toBeVisible()
  await page.locator('.modal .btn.primary', { hasText: 'Opslaan' }).click()
  await expect(page.locator('.modal-head')).toHaveCount(0)
  await expect.poll(async () => (await fs.readdir(path.join(ws, 'boards', 'mijn-eerste-bord', 'sprints'))).length).toBe(1)
  await page.screenshot({ path: 'test-results/backlog.png' })
  for (const v of ['Lijst', 'Kalender']) {
    await page.locator('.view-tab', { hasText: v }).click()
    await page.screenshot({ path: `test-results/${v.toLowerCase()}.png` })
  }
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
})

test('pijltjestoetsen selecteren en verplaatsen kaarten', async () => {
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Escape') // selectie van eerder geopende kaart opheffen
  await expect(page.locator('.sortable-card.selected')).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.sortable-card.selected')).toHaveCount(1)
  const title = (await page.locator('.sortable-card.selected .card-title').textContent())!
  await page.keyboard.press('Shift+ArrowRight')
  await expect(page.locator('.column').nth(1).locator('.sortable-card.selected')).toHaveCount(1)
  await expect.poll(async () => (await readCard('mijn-eerste-bord', title)).includes('column: doing')).toBe(true)
})

test('verwijderen en ongedaan maken herstelt bijlagen', async () => {
  const title = (await page.locator('.sortable-card.selected .card-title').textContent())!
  const card = await readCard('mijn-eerste-bord', title)
  const id = /id: (\S+)/.exec(card)![1]
  const attDir = path.join(ws, 'boards', 'mijn-eerste-bord', 'attachments', id)
  await fs.mkdir(attDir, { recursive: true })
  await fs.writeFile(path.join(attDir, 'notitie.txt'), 'bewaar mij')
  // eerst annuleren met Escape: de kaart blijft staan
  await page.keyboard.press('Delete')
  await expect(page.locator('.modal.ask')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.modal.ask')).toHaveCount(0)
  await expect(page.locator('.card', { hasText: title })).toBeVisible()
  // dan echt verwijderen via de knop in de vraag
  await page.keyboard.press('Delete')
  await page.locator('.modal.ask .btn.danger').click()
  await expect(page.locator('.card', { hasText: title })).toHaveCount(0)
  await expect.poll(async () => fs.access(attDir).then(() => true, () => false)).toBe(false)
  await page.keyboard.press('Control+z')
  await expect(page.locator('.card', { hasText: title })).toBeVisible()
  await expect.poll(async () => fs.readFile(path.join(attDir, 'notitie.txt'), 'utf8').catch(() => '')).toBe('bewaar mij')
})

test('auto-archiveren verplaatst oude klaar-kaarten naar archive/', async () => {
  const dir = path.join(ws, 'boards', 'mijn-eerste-bord')
  const boardMd = path.join(dir, 'board.md')
  // eerst uit: de oude kaart blijft dan gewoon in Klaar staan
  const text = await fs.readFile(boardMd, 'utf8')
  await fs.writeFile(boardMd, text.replace('settings:\n', 'settings:\n  autoArchiveDays: 0\n'))
  await fs.writeFile(
    path.join(dir, 'cards', 'oud.md'),
    '---\nid: oudekaart\ntitle: Oude klus\ncolumn: done\nhistory:\n  - column: done\n    at: 2026-01-01T00:00:00.000Z\n---\n'
  )
  await expect(page.locator('.card', { hasText: 'Oude klus' })).toBeVisible({ timeout: 10_000 })
  // terug naar de standaard (7 dagen): de kaart gaat naar het archief
  await fs.writeFile(boardMd, text)
  await expect(page.locator('.card', { hasText: 'Oude klus' })).toHaveCount(0, { timeout: 10_000 })
  await expect.poll(async () => fs.access(path.join(dir, 'archive', 'oud.md')).then(() => true, () => false)).toBe(true)
})

test('organisatie: naam en kleur instellen', async () => {
  await page.locator('.org-current').click()
  await page.locator('.org-menu button', { hasText: 'Naam, kleur' }).click()
  const name = page.locator('.settings-body input[placeholder]').first()
  await name.fill('TU/e')
  await name.blur()
  await page.keyboard.press('Escape')
  await expect(page.locator('.org-name')).toHaveText('TU/e')
  await expect.poll(async () => (await fs.readFile(path.join(ws, 'workspace.md'), 'utf8')).includes('orgName: TU/e')).toBe(true)
  await page.locator('.org-current').click()
  await page.screenshot({ path: 'test-results/org.png' })
  await page.keyboard.press('Escape')
})

test('subtaken: duidelijk label en meeverplaatsen met hoofdtaak', async () => {
  const dir = path.join(ws, 'boards', 'mijn-eerste-bord', 'cards')
  await fs.writeFile(path.join(dir, 'ouder.md'), '---\nid: ouder1\ntitle: Hoofdtaak X\ncolumn: todo\norder: 1\n---\n')
  await fs.writeFile(path.join(dir, 'kind.md'), '---\nid: kind1\ntitle: Subtaak Y\ncolumn: todo\norder: 2\nparent: ouder1\n---\n')
  const parentCard = page.locator('.card', { hasText: 'Hoofdtaak X' }).first()
  await expect(parentCard.locator('.subtask-row', { hasText: 'Subtaak Y' })).toBeVisible({ timeout: 10_000 })
  const child = page.locator('.card[data-card-id="kind1"]')
  await expect(child.locator('.parent-chip')).toContainText('Hoofdtaak X')
  // hoofdtaak selecteren en naar volgende kolom
  await page.keyboard.press('Escape')
  await parentCard.locator('.card-title').click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+ArrowRight')
  await expect(child.locator('.parent-chip-col')).toHaveText('Bezig')
  await page.screenshot({ path: 'test-results/subtaken.png' })
  await page.locator('.toast button', { hasText: 'Ook naar "Bezig"' }).click()
  await expect.poll(async () => (await fs.readFile(path.join(dir, 'kind.md'), 'utf8')).includes('column: doing')).toBe(true)
  await expect(child.locator('.parent-chip-col')).toHaveCount(0)
})

test('bordmenu: rechtsklik, hernoemen, dupliceren en verwijderen', async () => {
  const link = page.locator('.board-link.has-menu', { hasText: 'Mijn eerste bord' })
  await link.click({ button: 'right' })
  await expect(page.locator('.context-menu')).toBeVisible()
  await page.screenshot({ path: 'test-results/bordmenu.png' })
  await page.locator('.context-menu button', { hasText: 'Hernoemen' }).click()
  const input = page.locator('.board-link.renaming input')
  await input.fill('Studie')
  await input.press('Enter')
  await expect(page.locator('.board-link.has-menu', { hasText: 'Studie' })).toBeVisible()
  await expect.poll(async () => (await fs.readFile(path.join(ws, 'boards', 'mijn-eerste-bord', 'board.md'), 'utf8')).includes('title: Studie')).toBe(true)

  // via de ⋯-knop dupliceren als leeg bord
  const studie = page.locator('.board-link.has-menu', { hasText: 'Studie' }).first()
  await studie.hover()
  await studie.locator('.board-more').click()
  await page.locator('.context-menu button', { hasText: 'leeg bord' }).click()
  const copy = page.locator('.board-link.has-menu', { hasText: 'Studie (kopie)' })
  await expect(copy).toBeVisible()
  await expect(page.locator('.h1')).toHaveText('Studie (kopie)')

  // kopie verwijderen met bevestiging
  await copy.click({ button: 'right' })
  await page.locator('.context-menu button', { hasText: 'Verwijderen…' }).click()
  await page.locator('.context-menu .danger-solid').click()
  await expect(copy).toHaveCount(0)
  await expect(page.locator('.h1')).toHaveText('Studie')
})

test('deadlines-tab: deadline aanmaken, afvinken, in kalender', async () => {
  await page.locator('.view-tab', { hasText: 'Deadlines' }).click()
  await page.locator('button', { hasText: 'Nieuwe deadline' }).first().click()
  await page.locator('.modal input[placeholder^="Bv. Inleveren"]').fill('Inleveren eindverslag')
  const d = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10)
  await page.locator('.modal input[type="date"]').first().fill(d)
  await page.locator('.modal input[type="time"]').fill('17:00')
  await page.locator('.modal .btn.primary', { hasText: 'Toevoegen' }).click()
  const item = page.locator('.dl-item', { hasText: 'Inleveren eindverslag' })
  await expect(item).toBeVisible()
  await expect(item).toContainText('over 3 dagen')
  await expect(page.locator('.view-tab', { hasText: 'Deadlines' }).locator('.tab-badge')).toBeVisible()
  await page.screenshot({ path: 'test-results/deadlines.png' })
  const dir = path.join(ws, 'boards', 'mijn-eerste-bord', 'events')
  await expect
    .poll(async () => {
      const files = await fs.readdir(dir).catch(() => [] as string[])
      const f = files.find((x) => x.includes('inleveren-eindverslag'))
      return f ? (await fs.readFile(path.join(dir, f), 'utf8')).includes('kind: deadline') : false
    })
    .toBe(true)
  // afvinken
  // standaard: kaartdeadlines uit, afgeronde zichtbaar
  await expect(page.locator('.dl-item.is-card')).toHaveCount(0)
  await item.locator('.dl-check').click()
  await expect(page.locator('.dl-group.done .dl-item', { hasText: 'Inleveren eindverslag' })).toBeVisible()
  // schakelaars: afgerond verbergen, kaartdeadlines tonen
  await page.locator('.deadlines-top .cal-toggle', { hasText: 'Afgerond' }).click()
  await expect(page.locator('.dl-group.done')).toHaveCount(0)
  await page.locator('.deadlines-top .cal-toggle', { hasText: 'Kaarten' }).click()
  await expect(page.locator('.dl-item.is-card').first()).toBeVisible()
  await page.screenshot({ path: 'test-results/deadlines-schakelaars.png' })
  await page.locator('.deadlines-top .cal-toggle', { hasText: 'Kaarten' }).click()
  await page.locator('.deadlines-top .cal-toggle', { hasText: 'Afgerond' }).click()
  await expect(page.locator('.dl-group.done .dl-item', { hasText: 'Inleveren eindverslag' })).toBeVisible()
  await page.locator('.view-tab', { hasText: 'Kalender' }).click()
  await expect(page.locator('.cal-event', { hasText: 'Inleveren eindverslag' })).toBeVisible()
  // beide soorten aan/uit te zetten
  await page.locator('.cal-toggle', { hasText: 'Deadlines' }).click()
  await expect(page.locator('.cal-event')).toHaveCount(0)
  await page.locator('.cal-toggle', { hasText: 'Kaarten' }).click()
  await expect(page.locator('.cal-card')).toHaveCount(0)
  await expect(page.locator('.cal-side')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/kalender-uit.png' })
  await page.locator('.cal-toggle', { hasText: 'Deadlines' }).click()
  await page.locator('.cal-toggle', { hasText: 'Kaarten' }).click()
  await expect(page.locator('.cal-event', { hasText: 'Inleveren eindverslag' })).toBeVisible()
  await expect(page.locator('.cal-side')).toBeVisible()
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
})

test('team-tab: teamlid toevoegen en kiezen bij toewijzen', async () => {
  await page.locator('.view-tab', { hasText: 'Team' }).click()
  await page.locator('button', { hasText: '＋ Teamlid' }).first().click()
  await page.locator('.modal input').first().fill('Sanne')
  await page.locator('.modal input[list="roles"]').fill('Ontwerper')
  await page.locator('.modal .btn.primary', { hasText: 'Toevoegen' }).click()
  await expect(page.locator('.member-card', { hasText: 'Sanne' })).toContainText('Ontwerper')
  await page.screenshot({ path: 'test-results/team.png' })
  await expect.poll(async () => (await fs.readFile(path.join(ws, 'boards', 'mijn-eerste-bord', 'board.md'), 'utf8')).includes('name: Sanne')).toBe(true)
  // in kaartscherm kiezen
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
  await page.locator('.card', { hasText: 'Hoofdtaak X' }).first().locator('.card-title').click()
  await page.locator('.detail-side .assignee-opt', { hasText: 'Sanne' }).click()
  await expect.poll(async () => (await readCard('mijn-eerste-bord', 'Hoofdtaak X')).includes('assignee: Sanne')).toBe(true)
  await page.keyboard.press('Escape')
})

test('kaartmenu: rechtsklik en ⋯ (verplaatsen, prioriteit, verwijderen)', async () => {
  const card = page.locator('.sortable-card', { hasText: 'Van buitenaf' })
  await card.click({ button: 'right' })
  const menu = page.locator('.card-menu')
  await expect(menu).toBeVisible()
  await page.screenshot({ path: 'test-results/kaartmenu.png' })
  await menu.locator('.menu-chip', { hasText: 'Review' }).click()
  await expect(menu).toHaveCount(0)
  await expect.poll(async () => (await fs.readFile(path.join(ws, 'boards', 'mijn-eerste-bord', 'cards', 'extern.md'), 'utf8')).includes('column: review')).toBe(true)
  // via ⋯-knop prioriteit zetten
  await card.hover()
  await card.locator('.card-more').click()
  await menu.locator('.seg-grid button', { hasText: 'Urgent' }).click()
  await expect.poll(async () => (await fs.readFile(path.join(ws, 'boards', 'mijn-eerste-bord', 'cards', 'extern.md'), 'utf8')).includes('priority: urgent')).toBe(true)
  // Ctrl+klik zet de kaart op Mijn dag (zonder te openen), nog eens haalt hem eraf
  const file = path.join(ws, 'boards', 'mijn-eerste-bord', 'cards', 'extern.md')
  await card.click({ modifiers: ['Control'] })
  await expect(page.locator('.card-detail')).toHaveCount(0)
  // planning per persoon (nog geen naam ingesteld: sleutel '')
  await expect.poll(async () => /planned:\n\s+.*: '?\d{4}-/.test(await fs.readFile(file, 'utf8'))).toBe(true)
  await expect(card.locator('.badge', { hasText: '☀️' })).toBeVisible()
  await card.click({ modifiers: ['Control'] })
  await expect.poll(async () => (await fs.readFile(file, 'utf8')).includes('planned:')).toBe(false)
  // verwijderen met bevestiging
  await card.click({ button: 'right' })
  await menu.locator('button', { hasText: 'Verwijderen…' }).click()
  await menu.locator('.danger-solid').click()
  await expect(page.locator('.sortable-card', { hasText: 'Van buitenaf' })).toHaveCount(0)
})

test('licht/donker-schakelaar', async () => {
  const before = await page.evaluate(() => document.documentElement.dataset.theme)
  await page.locator('.theme-toggle').click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).not.toBe(before)
  await expect.poll(async () => (await fs.readFile(path.join(ws, 'workspace.md'), 'utf8')).includes(`theme: ${before === 'dark' ? 'light' : 'dark'}`)).toBe(true)
  // Windows-titelbalk kleurt mee
  const other = before === 'dark' ? 'light' : 'dark'
  await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe(other)
  await page.keyboard.press('Control+Shift+L')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe(before)
  await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe(before)
})

test('focusmodus: losse timer zonder kaart, geen meldingen', async () => {
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Escape')
  await page.keyboard.press('f')
  const overlay = page.locator('.focus-overlay')
  await expect(overlay).toBeVisible()
  // geen kaart, geen checklist
  await expect(overlay.locator('.card, .focus-checklist, input[type="checkbox"]')).toHaveCount(0)
  await overlay.locator('.chip', { hasText: '15 min' }).click()
  await overlay.locator('.btn.primary', { hasText: 'Start focus' }).click()
  await expect(overlay.locator('.focus-time')).toContainText(/1[45]:/)
  await expect(page.locator('.toasts .toast')).toHaveCount(0)
  // pauzeren en hervatten
  await overlay.locator('.btn', { hasText: 'Pauzeren' }).click()
  await expect(overlay.locator('.focus-time')).toContainText('Gepauzeerd')
  const frozen = await overlay.locator('.focus-time .mono').textContent()
  await page.waitForTimeout(2200)
  await expect(overlay.locator('.focus-time .mono')).toHaveText(frozen!)
  await overlay.locator('.btn', { hasText: 'Hervatten' }).click()
  await expect(overlay.locator('.focus-time')).toContainText('Focus')
  await page.screenshot({ path: 'test-results/focus.png' })
  // klein zwevend widget met alleen de timer, in een eigen venster naast de app
  const widgetOpened = app.waitForEvent('window')
  await overlay.locator('.btn', { hasText: 'Klein venster' }).click()
  const widget = await widgetOpened
  await expect(widget.locator('.focus-compact-time')).toBeVisible()
  await expect(overlay).toHaveCount(0)
  // het hoofdvenster blijft gewoon groot en bruikbaar; het widget is klein en blijft bovenop
  const wins = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((w) => ({ width: w.getBounds().width, top: w.isAlwaysOnTop(), full: w.isFullScreen() }))
  )
  expect(wins.filter((w) => w.width < 400 && w.top)).toHaveLength(1)
  expect(wins.filter((w) => w.width > 700 && !w.top && !w.full)).toHaveLength(1)
  await expect(page.locator('.focus-mini')).toHaveCount(0)
  await widget.screenshot({ path: 'test-results/focus-klein.png' })
  // pauzeren in het widget = pauzeren in de app
  await widget.locator('.icon-btn[title^="Pauzeren"]').click()
  await expect(widget.locator('.focus-compact-row .muted')).toHaveText('Gepauzeerd')
  await widget.locator('.icon-btn[title^="Hervatten"]').click()
  await expect(widget.locator('.focus-compact-row .muted')).toHaveText('Focus')
  // terug naar groot: widget dicht, focusscherm open
  await widget.locator('.icon-btn', { hasText: '⤢' }).click()
  await expect(overlay).toBeVisible()
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  // sluiten: timer loopt door als klein blokje
  await page.keyboard.press('Escape')
  await expect(overlay).toHaveCount(0)
  const mini = page.locator('.focus-mini')
  await expect(mini).toBeVisible()
  // na sluiten: niet schermvullend en niet meer bovenop
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return [w.isFullScreen(), w.isAlwaysOnTop()].join() }))
    .toBe('false,false')
  await mini.locator('.btn.danger').click()
  await expect(mini).toHaveCount(0)
  // Timer-knop (telt op) naast de minuten
  await page.keyboard.press('f')
  await overlay.locator('.chip', { hasText: 'Timer' }).click()
  await overlay.locator('.btn.primary', { hasText: 'Start timer' }).click()
  await page.waitForTimeout(1500)
  await expect(overlay.locator('.focus-time .mono')).toHaveText(/00:0[1-3]/)
  await page.screenshot({ path: 'test-results/focus-timer.png' })
  await overlay.locator('.btn', { hasText: 'Stoppen' }).click()
  await page.keyboard.press('Escape')
})

test('Mijn dag: dag plannen (vanuit het bord, eerder, nieuwe taak, afvinken)', async () => {
  const wsFile = path.join(ws, 'workspace.md')
  const wsText = await fs.readFile(wsFile, 'utf8')
  await fs.writeFile(wsFile, wsText.replace(/^---\n/, '---\nuserName: Tester\n'))
  const d = new Date()
  const iso = (x: Date): string => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  const today = iso(d)
  const yesterday = iso(new Date(d.getTime() - 864e5))
  const cards = path.join(ws, 'boards', 'mijn-eerste-bord', 'cards')
  await fs.writeFile(path.join(cards, 'mijndag.md'), `---\nid: mijndag1\ntitle: Vandaag inleveren\ncolumn: todo\nassignee: Tester\ndue: ${today}\npriority: urgent\n---\n`)
  await fs.writeFile(path.join(cards, 'gisteren.md'), `---\nid: gisteren1\ntitle: Van gisteren\ncolumn: todo\nplanned: ${yesterday}\n---\n`)
  const file = (f: string): Promise<string> => fs.readFile(path.join(cards, f), 'utf8')

  // vanuit het bord op Mijn dag zetten: Ctrl + klik
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
  const boardCard = page.locator('.card', { hasText: 'Vandaag inleveren' })
  await expect(boardCard).toBeVisible({ timeout: 10_000 })
  await boardCard.click({ modifiers: ['Control'] })
  await expect.poll(async () => new RegExp(`planned:\\n\\s+Tester: '?${today}`).test(await file('mijndag.md'))).toBe(true)
  await page.locator('.myday-link:not(.focus-link)').click()
  const view = page.locator('.myday-view.planner')
  await expect(view).toBeVisible()
  // alleen het plan: geen suggesties of agenda meer
  await expect(view.locator('.suggest-group, .planner-side')).toHaveCount(0)
  const planRow = view.locator('.plan-row', { hasText: 'Vandaag inleveren' })
  await expect(planRow).toBeVisible()
  // invoer staat bovenaan, met het bord waar de taak komt
  const dest = view.locator('.plan-dest')
  // (het bord heet inmiddels "Studie", zie de test van het bordmenu)
  await expect(dest).toContainText('Studie')
  await dest.click()
  await expect(view.locator('.plan-dest-picker .chip.on')).toHaveText(/^Studie$/)
  await view.locator('.plan-dest-picker .chip', { hasText: /^Studie$/ }).click()
  await expect(view.locator('.plan-dest-picker')).toHaveCount(0)
  // taak van een eerdere dag → naar vandaag
  await view.locator('.earlier .btn', { hasText: 'Naar vandaag' }).click()
  await expect(view.locator('.plan-row', { hasText: 'Van gisteren' })).toBeVisible()
  // nieuwe taak direct voor vandaag
  await view.locator('.plan-add input').fill('Mail beantwoorden')
  await view.locator('.plan-add input').press('Enter')
  await expect(view.locator('.plan-row', { hasText: 'Mail beantwoorden' })).toBeVisible({ timeout: 10_000 })
  await expect(view.locator('.plan-row')).toHaveCount(3)
  // afvinken en weer openen
  await planRow.locator('.plan-check').click()
  await expect(planRow).toHaveClass(/done/)
  await expect(view.locator('.plan-progress')).toContainText('1/3')
  await expect.poll(async () => (await file('mijndag.md')).includes('column: done')).toBe(true)
  await page.screenshot({ path: 'test-results/mijndag.png' })
  await planRow.locator('.plan-check').click()
  await expect.poll(async () => (await file('mijndag.md')).includes('column: todo')).toBe(true)
  // van het plan halen
  await planRow.locator('.icon-btn', { hasText: '✕' }).click()
  await expect(planRow).toHaveCount(0)
  await expect.poll(async () => (await file('mijndag.md')).includes('planned:')).toBe(false)
  await page.keyboard.press('m')
  await expect(view).toHaveCount(0)
})

test('Snel vastleggen: mini-venster maakt een kaart', async () => {
  const [capture] = await Promise.all([
    app.waitForEvent('window'),
    app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu()!.items[0].submenu!.items.find((i) => i.label.startsWith('Snel'))!
      file.click()
    })
  ])
  await capture.waitForSelector('.capture-input')
  // kolomkeuze: lijstje in het thema, Escape sluit alleen het lijstje (niet het venster)
  const colSelect = capture.locator('.capture-head select').last()
  await colSelect.click()
  await expect.poll(() => colSelect.evaluate((el) => el.matches(':open'))).toBe(true)
  await capture.waitForTimeout(200)
  await capture.screenshot({ path: 'test-results/snel-vastleggen-kolom.png' })
  await capture.keyboard.press('Escape')
  await expect.poll(() => colSelect.evaluate((el) => el.matches(':open'))).toBe(false)
  await expect(capture.locator('.capture-input')).toBeVisible()
  await capture.locator('.capture-input').fill('Vastgelegd vanuit overal !hoog morgen')
  await capture.screenshot({ path: 'test-results/snel-vastleggen.png' })
  await capture.locator('.capture-input').press('Enter')
  await expect
    .poll(async () => {
      for (const f of await fs.readdir(path.join(ws, 'boards', 'mijn-eerste-bord', 'cards'))) {
        const t = await fs.readFile(path.join(ws, 'boards', 'mijn-eerste-bord', 'cards', f), 'utf8')
        if (t.includes('title: Vastgelegd vanuit overal')) return t.includes('priority: high') && t.includes('due:')
      }
      return false
    })
    .toBe(true)
  // hoofdvenster ververst vanzelf
  await expect(page.locator('.card', { hasText: 'Vastgelegd vanuit overal' })).toBeVisible({ timeout: 10_000 })
})

test('Sprints-tab: overzicht ingeklapt, plannen door te slepen', async () => {
  await page.locator('.view-tab', { hasText: 'Sprints' }).click()
  await expect(page.locator('.backlog-view')).toBeVisible()
  // standaard geen kaartenlijsten
  await expect(page.locator('.backlog-row')).toHaveCount(0)
  const unplanned = page.locator('.sprint.backlog')
  await unplanned.locator('.sprint-toggle').click()
  const row = unplanned.locator('.backlog-row').first()
  await expect(row).toBeVisible()
  const title = (await row.locator('.title-cell').textContent())!
  const sprint = page.locator('.sprint.planned').first()
  await row.dragTo(sprint)
  await expect(sprint.locator('.sprint-summary')).toBeVisible()
  await expect.poll(async () => (await readCard('mijn-eerste-bord', title)).includes('sprint: ')).toBe(true)
  await page.screenshot({ path: 'test-results/sprints-overzicht.png' })
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
})

test('team-tab: andere contacten met telefoon, niet toewijsbaar', async () => {
  await page.locator('.view-tab', { hasText: 'Team' }).click()
  await page.locator('button', { hasText: '＋ Contact' }).click()
  await page.locator('.modal input').first().fill('Dr. de Vries')
  await page.locator('.modal input[list="roles"]').fill('Begeleider')
  await page.locator('.modal input[type="tel"]').fill('040 247 1234')
  await page.locator('.modal textarea').fill('Spreekuur op donderdag')
  await page.locator('.modal .btn.primary', { hasText: 'Toevoegen' }).click()
  const row = page.locator('.contact-row', { hasText: 'Dr. de Vries' })
  await expect(row).toContainText('040 247 1234')
  await expect(row).toContainText('Spreekuur op donderdag')
  await page.screenshot({ path: 'test-results/team-contacten.png' })
  await expect
    .poll(async () => {
      const t = await fs.readFile(path.join(ws, 'boards', 'mijn-eerste-bord', 'board.md'), 'utf8')
      return t.includes('contacts:') && t.includes('phone: 040 247 1234')
    })
    .toBe(true)
  // contact verschijnt niet bij toewijzen
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
  await page.locator('.card .card-title').first().click()
  await expect(page.locator('.detail-side .assignee-opt', { hasText: 'Sanne' })).toBeVisible()
  await expect(page.locator('.detail-side .assignee-opt', { hasText: 'de Vries' })).toHaveCount(0)
  await page.keyboard.press('Escape')
})

test('afspraak koppelen aan een contact vanuit de Team-tab', async () => {
  await page.locator('.view-tab', { hasText: 'Team' }).click()
  const row = page.locator('.contact-row', { hasText: 'Dr. de Vries' })
  await row.locator('button', { hasText: 'Afspraak plannen' }).click()
  await expect(page.locator('.modal input[placeholder^="Bv. Inleveren"]')).toHaveValue('Afspraak met Dr. de Vries')
  await expect(page.locator('.modal .people-picker .assignee-opt.on', { hasText: 'Dr. de Vries' })).toBeVisible()
  // ook een teamlid erbij
  await page.locator('.modal .people-picker .assignee-opt', { hasText: 'Sanne' }).click()
  await page.locator('.modal .btn.primary', { hasText: 'Toevoegen' }).click()
  await expect(row.locator('.person-event', { hasText: 'Afspraak met Dr. de Vries' })).toBeVisible()
  await expect(page.locator('.member-card', { hasText: 'Sanne' }).locator('.person-event', { hasText: 'Afspraak met Dr. de Vries' })).toBeVisible()
  await page.screenshot({ path: 'test-results/afspraak-contact.png' })
  await expect
    .poll(async () => {
      const dir = path.join(ws, 'boards', 'mijn-eerste-bord', 'events')
      for (const f of await fs.readdir(dir)) {
        const t = await fs.readFile(path.join(dir, f), 'utf8')
        if (t.includes('Afspraak met Dr. de Vries')) return t.includes('people:') && t.includes('Dr. de Vries') && t.includes('Sanne') && t.includes('kind: meeting')
      }
      return false
    })
    .toBe(true)
  // zichtbaar in de Deadlines-tab
  await page.locator('.view-tab', { hasText: 'Deadlines' }).click()
  await expect(page.locator('.dl-item', { hasText: 'Afspraak met Dr. de Vries' }).locator('.people-chip', { hasText: 'Sanne' })).toBeVisible()
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
})

test('filters als dropdowns', async () => {
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
  await page.locator('.toolbar .btn', { hasText: 'Filter' }).click()
  const prio = page.locator('.fdrop', { hasText: 'Prioriteit' })
  await prio.locator('.fdrop-btn').click()
  await prio.locator('.fdrop-item', { hasText: 'Urgent' }).locator('input').check()
  // dropdown blijft open tijdens aanvinken, knop toont het aantal
  await expect(prio.locator('.fdrop-menu')).toBeVisible()
  await expect(prio.locator('.fdrop-btn')).toContainText('Prioriteit · 1')
  await page.screenshot({ path: 'test-results/filters.png' })
  await page.keyboard.press('Escape')
  await expect(prio.locator('.fdrop-menu')).toHaveCount(0)
  // alleen urgente kaarten zichtbaar
  const cards = page.locator('.board .card')
  const n = await cards.count()
  for (let k = 0; k < n; k++) await expect(cards.nth(k)).toHaveClass(/prio-urgent/)
  // geen opgeslagen filters meer
  await expect(page.locator('.fdrop', { hasText: 'Opgeslagen' })).toHaveCount(0)
  // ook zoektekst en indeling worden gewist
  await page.locator('#search-input').fill('kaart')
  const lanes = page.locator('.fdrop', { hasText: 'Indeling' })
  await lanes.locator('.fdrop-btn').click()
  await lanes.locator('.fdrop-item', { hasText: 'Rij per persoon' }).locator('input').check()
  await page.keyboard.press('Escape')
  await expect(page.locator('.lanes')).toBeVisible()
  const clear = page.locator('.filter-bar .btn', { hasText: 'Alles wissen' })
  await clear.click()
  await expect(prio.locator('.fdrop-btn')).not.toHaveClass(/on/)
  await expect(page.locator('#search-input')).toHaveValue('')
  await expect(page.locator('.lanes')).toHaveCount(0)
  await expect(clear).toBeDisabled()
})

test('zoeken en filters per tab: alleen waar het zin heeft', async () => {
  const tab = (name: string) => page.locator('.view-tab', { hasText: name })
  const search = page.locator('#search-input')
  const filterBtn = page.locator('.toolbar .btn', { hasText: 'Filter' })
  // Lijst: zoeken + filters, maar geen "Indeling" (dat is alleen voor het bord)
  await tab('Lijst').click()
  await expect(search).toBeVisible()
  if (!(await page.locator('.filter-bar').isVisible())) await filterBtn.click()
  await expect(page.locator('.fdrop', { hasText: 'Labels' })).toBeVisible()
  await expect(page.locator('.fdrop', { hasText: 'Indeling' })).toHaveCount(0)
  // Team: alleen zoeken (op personen)
  await tab('Team').click()
  await expect(search).toHaveAttribute('placeholder', /Zoek persoon/)
  await expect(filterBtn).toHaveCount(0)
  await expect(page.locator('.filter-bar')).toHaveCount(0)
  await search.fill('zzz-niemand')
  await expect(page.locator('.member-card')).toHaveCount(0)
  await expect(page.locator('.contact-row')).toHaveCount(0)
  // Deadlines: alleen zoeken; de zoektekst van Team gaat niet mee
  await tab('Deadlines').click()
  await expect(search).toHaveValue('')
  await expect(search).toHaveAttribute('placeholder', /Zoek deadline/)
  await expect(filterBtn).toHaveCount(0)
  // Statistiek-tab bestaat niet meer
  await expect(tab('Statistiek')).toHaveCount(0)
  await tab('Bord').click()
  await expect(search).toBeVisible()
})

test('gedeelde organisatie: schakelaar, 👥 en eigen instellingen per pc', async () => {
  const wsFile = path.join(ws, 'workspace.md')
  await page.keyboard.press('Control+,')
  await page.locator('.settings-nav .board-link', { hasText: 'Algemeen' }).click()
  const toggle = page.locator('.share-section .switch')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect.poll(async () => (await fs.readFile(wsFile, 'utf8')).includes('shared: true')).toBe(true)
  // persoonlijke instellingen staan niet meer in de gedeelde map
  await expect.poll(async () => /userName|theme:/.test(await fs.readFile(wsFile, 'utf8'))).toBe(false)
  // de testmap staat niet in OneDrive: waarschuwing
  await expect(page.locator('.share-help .share-warn', { hasText: 'OneDrive' })).toBeVisible()
  await page.screenshot({ path: 'test-results/gedeeld.png' })
  await page.keyboard.press('Escape')
  await expect(page.locator('.org-current .org-shared')).toBeVisible()

  // je eigen instellingen staan op deze pc
  const cfgFile = path.join(userData, 'config.json')
  expect(Object.keys(JSON.parse(await fs.readFile(cfgFile, 'utf8')).personal ?? {})).toHaveLength(1)

  // weer uitzetten: alles terug in workspace.md
  await page.keyboard.press('Control+,')
  await page.locator('.settings-nav .board-link', { hasText: 'Algemeen' }).click()
  await page.locator('.share-section .switch').click()
  await expect.poll(async () => (await fs.readFile(wsFile, 'utf8')).includes('userName: Tester')).toBe(true)
  expect(await fs.readFile(wsFile, 'utf8')).not.toContain('shared')
  await page.keyboard.press('Escape')
  await expect(page.locator('.org-current .org-shared')).toHaveCount(0)
})

test('team: jij staat er altijd in (bovenaan, niet te verwijderen) en je profiel geldt overal', async () => {
  await page.locator('.view-tab', { hasText: 'Team' }).click()
  const me = page.locator('.member-card.is-me')
  await expect(me).toContainText('Tester')
  await expect(me.locator('.tag', { hasText: 'ik' })).toBeVisible()
  await expect(page.locator('.member-card').first()).toHaveClass(/is-me/)
  // bewerken = je profiel, zonder "Uit team halen"
  await me.locator('.icon-btn', { hasText: '✎' }).click()
  const modal = page.locator('.modal', { hasText: 'Je profiel' })
  await expect(modal).toBeVisible()
  await expect(modal.locator('button', { hasText: 'Uit team halen' })).toHaveCount(0)
  await modal.locator('label', { hasText: 'Rol' }).locator('input').fill('Projectleider')
  await modal.locator('.btn.primary').click()
  await expect(me).toContainText('Projectleider')
  await page.screenshot({ path: 'test-results/team-ik.png' })
  // in het profiel (op deze pc) en op elk bord bijgewerkt
  await expect.poll(async () => JSON.parse(await fs.readFile(path.join(userData, 'config.json'), 'utf8')).profile.role).toBe('Projectleider')
  for (const slug of await fs.readdir(path.join(ws, 'boards'))) {
    await expect.poll(async () => (await fs.readFile(path.join(ws, 'boards', slug, 'board.md'), 'utf8')).includes('role: Projectleider')).toBe(true)
  }
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
})

test('profiel eenmalig aanmaken (nieuwe pc)', async () => {
  // geen profiel en geen naam in de werkruimte: niets om over te nemen
  const cfgFile = path.join(userData, 'config.json')
  const cfg = JSON.parse(await fs.readFile(cfgFile, 'utf8'))
  delete cfg.profile
  await fs.writeFile(cfgFile, JSON.stringify(cfg))
  const wsFile = path.join(ws, 'workspace.md')
  await fs.writeFile(wsFile, (await fs.readFile(wsFile, 'utf8')).replace(/^userName:.*\r?\n/m, ''))
  await page.reload()
  const prompt = page.locator('.profile-prompt')
  await expect(prompt).toBeVisible({ timeout: 10_000 })
  await page.screenshot({ path: 'test-results/profiel-aanmaken.png' })
  await prompt.locator('input.input').first().fill('Sanne')
  await prompt.locator('.btn.primary').click()
  await expect(prompt).toHaveCount(0)
  await expect.poll(async () => JSON.parse(await fs.readFile(cfgFile, 'utf8')).profile?.name).toBe('Sanne')
  await page.locator('.view-tab', { hasText: 'Team' }).click()
  await expect(page.locator('.member-card.is-me')).toContainText('Sanne')
})

test('nieuw bord opent op de Bord-tab, ook als je op Team stond', async () => {
  await page.locator('.view-tab', { hasText: 'Team' }).click()
  await expect(page.locator('.view-tab.active', { hasText: 'Team' })).toBeVisible()
  await page.locator('.board-link.add').click()
  await page.locator('.sidebar .inline-input').fill('Vers bord')
  await page.locator('.sidebar .inline-input').press('Enter')
  await expect(page.locator('.h1')).toHaveText('Vers bord')
  await expect(page.locator('.view-tab.active', { hasText: 'Bord' })).toBeVisible()
  await expect(page.locator('.column').first()).toBeVisible()
})

test('startscherm: zelfde licht/donker als de app en profiel bewerken', async () => {
  // thema expliciet anders dan het systeem, zodat het niet toevallig klopt
  const system = await page.evaluate(() => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  for (let i = 0; i < 2 && (await page.evaluate(() => document.documentElement.dataset.theme)) === system; i++) {
    await page.locator('.theme-toggle').click()
  }
  const theme = await page.evaluate(() => document.documentElement.dataset.theme)
  expect(theme).not.toBe(system)
  await page.locator('.board-link', { hasText: 'Startscherm' }).click()
  await expect(page.locator('.welcome')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme)
  await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe(theme)
  // ook na opnieuw starten van het venster (zonder organisatie)
  await page.reload()
  await expect(page.locator('.welcome')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme)

  // profiel bewerken op het startscherm
  const me = page.locator('.welcome .me-chip')
  await expect(me).toContainText('Sanne')
  await me.click()
  const modal = page.locator('.profile-prompt')
  await expect(modal).toContainText('Je profiel')
  await modal.locator('label', { hasText: 'Rol' }).locator('input').fill('Docent')
  await modal.locator('.btn.primary').click()
  await expect(modal).toHaveCount(0)
  await expect(me).toContainText('Docent')
  await page.screenshot({ path: 'test-results/startscherm.png' })
  await expect.poll(async () => JSON.parse(await fs.readFile(path.join(userData, 'config.json'), 'utf8')).profile.role).toBe('Docent')
})

test('één knop: lege map wordt een nieuwe organisatie, bestaande map wordt geopend', async () => {
  await expect(page.locator('.welcome')).toBeVisible()
  const add = page.locator('.welcome button', { hasText: 'Organisatie toevoegen' })
  await expect(add).toHaveCount(1)
  // lege map: nieuwe organisatie, meteen naam en kleur kiezen
  const fresh = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-nieuw-'))
  try {
    await pickDir(fresh)
    await add.click()
    await expect(page.locator('.settings')).toBeVisible()
    await expect(page.locator('.toast', { hasText: 'Nieuwe organisatie' })).toBeVisible()
    await expect.poll(() => fs.stat(path.join(fresh, 'workspace.md')).then(() => true, () => false)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.locator('.settings')).toHaveCount(0)

    // bestaande organisatie (via de knop in de organisatiewisselaar): gewoon openen, geen instellingen
    await pickDir(ws)
    await page.locator('.board-link', { hasText: 'Startscherm' }).click()
    await add.click()
    await expect(page.locator('.column').first()).toBeVisible()
    await expect(page.locator('.settings')).toHaveCount(0)
  } finally {
    await fs.rm(fresh, { recursive: true, force: true }).catch(() => undefined)
  }
})

/** Volgende mapkeuze (Organisatie toevoegen) geeft deze map, zonder venster. */
const pickDir = (dir: string): Promise<void> =>
  app.evaluate(({ dialog }, d) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [d] })) as typeof dialog.showOpenDialog
  }, dir)

async function toWelcome(): Promise<void> {
  if (await page.locator('.welcome').count()) return
  await page.locator('.board-link', { hasText: 'Startscherm' }).click()
  await expect(page.locator('.welcome')).toBeVisible()
}

test('profielfoto: kiezen, overal zichtbaar en weer weghalen', async () => {
  await toWelcome()
  // een "foto" van 300x200: wordt vierkant bijgesneden en verkleind
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 300
    c.height = 200
    const x = c.getContext('2d')!
    x.fillStyle = '#e33'
    x.fillRect(0, 0, 300, 200)
    x.fillStyle = '#33e'
    x.fillRect(100, 50, 100, 100)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page.locator('.welcome .me-chip').click()
  const modal = page.locator('.profile-prompt')
  await modal.locator('input[type=file]').setInputFiles({ name: 'ik.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(modal.locator('.photo-circle img')).toHaveAttribute('src', /^data:image\/jpeg/)
  await page.screenshot({ path: 'test-results/profielfoto-kiezen.png' })
  await modal.locator('.btn.primary').click()
  await expect(modal).toHaveCount(0)

  // opgeslagen op deze pc en zichtbaar op het startscherm (via kanban://me)
  const cfgFile = path.join(userData, 'config.json')
  await expect.poll(async () => JSON.parse(await fs.readFile(cfgFile, 'utf8')).profile.photo ?? '').toMatch(/^photos\/sanne-[0-9a-f]{8}\.jpg$/)
  const photo: string = JSON.parse(await fs.readFile(cfgFile, 'utf8')).profile.photo
  await fs.access(path.join(userData, photo))
  const chipImg = page.locator('.welcome .me-chip .avatar img')
  await expect(chipImg).toHaveAttribute('src', `kanban://me/${photo}`)
  await expect.poll(() => chipImg.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(256)
  await page.screenshot({ path: 'test-results/startscherm-foto.png' })

  // in de organisatie: foto gekopieerd naar photos/ en bij jou in het team
  await page.locator('.org-row-main').filter({ hasText: path.basename(ws) }).first().click()
  await expect(page.locator('.column').first()).toBeVisible()
  await page.locator('.view-tab', { hasText: 'Team' }).click()
  await expect(page.locator('.member-card.is-me .avatar img')).toBeVisible()
  await expect.poll(() => fs.access(path.join(ws, photo)).then(() => true, () => false)).toBe(true)
  await expect.poll(async () => (await fs.readFile(path.join(ws, 'boards', 'mijn-eerste-bord', 'board.md'), 'utf8')).includes(`photo: ${photo}`)).toBe(true)

  // weghalen via je profiel in de Team-tab: overal weg, ook de bestanden
  await page.locator('.member-card.is-me .icon-btn', { hasText: '✎' }).click()
  const editor = page.locator('.modal', { hasText: 'Je profiel' })
  await editor.locator('button', { hasText: 'Weghalen' }).click()
  await editor.locator('.btn.primary').click()
  await expect(page.locator('.member-card.is-me .avatar img')).toHaveCount(0)
  await expect.poll(async () => JSON.parse(await fs.readFile(cfgFile, 'utf8')).profile.photo).toBeUndefined()
  await expect.poll(() => fs.access(path.join(userData, photo)).then(() => true, () => false)).toBe(false)
  await expect.poll(() => fs.access(path.join(ws, photo)).then(() => true, () => false)).toBe(false)
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
})

test('startscherm: organisatie bewerken en verwijderen', async () => {
  const extra = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-extra-'))
  try {
    await toWelcome()
    await pickDir(extra)
    await page.locator('.welcome button', { hasText: 'Organisatie toevoegen' }).click()
    await expect(page.locator('.settings')).toBeVisible()
    await page.keyboard.press('Escape')
    await toWelcome()
    const row = page.locator('.org-row', { hasText: path.basename(extra) })
    await expect(row).toBeVisible()

    // bewerken: naam en icoon, zonder de organisatie te openen
    await row.locator('.icon-btn', { hasText: '✎' }).click()
    const edit = page.locator('.org-edit')
    await edit.locator('input').first().fill('Testclub')
    await edit.locator('.swatch.icon', { hasText: '🚀' }).click()
    await edit.locator('.btn.primary').click()
    await expect(edit).toHaveCount(0)
    const club = page.locator('.org-row', { hasText: 'Testclub' })
    await expect(club).toContainText('🚀')
    await expect.poll(async () => (await fs.readFile(path.join(extra, 'workspace.md'), 'utf8')).includes('orgName: Testclub')).toBe(true)

    // verwijderen weigert als er ook andere bestanden in de map staan
    await fs.writeFile(path.join(extra, 'notities.txt'), 'van mij')
    await club.locator('.icon-btn', { hasText: '🗑' }).click()
    const del = page.locator('.org-delete')
    await del.locator('.choice', { hasText: 'Helemaal verwijderen' }).click()
    await page.screenshot({ path: 'test-results/organisatie-verwijderen.png' })
    await del.locator('.btn.danger-solid').click()
    await expect(del).toContainText('notities.txt')
    await fs.access(extra)

    // zonder die bestanden: naar de Prullenbak (in de test nagebootst) en weg uit de lijst
    await fs.rm(path.join(extra, 'notities.txt'))
    await app.evaluate(({ shell }) => {
      const g = globalThis as unknown as { trashed: string[] }
      g.trashed = []
      shell.trashItem = async (p: string) => {
        g.trashed.push(p)
      }
    })
    await del.locator('.btn.danger-solid').click()
    await expect(del).toHaveCount(0)
    await expect(club).toHaveCount(0)
    expect(await app.evaluate(() => (globalThis as unknown as { trashed: string[] }).trashed)).toEqual([path.resolve(extra)])
    await expect(page.locator('.toast', { hasText: 'Prullenbak' })).toBeVisible()
  } finally {
    await fs.rm(extra, { recursive: true, force: true }).catch(() => undefined)
  }
  // terug naar de gewone organisatie
  await page.locator('.org-row-main').filter({ hasText: path.basename(ws) }).first().click()
  await expect(page.locator('.column').first()).toBeVisible()
})

test('dropdowns volgen het thema (geen wit Windows-lijstje)', async () => {
  // de keuzelijst in het kaartvenster is die voor de sprint: sprints aan op dit bord
  if (!(await page.locator('.view-tab', { hasText: 'Sprints' }).count())) {
    await page.keyboard.press('Control+k')
    await page.locator('.palette-input').fill('sprints aanzetten')
    await page.keyboard.press('Enter')
    await expect(page.locator('.view-tab', { hasText: 'Sprints' })).toBeVisible()
    await page.locator('.view-tab', { hasText: 'Bord' }).click()
  }
  // nieuwe kaart opent meteen het kaartscherm (het huidige bord kan leeg zijn)
  const first = page.locator('.column').first()
  await first.locator('.quick-add-btn').click()
  await first.locator('.quick-add-input').fill('Dropdown-test')
  await first.locator('.quick-add-input').press('Enter')
  const detail = page.locator('.card-detail')
  await expect(detail).toBeVisible()
  const select = detail.locator('select').first()
  expect(await select.evaluate((el) => getComputedStyle(el).appearance)).toBe('base-select')
  for (const theme of ['dark', 'light']) {
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== theme) {
      await page.keyboard.press('Control+Shift+L')
      await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme)
    }
    await select.click()
    await expect.poll(() => select.evaluate((el) => el.matches(':open'))).toBe(true)
    // het lijstje heeft de achtergrond van de app, niet die van Windows
    const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-elev').trim())
    const pickerBg = await select.evaluate((el) => getComputedStyle(el, '::picker(select)').backgroundColor)
    expect(pickerBg).toBe(bg === '#ffffff' ? 'rgb(255, 255, 255)' : 'rgb(30, 33, 40)')
    await page.waitForTimeout(200)
    await page.screenshot({ path: `test-results/dropdown-${theme}.png` })
    await page.keyboard.press('Escape')
    await expect.poll(() => select.evaluate((el) => el.matches(':open'))).toBe(false)
    // Escape sluit eerst alleen het lijstje, niet de kaart
    await expect(detail).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await expect(detail).toHaveCount(0)
})

test('kaartvenster: deadline kiezen met snelkeuzes', async () => {
  const first = page.locator('.column').first()
  await first.locator('.quick-add-btn').click()
  await first.locator('.quick-add-input').fill('Deadline-snelkeuze')
  await first.locator('.quick-add-input').press('Enter')
  const detail = page.locator('.card-detail')
  await expect(detail).toBeVisible()
  const presets = detail.locator('.due-presets .chip')
  await expect(presets).toHaveText(['Vandaag', 'Morgen', 'Over 1 week'])
  const iso = (n: number): string => {
    const d = new Date()
    d.setDate(d.getDate() + n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  await presets.filter({ hasText: 'Morgen' }).click()
  await expect(presets.filter({ hasText: 'Morgen' })).toHaveClass(/\bon\b/)
  await expect(detail.locator('input[type=date]')).toHaveValue(iso(1))
  await page.screenshot({ path: 'test-results/deadline-snelkeuzes.png' })
  const file = async (): Promise<string> => {
    for (const slug of await fs.readdir(path.join(ws, 'boards'))) {
      const dir = path.join(ws, 'boards', slug, 'cards')
      for (const f of await fs.readdir(dir).catch(() => [] as string[])) {
        const t = await fs.readFile(path.join(dir, f), 'utf8')
        if (t.includes('title: Deadline-snelkeuze')) return t
      }
    }
    return ''
  }
  await expect.poll(async () => (await file()).includes(`due: ${iso(1)}`)).toBe(true)
  // andere snelkeuze vervangt de datum
  await presets.filter({ hasText: 'Over 1 week' }).click()
  await expect(detail.locator('input[type=date]')).toHaveValue(iso(7))
  await expect(presets.filter({ hasText: 'Morgen' })).not.toHaveClass(/\bon\b/)
  await expect.poll(async () => (await file()).includes(`due: ${iso(7)}`)).toBe(true)
  // wissen naast de snelkeuzes
  await detail.locator('.due-presets .chip', { hasText: 'wissen' }).click()
  await expect(detail.locator('input[type=date]')).toHaveValue('')
  await expect(detail.locator('.due-presets .chip', { hasText: 'wissen' })).toHaveCount(0)
  await expect.poll(async () => (await file()).includes('due:')).toBe(false)
  await page.keyboard.press('Escape')
  await expect(detail).toHaveCount(0)
})

test('bestand op de beschrijving loslaten: alleen een bijlage, de tekst komt niet in de beschrijving', async () => {
  const first = page.locator('.column').first()
  await first.locator('.quick-add-btn').click()
  await first.locator('.quick-add-input').fill('Bestand loslaten')
  await first.locator('.quick-add-input').press('Enter')
  const detail = page.locator('.card-detail')
  await expect(detail.locator('.cm-content')).toBeVisible()
  const drop = (dt: 'file' | 'text'): Promise<void> =>
    page.evaluate((kind) => {
      const el = document.querySelector('.card-detail .cm-content')!
      const r = el.getBoundingClientRect()
      const data = new DataTransfer()
      if (kind === 'file') data.items.add(new File(['INHOUD VAN HET BESTAND'], 'notitie.txt', { type: 'text/plain' }))
      else data.setData('text/plain', 'gesleepte tekst')
      const at = { dataTransfer: data, bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 10 }
      el.dispatchEvent(new DragEvent('dragover', at))
      el.dispatchEvent(new DragEvent('drop', at))
    }, dt)
  const file = async (): Promise<{ text: string; dir: string } | null> => {
    for (const slug of await fs.readdir(path.join(ws, 'boards'))) {
      const dir = path.join(ws, 'boards', slug, 'cards')
      for (const f of await fs.readdir(dir).catch(() => [] as string[])) {
        const text = await fs.readFile(path.join(dir, f), 'utf8')
        if (text.includes('title: Bestand loslaten')) return { text, dir: path.join(ws, 'boards', slug) }
      }
    }
    return null
  }

  await drop('file')
  await expect(detail).toContainText('notitie.txt')
  await expect.poll(async () => (await file())?.text.includes('notitie.txt')).toBe(true)
  const { text, dir } = (await file())!
  const id = /id: (\S+)/.exec(text)![1]
  expect(await fs.readFile(path.join(dir, 'attachments', id, 'notitie.txt'), 'utf8')).toBe('INHOUD VAN HET BESTAND')
  await page.waitForTimeout(500)
  await expect(detail.locator('.cm-content')).not.toContainText('INHOUD VAN HET BESTAND')
  expect((await file())!.text).not.toContain('INHOUD VAN HET BESTAND')

  // tekst slepen naar de beschrijving werkt nog gewoon
  await drop('text')
  await expect(detail.locator('.cm-content')).toContainText('gesleepte tekst')
  await page.keyboard.press('Escape')
  await expect(detail).toHaveCount(0)
})

test('het venster blijft in de app: geen andere pagina via een link of een losgelaten bestand', async () => {
  // een bestand boven het bord slepen en loslaten: geen drop toegestaan, de browser doet er niets mee
  const r = await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.items.add(new File(['<h1>x</h1>'], 'x.html', { type: 'text/html' }))
    const col = document.querySelector('.column')!
    const over = new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })
    col.dispatchEvent(over)
    const drop = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })
    col.dispatchEvent(drop)
    return { over: over.defaultPrevented, effect: dt.dropEffect, drop: drop.defaultPrevented }
  })
  expect(r).toEqual({ over: true, effect: 'none', drop: true })

  // naar een bestand op schijf navigeren (zoals een losgelaten of gelinkt .html-bestand) wordt tegengehouden
  const vreemd = path.join(ws, 'vreemd.html')
  await fs.writeFile(vreemd, '<h1 id="vreemd">Vreemde pagina</h1>')
  const mainWindow = async (): Promise<{ url: string; vreemd: boolean; columns: number }> =>
    app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#capture'))!
      const dom = await w.webContents.executeJavaScript("({ vreemd: !!document.getElementById('vreemd'), columns: document.querySelectorAll('.column').length })")
      return { url: w.webContents.getURL(), ...dom }
    })
  const before = await mainWindow()
  await page.evaluate((u) => {
    window.location.href = u
  }, pathToFileURL(vreemd).href)
  await page.waitForTimeout(1000)
  const after = await mainWindow()
  expect(after.url).toBe(before.url)
  expect(after.vreemd).toBe(false)
  expect(after.columns).toBe(before.columns)
  // Playwright wacht nog op de tegengehouden navigatie: opnieuw laden zodat eventuele volgende tests gewoon werken
  await page.reload()
  await expect(page.locator('.column').first()).toBeVisible()
})

test('veel organisaties: allemaal in de wisselaar en de knoppen eronder blijven bereikbaar', async () => {
  const cfgFile = path.join(userData, 'config.json')
  const extra: string[] = []
  for (let i = 0; i < 20; i++) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-org-'))
    await fs.writeFile(path.join(dir, 'workspace.md'), `---\norgName: Extra ${i}\n---\n`)
    extra.push(dir)
  }
  const cfg = JSON.parse(await fs.readFile(cfgFile, 'utf8'))
  const before = cfg.recent
  await fs.writeFile(cfgFile, JSON.stringify({ ...cfg, recent: [...before, ...extra] }))
  try {
    await page.locator('.org-current').click()
    const menu = page.locator('.org-menu')
    // (organisaties waarvan de map weg is, toont de wisselaar niet; daarom alleen de nieuwe tellen)
    await expect(menu.locator('.org-item').filter({ hasText: 'Extra ' })).toHaveCount(20)
    const viewport = await page.evaluate(() => window.innerHeight)
    // de knoppen onder de lijst staan in beeld
    const add = menu.locator('button', { hasText: 'Organisatie toevoegen' })
    const box = (await add.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(viewport)
    // niet platgedrukt: de knop is even hoog als zijn tekst nodig heeft
    expect(await add.evaluate((b) => b.scrollHeight <= b.clientHeight)).toBe(true)
    // en de laatste organisatie is te bereiken door de lijst te scrollen
    const last = menu.locator('.org-item', { hasText: 'Extra 19' })
    await last.scrollIntoViewIfNeeded()
    const lastBox = (await last.boundingBox())!
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(viewport)
    await page.screenshot({ path: 'test-results/veel-organisaties.png' })
    await page.keyboard.press('Escape')
    await page.mouse.click(5, viewport - 5)
  } finally {
    const now = JSON.parse(await fs.readFile(cfgFile, 'utf8'))
    await fs.writeFile(cfgFile, JSON.stringify({ ...now, recent: now.recent.filter((r: string) => !extra.includes(r)) }))
    for (const d of extra) await fs.rm(d, { recursive: true, force: true })
  }
})

test('beschrijving: typen met pauzes verliest niets, en tekst van buitenaf overschrijft je typwerk niet', async () => {
  await expect(page.locator('.modal')).toHaveCount(0)
  const first = page.locator('.column').first()
  await first.locator('.quick-add-btn').click()
  await first.locator('.quick-add-input').fill('Typtest')
  await first.locator('.quick-add-input').press('Enter')
  await expect(page.locator('.card-detail')).toBeVisible()
  const ed = page.locator('.card-detail .cm-content')
  await ed.click()
  // midden in een woord en net na een spatie even stoppen (langer dan het automatisch opslaan)
  await page.keyboard.type('Dit is een wer', { delay: 30 })
  await page.waitForTimeout(1200)
  await page.keyboard.type('kje ', { delay: 30 })
  await page.waitForTimeout(1200)
  await page.keyboard.type('voor', { delay: 30 })
  await expect(ed).toHaveText('Dit is een werkje voor')
  // het kaartbestand zoeken, op welk bord we ook staan
  const findFile = async (): Promise<string | undefined> => {
    for (const b of await fs.readdir(path.join(ws, 'boards'))) {
      const dir = path.join(ws, 'boards', b, 'cards')
      for (const f of await fs.readdir(dir).catch(() => [] as string[])) {
        if ((await fs.readFile(path.join(dir, f), 'utf8')).includes('title: Typtest')) return path.join(dir, f)
      }
    }
    return undefined
  }
  await expect.poll(async () => { const f = await findFile(); return f ? fs.readFile(f, 'utf8') : '' }).toContain('Dit is een werkje voor')
  // iemand anders past het bestand aan terwijl jij nog in de beschrijving staat: jouw tekst blijft staan
  const file = (await findFile())!
  const text = await fs.readFile(file, 'utf8')
  await fs.writeFile(file, text.replace('Dit is een werkje voor', 'Van buitenaf'))
  await page.waitForTimeout(1500)
  await expect(ed).toHaveText('Dit is een werkje voor')
  await page.keyboard.press('Escape')
  await expect(page.locator('.card-detail')).toHaveCount(0)
})

test('na opnieuw installeren: map met organisaties kiezen voegt ze allemaal toe; volle map zonder organisatie wordt geweigerd', async () => {
  const cfgFile = path.join(userData, 'config.json')
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-opslag-'))
  const orgs = ['Alfa organisatie', 'Beta organisatie'].map((n) => path.join(parent, n))
  try {
    for (const [i, dir] of orgs.entries()) {
      await fs.mkdir(dir, { recursive: true })
      await fs.writeFile(path.join(dir, 'workspace.md'), `---\norgName: ${i ? 'Beta' : 'Alfa'} organisatie\n---\n`)
    }
    await toWelcome()
    const add = page.locator('.welcome button', { hasText: 'Organisatie toevoegen' })
    // een map met andere bestanden maar zonder organisatie: niet stilletjes een organisatie maken
    await fs.writeFile(path.join(parent, 'notities.txt'), 'x')
    const vol = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-vol-'))
    await fs.writeFile(path.join(vol, 'notities.txt'), 'x')
    await pickDir(vol)
    await add.click()
    await expect(page.locator('.toast', { hasText: 'andere bestanden' })).toBeVisible()
    await expect.poll(() => fs.stat(path.join(vol, 'workspace.md')).then(() => true, () => false)).toBe(false)
    await fs.rm(vol, { recursive: true, force: true })
    // de map waar de organisaties in staan: allebei toegevoegd, de eerste geopend
    await pickDir(parent)
    await add.click()
    await expect(page.locator('.toast', { hasText: '2 organisaties toegevoegd' })).toBeVisible()
    await expect(page.locator('.org-current')).toContainText('Alfa organisatie')
    const recent: string[] = JSON.parse(await fs.readFile(cfgFile, 'utf8')).recent
    for (const dir of orgs) expect(recent.some((r) => r.toLowerCase() === dir.toLowerCase())).toBe(true)
    // er is geen organisatie in de bovenliggende map zelf gemaakt
    await expect(fs.stat(path.join(parent, 'workspace.md'))).rejects.toThrow()
  } finally {
    // terug naar de testorganisatie en de lijst opruimen
    await pickDir(ws)
    await toWelcome()
    await page.locator('.welcome button', { hasText: 'Organisatie toevoegen' }).click()
    await expect(page.locator('.column').first()).toBeVisible()
    const now = JSON.parse(await fs.readFile(cfgFile, 'utf8'))
    await fs.writeFile(cfgFile, JSON.stringify({ ...now, recent: now.recent.filter((r: string) => !orgs.some((o) => o.toLowerCase() === r.toLowerCase())) }))
    await fs.rm(parent, { recursive: true, force: true })
  }
})

test('agenda: kalender met deadlines en afspraken van alle borden, kaartdeadlines per bord aan te zetten', async () => {
  const d = new Date(Date.now() + 3 * 864e5)
  const soon = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  for (const [slug, title] of [['agenda-een', 'Agenda een'], ['agenda-twee', 'Agenda twee']]) {
    await fs.mkdir(path.join(ws, 'boards', slug, 'cards'), { recursive: true })
    await fs.mkdir(path.join(ws, 'boards', slug, 'events'), { recursive: true })
    await fs.writeFile(path.join(ws, 'boards', slug, 'board.md'), `---\ntitle: ${title}\n---\n`)
  }
  await fs.writeFile(path.join(ws, 'boards', 'agenda-een', 'events', 'tentamen.md'), `---\nid: tent1\ntitle: Tentamen statica\ndate: ${soon}\nkind: deadline\n---\n`)
  await fs.writeFile(path.join(ws, 'boards', 'agenda-twee', 'events', 'overleg.md'), `---\nid: overl1\ntitle: Overleg begeleider\ndate: ${soon}\ntime: '14:00'\nkind: meeting\n---\n`)
  await fs.writeFile(path.join(ws, 'boards', 'agenda-twee', 'cards', 'verslag.md'), `---\nid: versl1\ntitle: Verslag inleveren\ncolumn: todo\ndue: ${soon}\n---\n`)
  await expect(page.locator('.board-link.has-menu', { hasText: 'Agenda twee' })).toBeVisible({ timeout: 10_000 })

  await page.locator('.agenda-link').click()
  const view = page.locator('.agenda-view')
  await expect(view.locator('.cal-grid')).toBeVisible()
  // deadlines en afspraken van alle borden staan er altijd, de kaartdeadline pas als je dat bord aanzet
  await expect(view.locator('.cal-event', { hasText: 'Tentamen statica' })).toBeVisible({ timeout: 10_000 })
  await expect(view.locator('.cal-event', { hasText: 'Overleg begeleider' })).toContainText('14:00')
  await expect(view.locator('.cal-card', { hasText: 'Verslag inleveren' })).toHaveCount(0)
  const drop = view.locator('.fdrop', { hasText: 'Kaartdeadlines' })
  await drop.locator('.fdrop-btn').click()
  await drop.locator('.fdrop-item', { hasText: 'Agenda twee' }).locator('input').check()
  await expect(view.locator('.cal-card', { hasText: 'Verslag inleveren' })).toBeVisible()
  await expect(drop.locator('.fdrop-btn')).toContainText('1 van')
  await page.keyboard.press('Escape')
  await page.screenshot({ path: 'test-results/agenda.png' })
  // afspraken uitzetten en weer aan
  await view.locator('.switch', { hasText: 'Deadlines & afspraken' }).click()
  await expect(view.locator('.cal-event')).toHaveCount(0)
  await view.locator('.switch', { hasText: 'Deadlines & afspraken' }).click()
  // klikken opent de kaart op zijn eigen bord
  await view.locator('.cal-card', { hasText: 'Verslag inleveren' }).click()
  await expect(page.locator('.card-detail .title-input')).toHaveValue('Verslag inleveren')
  await page.keyboard.press('Escape')
  await expect(page.locator('.h1')).toHaveText('Agenda twee')
})

test('borden slepen in de zijbalk: volgorde blijft bewaard', async () => {
  const names = async (): Promise<string[]> => page.locator('.board-link.has-menu .board-title').allTextContents()
  // eerst beide borden in de zijbalk (de lijst wordt na het openen van een ander bord opnieuw ingelezen)
  await expect.poll(async () => {
    const n = await names()
    return n.includes('Agenda een') && n.indexOf('Agenda een') < n.indexOf('Agenda twee')
  }).toBe(true)
  // "Agenda twee" boven "Agenda een" slepen
  const target = page.locator('.board-link.has-menu', { hasText: 'Agenda een' })
  const box = (await target.boundingBox())!
  await page.locator('.board-link.has-menu', { hasText: 'Agenda twee' }).dragTo(target, { targetPosition: { x: 20, y: 3 } })
  await expect.poll(async () => (await names()).indexOf('Agenda twee') < (await names()).indexOf('Agenda een')).toBe(true)
  expect(box.height).toBeGreaterThan(0)
  const order: string[] = JSON.parse(await fs.readFile(path.join(ws, 'boards', '.order.json'), 'utf8'))
  expect(order.indexOf('agenda-twee')).toBeLessThan(order.indexOf('agenda-een'))
  // ook na opnieuw inlezen (bv. na herstarten)
  await page.locator('.board-link.has-menu', { hasText: 'Agenda een' }).click()
  await page.reload()
  await page.waitForSelector('.sidebar')
  await expect.poll(async () => (await names()).indexOf('Agenda twee') < (await names()).indexOf('Agenda een')).toBe(true)
  await page.locator('.board-link.has-menu').first().click()
})

import { test, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'

let app: ElectronApplication
let page: Page
let ws: string
let userData: string

test.beforeAll(async () => {
  ws = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-'))
  userData = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-ud-'))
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
  await first.locator('.quick-add textarea').fill('E2E kaart')
  await first.locator('.quick-add textarea').press('Enter')
  await first.locator('.quick-add textarea').press('Escape')
  await expect(page.locator('.card', { hasText: 'E2E kaart' })).toBeVisible()
  await expect.poll(async () => (await readCard('mijn-eerste-bord', 'E2E kaart')).includes('column: todo')).toBe(true)
})

test('kaart slepen naar andere kolom past column aan', async () => {
  const card = page.locator('.card', { hasText: 'E2E kaart' })
  const target = page.locator('.column').nth(2).locator('.card-list')
  const from = (await card.boundingBox())!
  const to = (await target.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 20, from.y + 20, { steps: 5 })
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 10, { steps: 20 })
  await page.mouse.up()
  await expect.poll(async () => (await readCard('mijn-eerste-bord', 'E2E kaart')).includes('column: review')).toBe(true)
  await expect(page.locator('.column').nth(2).locator('.card', { hasText: 'E2E kaart' })).toBeVisible()
})

test('kaartdetail: beschrijving, label en opmerking worden opgeslagen', async () => {
  await page.locator('.card', { hasText: 'E2E kaart' }).click()
  await expect(page.locator('.card-detail')).toBeVisible()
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

test('sprints aanzetten toont backlog', async () => {
  await page.keyboard.press('Control+k')
  await page.locator('.palette-input').fill('sprints aanzetten')
  await page.keyboard.press('Enter')
  await expect(page.locator('.view-tab', { hasText: 'Backlog' })).toBeVisible()
  await page.locator('.view-tab', { hasText: 'Backlog' }).click()
  await page.locator('button', { hasText: 'Nieuwe sprint' }).click()
  await expect(page.locator('.modal-head', { hasText: 'Sprint' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.modal-head')).toHaveCount(0)
  await expect.poll(async () => (await fs.readdir(path.join(ws, 'boards', 'mijn-eerste-bord', 'sprints'))).length).toBe(1)
  await page.screenshot({ path: 'test-results/backlog.png' })
  for (const v of ['Lijst', 'Kalender', 'Statistiek']) {
    await page.locator('.view-tab', { hasText: v }).click()
    await page.screenshot({ path: `test-results/${v.toLowerCase()}.png` })
  }
  await page.locator('.view-tab', { hasText: 'Bord' }).click()
})

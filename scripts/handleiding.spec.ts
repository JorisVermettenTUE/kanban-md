// Maakt de screenshots voor HANDLEIDING.md opnieuw (docs/handleiding/*.png).
// Gebruik: npm run docs:screenshots   (bouwt eerst de app)
import { test, expect, _electron as electron } from '@playwright/test'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { plusDays } from '../src/shared/util'

const OUT = path.join(__dirname, '../docs/handleiding')

test('screenshots voor de handleiding', async () => {
  const ws = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-docs-'))
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-docs-ud-'))
  await fs.writeFile(path.join(userData, 'config.json'), JSON.stringify({ recent: [], profile: { name: 'Sam', color: '#a855f7' } }))
  const app = await electron.launch({
    args: [path.join(__dirname, '..')],
    env: { ...process.env, KANBAN_WORKSPACE: ws, KANBAN_USER_DATA: userData }
  })
  try {
    const page = await app.firstWindow()
    // altijd 1850 × 1025 pixels, ook bij Windows-schaal 125% of 150%
    await app.evaluate(({ BrowserWindow, screen }) => {
      const s = screen.getPrimaryDisplay().scaleFactor
      BrowserWindow.getAllWindows()[0].setContentSize(Math.round(1850 / s), Math.round(1025 / s))
    })
    await page.waitForSelector('.column')

    // organisatie "Werk" en een paar voorbeeldkaarten
    await page.evaluate(
      async ({ ws, d }) => {
        const api = (window as any).api
        await api.workspace.updateOrg(ws, { orgName: 'Werk', orgColor: '#5b6cff', orgIcon: '💼' })
        const b = 'mijn-eerste-bord'
        await api.cards.create(b, { title: 'Presentatie voorbereiden', column: 'todo', labels: ['feature'], priority: 'medium', due: d.week, assignee: 'Sam' })
        await api.cards.create(b, { title: 'Mail naar begeleider', column: 'todo', labels: [], priority: 'urgent', due: d.today, assignee: 'Sam' })
        await api.cards.create(b, {
          title: 'Verslag hoofdstuk 2 schrijven',
          column: 'doing',
          labels: ['docs'],
          priority: 'high',
          due: d.three,
          assignee: 'Sam',
          body: 'Eerste versie klaar vóór het overleg.\n\n- [x] Opzet\n- [x] Bronnen verzamelen\n- [ ] Resultaten\n- [ ] Conclusie\n'
        })
        await api.cards.create(b, { title: 'Feedback verwerken', column: 'review', labels: ['verbetering'], assignee: 'Sam' })
      },
      { ws, d: { today: plusDays(0), three: plusDays(3), week: plusDays(7) } }
    )
    await page.reload()
    await page.waitForSelector('.card >> text=Feedback verwerken')
    await page.mouse.move(5, 1000)
    await page.waitForTimeout(400)

    // 3. instellingen van de organisatie
    await page.keyboard.press('Control+,')
    await page.locator('.board-link', { hasText: 'Algemeen' }).click()
    // geen echte (tijdelijke) map van deze pc in beeld
    await page.evaluate(() => document.querySelectorAll('code.path').forEach((e) => (e.textContent = 'C:\\Users\\Sam\\Documents\\Kanban\\Werk')))
    await page.mouse.move(5, 5)
    await page.waitForTimeout(300)
    await page.screenshot({ path: path.join(OUT, '3-organisatie.png') })
    await page.keyboard.press('Escape')

    // 4. het bord
    await expect(page.locator('.modal')).toHaveCount(0)
    await page.mouse.move(5, 5)
    await page.waitForTimeout(300)
    await page.screenshot({ path: path.join(OUT, '4-bord.png') })

    // 5. een geopende kaart
    await page.locator('.card', { hasText: 'Verslag hoofdstuk 2' }).click()
    await expect(page.locator('.card-detail')).toBeVisible()
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(OUT, '5-kaart.png') })
    await page.keyboard.press('Escape')
    await expect(page.locator('.card-detail')).toHaveCount(0)

    // 6. Mijn dag: twee kaarten erop met Ctrl + klik
    for (const t of ['Mail naar begeleider', 'Verslag hoofdstuk 2']) {
      await page.locator('.card', { hasText: t }).click({ modifiers: ['Control'] })
      await page.waitForTimeout(200)
    }
    await page.locator('.myday-link:not(.focus-link)').click()
    await page.waitForSelector('.myday-view.planner')
    // meldingen onderin weg, zodat het scherm rustig is
    await page.evaluate(() => (window as any).__store?.setState?.({ toasts: [] }))
    await page.locator('.toast').first().waitFor({ state: 'detached', timeout: 15_000 }).catch(() => undefined)
    await expect(page.locator('.toast')).toHaveCount(0, { timeout: 15_000 })
    await page.mouse.move(5, 5)
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(OUT, '6-mijn-dag.png') })
  } finally {
    await app.close()
    await fs.rm(ws, { recursive: true, force: true })
    await fs.rm(userData, { recursive: true, force: true })
  }
})

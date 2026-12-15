import { test, expect, _electron as electron } from '@playwright/test'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'

const monthName = (offset: number): string => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth() + offset, 1).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })
}

test('kalender en agenda: vegen (scrollen) schuift een hele maand', async () => {
  const ws = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-veeg-'))
  const ud = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-ud-'))
  await fs.writeFile(path.join(ud, 'config.json'), JSON.stringify({ recent: [], profile: { name: 'T', color: '#22c55e' } }))
  const d = new Date()
  const next = new Date(d.getFullYear(), d.getMonth() + 1, 10)
  const iso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-10`
  const app = await electron.launch({ args: [path.join(__dirname, '../..')], env: { ...process.env, KANBAN_WORKSPACE: ws, KANBAN_USER_DATA: ud } })
  const page = await app.firstWindow()
  await page.waitForSelector('.column')
  await fs.mkdir(path.join(ws, 'boards', 'mijn-eerste-bord', 'events'), { recursive: true })
  await fs.writeFile(path.join(ws, 'boards', 'mijn-eerste-bord', 'events', 'later.md'), `---\nid: lat1\ntitle: Deadline volgende maand\ndate: ${iso}\nkind: deadline\n---\n`)

  const swipe = async (dy: number): Promise<void> => {
    // een veeg op een trackpad: een reeks kleine stapjes kort na elkaar
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, dy / 8)
    await page.waitForTimeout(350)
  }
  for (const open of [async () => page.locator('.view-tab', { hasText: 'Kalender' }).click(), async () => page.locator('.agenda-link').click()]) {
    await open()
    const h2 = page.locator('.month-cal .cal-head h2')
    await expect(h2).toContainText(monthName(0))
    await page.locator('.cal-swipe').hover()
    // één veeg omlaag = precies één maand verder, ook bij een lange veeg
    await swipe(400)
    await expect(h2).toContainText(monthName(1))
    await expect(page.locator('.cal-event', { hasText: 'Deadline volgende maand' })).toBeVisible()
    await swipe(1200)
    await expect(h2).toContainText(monthName(2))
    // omhoog = terug
    await swipe(-400)
    await swipe(-400)
    await expect(h2).toContainText(monthName(0))
    await page.screenshot({ path: 'test-results/kalender-vegen.png' })
    // knoppen werken nog steeds
    await page.locator('.month-cal button[title^="Volgende maand"]').click()
    await expect(h2).toContainText(monthName(1))
    await page.locator('.month-cal button', { hasText: 'Vandaag' }).click()
    await expect(h2).toContainText(monthName(0))
  }
  await app.close()
  for (const x of [ws, ud]) await fs.rm(x, { recursive: true, force: true })
})

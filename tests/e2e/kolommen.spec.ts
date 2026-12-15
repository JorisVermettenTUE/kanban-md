import { test, expect, _electron as electron } from '@playwright/test'
import { promises as fs } from 'fs'
import os from 'os'
import path from 'path'

test('kolom links en rechts invoegen', async () => {
  const ws = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-kol-'))
  const ud = await fs.mkdtemp(path.join(os.tmpdir(), 'kanban-e2e-ud-'))
  await fs.writeFile(path.join(ud, 'config.json'), JSON.stringify({ recent: [], profile: { name: 'T', color: '#22c55e' } }))
  const app = await electron.launch({ args: [path.join(__dirname, '../..')], env: { ...process.env, KANBAN_WORKSPACE: ws, KANBAN_USER_DATA: ud } })
  const page = await app.firstWindow()
  await page.waitForSelector('.column')
  const names = async (): Promise<string> => (await page.locator('.column .col-name').allTextContents()).join(',')
  const before = await names()
  const first = page.locator('.column').first()
  await first.locator('.column-head .menu-btn, .column-head button[title="Kolommenu"]').first().click()
  await page.locator('button', { hasText: 'Kolom links invoegen' }).click()

  await expect(page.locator(':focus')).toHaveValue('Nieuwe kolom')
  await page.keyboard.type('Ideeën')
  await page.keyboard.press('Enter')
  await expect.poll(names).toBe('Ideeën,' + before)
  const second = page.locator('.column').nth(1)
  await second.locator('.column-head button[title="Kolommenu"]').first().click()
  await page.locator('button', { hasText: 'Kolom rechts invoegen' }).click()
  await page.keyboard.type('Wachten')
  await page.keyboard.press('Enter')
  const parts = before.split(',')
  await expect.poll(names).toBe(['Ideeën', parts[0], 'Wachten', ...parts.slice(1)].join(','))


  await app.close()
  for (const d of [ws, ud]) await fs.rm(d, { recursive: true, force: true })
})

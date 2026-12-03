import { defineConfig } from '@playwright/test'

// Alleen voor het opnieuw maken van de screenshots in de handleiding (npm run docs:screenshots).
export default defineConfig({
  testDir: '.',
  testMatch: 'handleiding.spec.ts',
  timeout: 60_000,
  reporter: 'list',
  workers: 1
})

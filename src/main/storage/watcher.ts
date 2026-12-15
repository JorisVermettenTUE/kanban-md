// Volgt externe wijzigingen in de werkruimte (bv. bewerken in VS Code).
import chokidar, { FSWatcher } from 'chokidar'
import path from 'path'
import { promises as fs } from 'fs'
import { ChangeEvent } from '@shared/types'

export class WorkspaceWatcher {
  private watcher: FSWatcher | null = null
  private recent = new Map<string, number>()
  private pending = new Map<string, NodeJS.Timeout>()

  constructor(
    private readonly root: string,
    private readonly emit: (e: ChangeEvent) => void
  ) {}

  /** Markeer een pad als door de app zelf geschreven. */
  markWritten(abs: string): void {
    this.recent.set(path.resolve(abs), Date.now())
  }

  start(): void {
    this.watcher = chokidar.watch(this.root, {
      ignoreInitial: true,
      ignored: (p: string) => /[\\/](\.git|\.trash|node_modules)([\\/]|$)/.test(p) || p.endsWith('.tmp'),
      awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 }
    })
    this.watcher.on('all', (_event: string, p: string) => void this.handle(p))
    // map even weg of geen toegang (bv. OneDrive): niet de hele app laten crashen
    this.watcher.on('error', (e: unknown) => console.warn('watcher:', e))
  }

  private async handle(p: string): Promise<void> {
    const abs = path.resolve(p)
    const t = this.recent.get(abs)
    if (t && Date.now() - t < 2000) {
      // net zelf geschreven: alleen doorgeven als het bestand daarna nóg eens is aangepast (door iets anders)
      const mtime = await fs.stat(abs).then((st) => st.mtimeMs, () => 0)
      if (mtime <= t + 20) return
    }
    // ook ouder-mappen die we zelf aanmaakten negeren
    for (const [k, v] of this.recent) {
      if (Date.now() - v > 5000) this.recent.delete(k)
      else if (k.startsWith(abs + path.sep)) return
    }
    const rel = path.relative(this.root, abs).split(path.sep)
    let e: ChangeEvent
    // boards/.order.json (volgorde van de borden) hoort bij de organisatie, niet bij één bord
    if (rel[0] === 'boards' && rel[1] && !rel[1].startsWith('.')) e = { kind: 'board', board: rel[1] }
    else e = { kind: 'workspace' }
    const key = e.board ?? '__ws'
    clearTimeout(this.pending.get(key))
    this.pending.set(
      key,
      setTimeout(() => {
        this.pending.delete(key)
        this.emit(e)
        // een bord dat verschijnt/verdwijnt verandert ook de bordenlijst
        if (e.kind === 'board' && rel.length <= 3) this.emit({ kind: 'workspace' })
      }, 200)
    )
  }

  async stop(): Promise<void> {
    for (const t of this.pending.values()) clearTimeout(t)
    await this.watcher?.close()
    this.watcher = null
  }
}

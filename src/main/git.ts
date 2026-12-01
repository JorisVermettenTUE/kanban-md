// Optioneel: werkruimte automatisch committen naar een lokale git-repo.
import { execFile } from 'child_process'
import { promises as fs } from 'fs'
import path from 'path'

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message))
      else resolve(stdout)
    })
  })
}

export class GitAutoCommit {
  private timer: NodeJS.Timeout | null = null
  enabled = false

  constructor(private readonly root: string) {}

  schedule(): void {
    if (!this.enabled) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.commit(), 15000)
  }

  async commit(): Promise<void> {
    this.timer = null
    if (!this.enabled) return
    try {
      try {
        await fs.access(path.join(this.root, '.git'))
      } catch {
        await git(this.root, ['init'])
        await fs.writeFile(path.join(this.root, '.gitignore'), '.trash/\n*.tmp\n')
      }
      await git(this.root, ['add', '-A'])
      const status = await git(this.root, ['status', '--porcelain'])
      if (!status.trim()) return
      const stamp = new Date().toLocaleString('nl-NL')
      await git(this.root, ['-c', 'user.name=Kanban MD', '-c', 'user.email=kanban-md@localhost', 'commit', '-m', `Kanban: automatisch opgeslagen ${stamp}`])
    } catch (e) {
      console.error('git auto-commit mislukt:', e)
    }
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer)
      await this.commit()
    }
  }
}

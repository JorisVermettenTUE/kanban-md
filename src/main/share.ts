// Hulp bij een gedeelde organisatie: staat de map in een cloudmap, en overlapt hij met je andere organisaties?
import path from 'path'
import type { ShareCheck, WorkspaceRef } from '@shared/types'

const norm = (p: string): string => {
  const abs = path.resolve(p)
  return process.platform === 'win32' ? abs.toLowerCase() : abs
}

const isInside = (child: string, parent: string): boolean => norm(child).startsWith(norm(parent) + path.sep)

/** Naam van de cloudopslag waar deze map in lijkt te staan, of null. */
export function cloudServiceFor(dir: string, env: NodeJS.ProcessEnv = process.env): string | null {
  for (const k of ['OneDrive', 'OneDriveCommercial', 'OneDriveConsumer']) {
    const root = env[k]
    if (root && (norm(dir) === norm(root) || isInside(dir, root))) return 'OneDrive'
  }
  const parts = norm(dir).split(/[\\/]/)
  // "OneDrive", "OneDrive - TU Eindhoven", …
  if (parts.some((p) => p === 'onedrive' || p.startsWith('onedrive - '))) return 'OneDrive'
  if (parts.some((p) => ['google drive', 'my drive', 'mijn drive', 'shared drives', 'gedeelde drives'].includes(p))) return 'Google Drive'
  if (parts.some((p) => p === 'dropbox' || p.startsWith('dropbox ('))) return 'Dropbox'
  return null
}

export function shareCheck(root: string, refs: WorkspaceRef[], env: NodeJS.ProcessEnv = process.env): ShareCheck {
  const others = refs.filter((r) => norm(r.path) !== norm(root))
  return {
    cloud: cloudServiceFor(root, env),
    inside: others.filter((r) => isInside(r.path, root)).map((r) => ({ name: r.name, path: r.path })),
    around: others.filter((r) => isInside(root, r.path)).map((r) => ({ name: r.name, path: r.path }))
  }
}

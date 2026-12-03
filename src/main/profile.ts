// Jouw profiel: één keer per pc, voor alle organisaties. Je staat ermee in het team van elk bord.
import { app } from 'electron'
import { createHash } from 'crypto'
import { promises as fs } from 'fs'
import path from 'path'
import type { BoardData, TeamMember } from '@shared/types'
import { cleanMember, PHOTO_RE, slugify, withMember } from '@shared/util'
import { readConfig, updateConfig } from './config'
import type { WorkspaceStore } from './storage/workspace'

type StoreFor = (wsPath: string) => WorkspaceStore

// ---------- profielfoto ----------
// Je foto staat op deze pc in <app-map>/photos/<naam>-<hash>.jpg en wordt in elke organisatie gekopieerd naar
// photos/ (zelfde naam), zodat anderen hem in een gedeelde organisatie ook zien. Een nieuwe foto krijgt een
// nieuwe naam, dus nooit een oude versie uit de cache.

/** Pad van je eigen foto op deze pc (of null bij een ongeldig pad). */
export function userPhotoPath(rel: string): string | null {
  return PHOTO_RE.test(rel) ? path.join(app.getPath('userData'), rel) : null
}

async function savePhotoData(dataUrl: string, name: string): Promise<string> {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!m) throw new Error('De foto kon niet worden gelezen')
  const buf = Buffer.from(m[1], 'base64')
  if (buf.length > 2_000_000) throw new Error('De foto is te groot')
  const hash = createHash('sha1').update(buf).digest('hex').slice(0, 8)
  const rel = `photos/${slugify(name, 'ik')}-${hash}.jpg`
  const abs = userPhotoPath(rel)!
  await fs.mkdir(path.dirname(abs), { recursive: true })
  await fs.writeFile(abs, buf)
  return rel
}

/** Je foto in deze organisatie zetten als hij er nog niet staat. */
async function copyPhotoTo(store: WorkspaceStore, rel: string): Promise<void> {
  const dest = store.resolveInside(rel)
  const src = userPhotoPath(rel)
  if (!dest || !src) return
  if (await fs.access(dest).then(() => true, () => false)) return
  const buf = await fs.readFile(src).catch(() => null)
  if (buf) await store.writeFile(dest, buf)
}

async function removePhoto(abs: string | null): Promise<void> {
  if (abs) await fs.rm(abs, { force: true }).catch(() => undefined)
}

// ---------- profiel ----------

/**
 * Je profiel. Bestaat het nog niet, dan maken we het één keer uit wat er al is: je naam in een organisatie en
 * je gegevens als teamlid op een bord (zo blijft alles zoals het was).
 */
export async function getProfile(storeFor: StoreFor): Promise<TeamMember | null> {
  const cfg = await readConfig()
  if (cfg.profile?.name) return cfg.profile
  for (const ws of [...new Set([cfg.last, ...cfg.recent].filter((p): p is string => !!p))]) {
    try {
      const store = storeFor(ws)
      const name = (await store.readSettings()).userName.trim()
      if (!name) continue
      let profile: TeamMember = { name }
      for (const b of await store.listBoards()) {
        const member = (await store.readBoardMeta(b.slug))?.team.find((m) => m.name === name)
        if (member) {
          // een foto uit de organisatie hoort niet bij dit profiel (die staat niet op deze pc)
          const { photo: _photo, ...rest } = cleanMember(member)
          profile = rest
          break
        }
      }
      await updateConfig((c) => (c.profile = profile))
      return profile
    } catch {
      /* map weg of onleesbaar: volgende proberen */
    }
  }
  return null
}

/** Zorg dat jij in het team van dit bord staat, met je actuele profielgegevens (en foto). */
export async function ensureMe(store: WorkspaceStore, data: BoardData): Promise<BoardData> {
  const profile = (await readConfig()).profile
  if (!profile?.name) return data
  if (profile.photo) await copyPhotoTo(store, profile.photo).catch(() => undefined)
  const meta = withMember(data.meta, profile)
  if (meta === data.meta) return data
  await store.saveBoardMeta(meta)
  return { ...data, meta }
}

/**
 * Profiel opslaan en overal bijwerken: je teamvermelding (en foto) op elk bord van je organisaties.
 * Heb je je naam veranderd, dan gaan je kaarten, afspraken en Mijn dag mee naar de nieuwe naam.
 */
export async function saveProfile(p: TeamMember, storeFor: StoreFor, workspaces: string[]): Promise<void> {
  const profile = cleanMember(p)
  if (!profile.name) throw new Error('Vul je naam in')
  const before = (await readConfig()).profile
  // nieuwe foto (data-URL) opslaan; een bestaand pad mag alleen je huidige foto zijn
  if (profile.photo?.startsWith('data:')) profile.photo = await savePhotoData(profile.photo, profile.name)
  else if (profile.photo && profile.photo !== before?.photo) delete profile.photo
  await updateConfig((c) => (c.profile = profile))
  const oldPhoto = before?.photo && before.photo !== profile.photo ? before.photo : undefined
  if (oldPhoto) await removePhoto(userPhotoPath(oldPhoto))

  const old = before?.name
  const renamed = old && old !== profile.name ? old : undefined
  for (const ws of workspaces) {
    try {
      const store = storeFor(ws)
      if (profile.photo) await copyPhotoTo(store, profile.photo)
      if (oldPhoto) await removePhoto(store.resolveInside(oldPhoto))
      for (const b of await store.listBoards()) {
        const data = await store.loadBoard(b.slug)
        const meta = withMember(data.meta, profile, renamed)
        if (meta !== data.meta) await store.saveBoardMeta(meta)
        if (!renamed) continue
        for (const card of [...data.cards, ...data.archived]) {
          const hasPlan = card.planned?.[renamed] !== undefined
          if (card.assignee !== renamed && !hasPlan) continue
          const next = { ...card, assignee: card.assignee === renamed ? profile.name : card.assignee }
          if (hasPlan) {
            const { [renamed]: date, ...planned } = card.planned!
            const { [renamed]: order, ...planOrder } = card.planOrder ?? {}
            next.planned = { ...planned, [profile.name]: date }
            next.planOrder = order === undefined ? planOrder : { ...planOrder, [profile.name]: order }
          }
          await store.saveCard(b.slug, next)
        }
        for (const ev of data.events.filter((e) => e.people.includes(renamed)))
          await store.saveEvent(b.slug, { ...ev, people: ev.people.map((n) => (n === renamed ? profile.name : n)) })
      }
    } catch {
      /* map weg of onleesbaar: overslaan */
    }
  }
}

// Jouw profiel: één keer per pc, voor alle organisaties. Je staat ermee in het team van elk bord.
import type { BoardData, TeamMember } from '@shared/types'
import { cleanMember, withMember } from '@shared/util'
import { readConfig, updateConfig } from './config'
import type { WorkspaceStore } from './storage/workspace'

type StoreFor = (wsPath: string) => WorkspaceStore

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
          profile = cleanMember(member)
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

/** Zorg dat jij in het team van dit bord staat, met je actuele profielgegevens. */
export async function ensureMe(store: WorkspaceStore, data: BoardData): Promise<BoardData> {
  const profile = (await readConfig()).profile
  if (!profile?.name) return data
  const meta = withMember(data.meta, profile)
  if (meta === data.meta) return data
  await store.saveBoardMeta(meta)
  return { ...data, meta }
}

/**
 * Profiel opslaan en overal bijwerken: je teamvermelding op elk bord van je organisaties.
 * Heb je je naam veranderd, dan gaan je kaarten, afspraken en Mijn dag mee naar de nieuwe naam.
 */
export async function saveProfile(p: TeamMember, storeFor: StoreFor, workspaces: string[]): Promise<void> {
  const profile = cleanMember(p)
  if (!profile.name) throw new Error('Vul je naam in')
  const old = (await readConfig()).profile?.name
  await updateConfig((c) => (c.profile = profile))
  const renamed = old && old !== profile.name ? old : undefined
  for (const ws of workspaces) {
    try {
      const store = storeFor(ws)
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

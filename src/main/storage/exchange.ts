// Export naar één Markdown-bestand en import vanuit Trello-JSON.
import { BoardData, BoardMeta, Card, Label } from '@shared/types'
import { checklistStats, joinBody, Comment } from '@shared/body'
import { newId, nowIso, slugify } from '@shared/util'
import { newBoardMeta, newCard } from './markdown'

export function boardToMarkdown(data: BoardData): string {
  const { meta, cards } = data
  const labelName = (id: string): string => meta.labels.find((l) => l.id === id)?.name ?? id
  let out = `# ${meta.title}\n\n_Geëxporteerd op ${new Date().toLocaleString('nl-NL')}_\n\n`
  if (meta.notes.trim()) out += meta.notes.trim() + '\n\n'
  for (const col of meta.columns) {
    const colCards = cards.filter((c) => c.column === col.id).sort((a, b) => a.order - b.order)
    out += `## ${col.name} (${colCards.length})\n\n`
    for (const c of colCards) {
      const bits: string[] = []
      if (c.labels.length) bits.push(c.labels.map((l) => `\`${labelName(l)}\``).join(' '))
      if (c.priority) bits.push(`prioriteit: ${c.priority}`)
      if (c.due) bits.push(`deadline: ${c.due}`)
      if (c.assignee) bits.push(`@${c.assignee}`)
      const cl = checklistStats(c.body)
      if (cl.total) bits.push(`☑ ${cl.done}/${cl.total}`)
      out += `### ${col.done ? '✅ ' : ''}${c.title}\n\n`
      if (bits.length) out += bits.join(' · ') + '\n\n'
      if (c.body.trim()) out += c.body.trim().replace(/^(#{1,4}) /gm, '#### ') + '\n\n'
    }
  }
  return out
}

interface TrelloBoard {
  name?: string
  desc?: string
  lists?: { id: string; name: string; closed?: boolean; pos?: number }[]
  labels?: { id: string; name?: string; color?: string }[]
  cards?: {
    id: string
    name: string
    desc?: string
    idList: string
    idLabels?: string[]
    due?: string | null
    closed?: boolean
    pos?: number
    idChecklists?: string[]
  }[]
  checklists?: { id: string; name: string; idCard: string; checkItems: { name: string; state: string; pos?: number }[] }[]
  actions?: { type: string; date: string; data?: { text?: string; card?: { id: string } }; memberCreator?: { fullName?: string } }[]
}

const TRELLO_COLORS: Record<string, string> = {
  green: '#17c964', yellow: '#f5d524', orange: '#f5a524', red: '#f31260', purple: '#a66cff',
  blue: '#006fee', sky: '#0ec5e8', lime: '#9be15d', pink: '#ff4ecd', black: '#333333'
}

export function trelloToBoard(json: TrelloBoard): { meta: BoardMeta; cards: Card[] } {
  const title = json.name || 'Trello-import'
  const meta = newBoardMeta(slugify(title, 'bord'), title)
  meta.notes = json.desc ?? ''
  const lists = (json.lists ?? []).filter((l) => !l.closed).sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0))
  meta.columns = lists.map((l, i) => ({ id: slugify(l.name, `kolom-${i + 1}`) + '-' + i, name: l.name }))
  if (meta.columns.length) meta.columns[meta.columns.length - 1].done = true
  const colFor = new Map(lists.map((l, i) => [l.id, meta.columns[i].id]))
  const labels: Label[] = (json.labels ?? []).map((l) => ({
    id: slugify(l.name || l.color || 'label') + '-' + l.id.slice(-4),
    name: l.name || l.color || 'Label',
    color: TRELLO_COLORS[l.color ?? ''] ?? '#888888'
  }))
  meta.labels = labels
  const labelFor = new Map((json.labels ?? []).map((l, i) => [l.id, labels[i].id]))

  const commentsByCard = new Map<string, Comment[]>()
  for (const a of json.actions ?? []) {
    if (a.type !== 'commentCard' || !a.data?.card?.id) continue
    const list = commentsByCard.get(a.data.card.id) ?? []
    list.unshift({
      at: a.date.slice(0, 16).replace('T', ' '),
      author: a.memberCreator?.fullName ?? '',
      text: a.data.text ?? ''
    })
    commentsByCard.set(a.data.card.id, list)
  }

  const cards: Card[] = []
  const firstCol = meta.columns[0]?.id ?? 'todo'
  for (const tc of (json.cards ?? []).sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0))) {
    let desc = tc.desc ?? ''
    for (const cl of (json.checklists ?? []).filter((c) => c.idCard === tc.id)) {
      desc += `\n\n### ${cl.name}\n\n` +
        cl.checkItems
          .sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0))
          .map((i) => `- [${i.state === 'complete' ? 'x' : ' '}] ${i.name}`)
          .join('\n')
    }
    const column = colFor.get(tc.idList) ?? firstCol
    cards.push(
      newCard({
        id: newId(),
        title: tc.name,
        column,
        order: tc.pos ?? cards.length * 1000,
        labels: (tc.idLabels ?? []).map((l) => labelFor.get(l)).filter((x): x is string => !!x),
        due: tc.due ? tc.due.slice(0, 10) : undefined,
        archived: tc.closed ? true : undefined,
        body: joinBody(desc.trim(), commentsByCard.get(tc.id) ?? []),
        created: nowIso()
      })
    )
  }
  return { meta, cards }
}

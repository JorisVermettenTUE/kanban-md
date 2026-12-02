// Export van een bord naar één Markdown-bestand.
import { BoardData } from '@shared/types'
import { checklistStats } from '@shared/body'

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

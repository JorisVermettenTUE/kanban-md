// Helpers rond de Markdown-body van een kaart: checklist, opmerkingen, links.

export const COMMENTS_HEADING = '## Opmerkingen'

export interface Comment {
  at: string
  author: string
  text: string
}

export interface ChecklistStats {
  done: number
  total: number
}

// "- [ ] tekst", en ook een leeg "- [ ]" (telt mee, net als in de voorbeeldweergave)
const TASK_RE = /^(\s*[-*+]\s+\[)( |x|X)(\](?:[ \t]+|$))(.*)$/

export function checklistStats(markdown: string): ChecklistStats {
  let done = 0
  let total = 0
  for (const line of splitBody(markdown).description.split('\n')) {
    const m = TASK_RE.exec(line)
    if (m) {
      total++
      if (m[2] !== ' ') done++
    }
  }
  return { done, total }
}

/** Alle checklist-items uit de beschrijving, in volgorde (index past bij toggleChecklistItem). */
export function checklistItems(markdown: string): { text: string; done: boolean }[] {
  const out: { text: string; done: boolean }[] = []
  for (const line of splitBody(markdown).description.split('\n')) {
    const m = TASK_RE.exec(line)
    if (m) out.push({ text: m[4].trim(), done: m[2] !== ' ' })
  }
  return out
}

/** Zet de n-de checkbox (0-based, binnen de beschrijving) om. */
export function toggleChecklistItem(markdown: string, index: number): string {
  const { description, comments } = splitBody(markdown)
  let i = 0
  const lines = description.split('\n').map((line) => {
    const m = TASK_RE.exec(line)
    if (!m) return line
    if (i++ !== index) return line
    return m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3] + m[4]
  })
  return joinBody(lines.join('\n'), comments)
}

export function addChecklistItem(markdown: string, text: string): string {
  const { description, comments } = splitBody(markdown)
  const trimmed = description.replace(/\s+$/, '')
  const lines = trimmed.split('\n')
  const lastIsTask = lines.length > 0 && TASK_RE.test(lines[lines.length - 1])
  const next = trimmed ? trimmed + (lastIsTask ? '\n' : '\n\n') + `- [ ] ${text}` : `- [ ] ${text}`
  return joinBody(next, comments)
}

export function splitBody(markdown: string): { description: string; comments: Comment[] } {
  const idx = markdown.search(/^## Opmerkingen\s*$/m)
  if (idx < 0) return { description: markdown.replace(/\s+$/, ''), comments: [] }
  const description = markdown.slice(0, idx).replace(/\s+$/, '')
  const rest = markdown.slice(idx).split('\n').slice(1).join('\n')
  const comments: Comment[] = []
  const parts = rest.split(/^### /m).slice(1)
  for (const part of parts) {
    const [head, ...textLines] = part.split('\n')
    const [at, ...authorParts] = head.split(' · ')
    comments.push({
      at: at.trim(),
      author: authorParts.join(' · ').trim(),
      text: textLines.join('\n').trim()
    })
  }
  return { description, comments }
}

export function joinBody(description: string, comments: Comment[]): string {
  let out = description.replace(/\s+$/, '')
  if (comments.length) {
    out += (out ? '\n\n' : '') + COMMENTS_HEADING + '\n'
    for (const c of comments) {
      out += `\n### ${c.at}${c.author ? ' · ' + c.author : ''}\n${c.text}\n`
    }
  }
  return out ? out.replace(/\s+$/, '') + '\n' : ''
}

export function setDescription(markdown: string, description: string): string {
  return joinBody(description, splitBody(markdown).comments)
}

export function addComment(markdown: string, comment: Comment): string {
  const { description, comments } = splitBody(markdown)
  return joinBody(description, [...comments, comment])
}

export function removeComment(markdown: string, index: number): string {
  const { description, comments } = splitBody(markdown)
  return joinBody(
    description,
    comments.filter((_, i) => i !== index)
  )
}

/** Vindt [[wiki-links]] naar andere kaarten. */
export function findWikiLinks(markdown: string): string[] {
  const out: string[] = []
  const re = /\[\[([^\]]+)\]\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(markdown))) out.push(m[1].trim())
  return out
}

export function formatCommentDate(d = new Date()): string {
  const p = (n: number): string => (n < 10 ? '0' + n : String(n))
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

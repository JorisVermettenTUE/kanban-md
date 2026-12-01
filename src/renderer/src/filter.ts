import type { BoardData, Card, CardFilter } from '@shared/types'
import { todayIso } from '@shared/util'

export function isOverdue(card: Card, doneCols: Set<string>): boolean {
  return !!card.due && card.due < todayIso() && !doneCols.has(card.column)
}

export function dueState(due: string | undefined, done: boolean): 'overdue' | 'today' | 'soon' | 'later' | null {
  if (!due) return null
  if (done) return 'later'
  const today = todayIso()
  if (due < today) return 'overdue'
  if (due === today) return 'today'
  const inThree = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10)
  return due <= inThree ? 'soon' : 'later'
}

export function filterActive(f: CardFilter): boolean {
  return !!(f.text || f.labels?.length || f.priorities?.length || f.assignees?.length || (f.due && f.due !== 'any'))
}

export function matchesFilter(card: Card, f: CardFilter, board: BoardData): boolean {
  if (f.text) {
    const q = f.text.toLowerCase()
    const labelNames = card.labels.map((l) => board.meta.labels.find((x) => x.id === l)?.name ?? l).join(' ')
    const hay = `${card.title}\n${card.body}\n${card.assignee ?? ''}\n${labelNames}\n${Object.values(card.fields).join(' ')}`.toLowerCase()
    if (!q.split(/\s+/).every((part) => hay.includes(part))) return false
  }
  if (f.labels?.length && !f.labels.some((l) => card.labels.includes(l))) return false
  if (f.priorities?.length && (!card.priority || !f.priorities.includes(card.priority))) return false
  if (f.assignees?.length && !f.assignees.includes(card.assignee ?? '')) return false
  if (f.due && f.due !== 'any') {
    const today = todayIso()
    if (f.due === 'none' && card.due) return false
    if (f.due === 'overdue' && !(card.due && card.due < today)) return false
    if (f.due === 'week') {
      const week = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)
      if (!(card.due && card.due <= week)) return false
    }
  }
  return true
}

export function matchesSprint(card: Card, sprintFilter: string, board: BoardData): boolean {
  if (!board.meta.settings.sprintsEnabled || sprintFilter === 'all') return true
  if (sprintFilter === 'backlog') return !card.sprint
  if (sprintFilter === 'active') {
    const active = board.sprints.find((s) => s.status === 'active')
    return active ? card.sprint === active.slug : true
  }
  return card.sprint === sprintFilter
}

export function visibleCards(board: BoardData, filter: CardFilter, sprintFilter: string): Card[] {
  return board.cards.filter((c) => matchesSprint(c, sprintFilter, board) && matchesFilter(c, filter, board))
}

export function allAssignees(board: BoardData): string[] {
  const team = board.meta.team.map((m) => m.name)
  const others = [...new Set(board.cards.map((c) => c.assignee).filter((a): a is string => !!a && !team.includes(a)))].sort()
  return [...team, ...others]
}

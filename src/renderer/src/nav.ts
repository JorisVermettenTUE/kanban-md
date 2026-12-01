// Toetsenbordnavigatie op het bord: selecteren met pijltjes, verplaatsen met Shift+pijltjes.
import type { Card } from '@shared/types'
import { orderBetween } from '@shared/util'
import { useStore } from './store'

const SEP = '::'

interface ListInfo {
  container: string
  lane: string
  col: string
  ids: string[]
}

/** Leest de zichtbare kaartlijsten uit de DOM (respecteert filters, swimlanes en ingeklapte kolommen). */
function readLists(): ListInfo[] {
  return [...document.querySelectorAll<HTMLElement>('.card-list[data-container]')].map((el) => {
    const container = el.dataset.container!
    const [, lane, col] = container.split(SEP)
    const ids = [...el.querySelectorAll<HTMLElement>('.sortable-card[data-id]')].map((c) => c.dataset.id!)
    return { container, lane, col, ids }
  })
}

function columnOrder(): string[] {
  return useStore.getState().board?.meta.columns.map((c) => c.id) ?? []
}

function locate(id: string, lists: ListInfo[]): { list: ListInfo; index: number } | null {
  for (const list of lists) {
    const index = list.ids.indexOf(id)
    if (index >= 0) return { list, index }
  }
  return null
}

function scrollTo(id: string): void {
  requestAnimationFrame(() =>
    document.querySelector(`.sortable-card[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  )
}

/** Lijst in dezelfde swimlane, `step` kolommen verderop (lege of verborgen kolommen worden overgeslagen bij selecteren). */
function neighbourList(lists: ListInfo[], from: ListInfo, step: number, allowEmpty: boolean): ListInfo | null {
  const cols = columnOrder()
  let i = cols.indexOf(from.col) + step
  while (i >= 0 && i < cols.length) {
    const l = lists.find((x) => x.lane === from.lane && x.col === cols[i])
    if (l && (allowEmpty || l.ids.length)) return l
    i += step
  }
  return null
}

export function moveSelection(dir: 'up' | 'down' | 'left' | 'right'): void {
  const s = useStore.getState()
  const lists = readLists()
  const sel = s.selectedCardId ? locate(s.selectedCardId, lists) : null
  if (!sel) {
    const first = lists.find((l) => l.ids.length)
    if (first) {
      s.selectCard(first.ids[0])
      scrollTo(first.ids[0])
    }
    return
  }
  let target: string | undefined
  if (dir === 'up') target = sel.list.ids[sel.index - 1]
  else if (dir === 'down') target = sel.list.ids[sel.index + 1]
  else {
    const l = neighbourList(lists, sel.list, dir === 'left' ? -1 : 1, false)
    if (l) target = l.ids[Math.min(sel.index, l.ids.length - 1)]
  }
  if (target) {
    s.selectCard(target)
    scrollTo(target)
  }
}

export function moveSelectedCard(dir: 'up' | 'down' | 'left' | 'right'): void {
  const s = useStore.getState()
  const board = s.board
  const id = s.selectedCardId
  if (!board || !id) return
  const card = board.cards.find((c) => c.id === id)
  const lists = readLists()
  const sel = locate(id, lists)
  if (!card || !sel) return
  const byId = new Map(board.cards.map((c) => [c.id, c]))
  const ord = (cid: string | undefined): number | undefined => (cid ? byId.get(cid)?.order : undefined)
  let moved: Card | null = null

  if (dir === 'up' || dir === 'down') {
    const ids = sel.list.ids
    const i = sel.index
    if (dir === 'up' && i > 0) moved = { ...card, order: orderBetween(ord(ids[i - 2]), ord(ids[i - 1])) }
    if (dir === 'down' && i < ids.length - 1) moved = { ...card, order: orderBetween(ord(ids[i + 1]), ord(ids[i + 2])) }
  } else {
    const target = neighbourList(lists, sel.list, dir === 'left' ? -1 : 1, true)
    if (!target) return
    const ids = target.ids
    const i = Math.min(sel.index, ids.length)
    moved = { ...card, column: target.col, order: orderBetween(ord(ids[i - 1]), ord(ids[i])) }
  }
  if (moved) {
    void s.updateCard(moved, 'verplaatsen')
    scrollTo(id)
  }
}

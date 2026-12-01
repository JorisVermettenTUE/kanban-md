import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { Modal } from './ui'

interface Item {
  id: string
  label: string
  hint?: string
  run(): void
}

export function CommandPalette(): JSX.Element {
  const s = useStore()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const close = (): void => s.setModal(null)

  const items = useMemo<Item[]>(() => {
    const out: Item[] = []
    const board = s.board
    const cmd = (id: string, label: string, run: () => void, hint?: string): void => {
      out.push({ id, label, hint, run })
    }
    if (board) {
      cmd('new', '＋ Nieuwe kaart', () => void s.createCard({ title: 'Nieuwe kaart' }, true))
      for (const t of s.ws?.templates ?? [])
        cmd(`tpl-${t.slug}`, `＋ Nieuwe kaart uit sjabloon: ${t.name}`, () => void s.createCard({ title: t.name, labels: t.labels, priority: t.priority, body: t.body }, true))
      cmd('v-board', '▥ Bordweergave', () => s.setView('board'))
      cmd('v-list', '☰ Lijstweergave', () => s.setView('list'))
      cmd('v-cal', '📅 Kalender', () => s.setView('calendar'))
      if (board.meta.settings.sprintsEnabled) cmd('v-backlog', '🏃 Sprints', () => s.setView('backlog'))
      cmd('v-stats', '📈 Statistieken', () => s.setView('stats'))
      cmd('v-deadlines', '⏰ Deadlines & events', () => s.setView('deadlines'))
      cmd('archive', '🗄 Archief bekijken', () => s.setModal('archive'))
      cmd('bset', '⚙ Bordinstellingen', () => s.setModal('boardSettings', 'board'))
      cmd('sprints', board.meta.settings.sprintsEnabled ? '🏃 Sprints uitzetten voor dit bord' : '🏃 Sprints aanzetten voor dit bord', () =>
        void s.saveMeta({ ...board.meta, settings: { ...board.meta.settings, sprintsEnabled: !board.meta.settings.sprintsEnabled } })
      )
      cmd('filter-clear', '⏷ Filters wissen', () => s.setFilter({}))
      cmd('undo', '↶ Ongedaan maken', () => void s.undo())
      cmd('export', '⤓ Bord exporteren naar Markdown', () => void window.api.boards.exportMarkdown(board.meta.slug))
    }
    cmd('settings', '⚙ Instellingen', () => s.setModal('settings', 'look'))
    cmd('myday', '☀️ Mijn dag', () => s.setMyDay(true), s.ws?.settings.shortcuts.myDay)
    cmd('org-switch', '🏢 Andere organisatie / werkruimte kiezen', () => window.dispatchEvent(new Event('kanban:switch-org')), s.ws?.settings.shortcuts.switchOrg)
    cmd('org-new', '🏢 Nieuwe organisatie aanmaken', () => void s.createWorkspace())
    cmd('org-edit', '🏢 Naam/kleur van deze organisatie', () => s.setModal('settings', 'general'))
    if (board) {
      const auto = board.meta.settings.autoArchiveDays
      const doneCols = new Set(board.meta.columns.filter((c) => c.done).map((c) => c.id))
      const doneCards = board.cards.filter((c) => doneCols.has(c.column))
      if (doneCards.length)
        cmd('archive-done', `🗄 Alle ${doneCards.length} afgeronde kaarten archiveren`, () =>
          void s.updateCards(doneCards.map((c) => ({ ...c, archived: true })), 'afgeronde kaarten archiveren')
        )
      cmd('auto-archive', auto ? `🗄 Auto-archiveren (nu ${auto} dagen) wijzigen` : '🗄 Auto-archiveren van afgeronde kaarten instellen', () => s.setModal('boardSettings', 'board'))
      const sel = s.selectedCardId ?? s.openCardId
      const selCard = sel ? board.cards.find((c) => c.id === sel) : undefined
      if (selCard) {
        cmd('pomo', `🍅 Pomodoro starten: ${selCard.title}`, () => void import('../timer').then((t) => t.startTimer(selCard.id, 'pomodoro')))
        cmd('timer', `⏱ Timer ${selCard.timerStart ? 'stoppen' : 'starten'}: ${selCard.title}`, () => void import('../timer').then((t) => t.toggleTimer(selCard.id)))
      }
    }
    cmd('theme', '🌓 Licht/donker wisselen', () => s.toggleTheme(), s.ws?.settings.shortcuts.toggleTheme)
    if (board) cmd('focus', '🎯 Focusmodus', () => s.openFocus(s.selectedCardId ?? null), s.ws?.settings.shortcuts.focus)
    cmd('reveal', '📂 Werkmap openen in Verkenner', () => void window.api.workspace.reveal())
    for (const b of s.ws?.boards ?? []) if (b.slug !== s.boardSlug) cmd(`b-${b.slug}`, `${b.icon ?? '▤'} Ga naar bord: ${b.title}`, () => void s.selectBoard(b.slug))
    if (board)
      for (const c of [...board.cards, ...board.archived]) {
        const col = board.meta.columns.find((x) => x.id === c.column)
        out.push({ id: `c-${c.id}`, label: c.title, hint: c.archived ? 'archief' : col?.name, run: () => s.openCard(c.id) })
      }
    return out
  }, [s])

  const filterItems = (query: string): Item[] => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
    return items.filter((i) => terms.every((t) => `${i.label} ${i.hint ?? ''}`.toLowerCase().includes(t))).slice(0, 60)
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filtered = useMemo(() => filterItems(q), [items, q])
  useEffect(() => {
    listRef.current?.querySelector('.selected')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const exec = (i: Item | undefined): void => {
    if (!i) return
    close()
    i.run()
  }

  return (
    <Modal onClose={close} className="palette">
      <input
        className="palette-input"
        autoFocus
        placeholder="Typ een commando of zoek een kaart…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setSel(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setSel(Math.min(sel + 1, filtered.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setSel(Math.max(sel - 1, 0))
          } else if (e.key === 'Enter') {
            // altijd filteren op wat nu in het veld staat (geen verouderde lijst na snel typen)
            const value = e.currentTarget.value
            exec(value === q ? filtered[sel] : filterItems(value)[0])
          }
        }}
      />
      <div className="palette-list" ref={listRef}>
        {filtered.map((i, idx) => (
          <div key={i.id} className={`palette-item ${idx === sel ? 'selected' : ''}`} onMouseEnter={() => setSel(idx)} onClick={() => exec(i)}>
            <span>{i.label}</span>
            {i.hint && <span className="muted small">{i.hint}</span>}
          </div>
        ))}
        {filtered.length === 0 && <div className="muted palette-item">Niets gevonden</div>}
      </div>
    </Modal>
  )
}

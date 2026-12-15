import { useCallback, useState } from 'react'
import type { BoardSummary } from '@shared/types'
import { useStore } from '../store'
import { OrgSwitcher } from './OrgSwitcher'
import { BoardMenu } from './BoardMenu'

/** Eén klik: licht ↔ donker. */
function ThemeToggle(): JSX.Element {
  const settings = useStore((s) => s.ws?.settings)
  const shortcut = settings?.shortcuts.toggleTheme
  const toggleTheme = useStore((s) => s.toggleTheme)
  const theme = settings?.theme ?? 'system'
  const dark = theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark'
  return (
    <button
      className={`theme-toggle ${dark ? 'dark' : 'light'}`}
      onClick={toggleTheme}
      title={`${dark ? 'Lichte' : 'Donkere'} modus (${shortcut ?? ''})`}
      aria-label="Licht/donker wisselen"
    >
      <span className="theme-knob">{dark ? '🌙' : '☀️'}</span>
    </button>
  )
}

export function Sidebar(): JSX.Element {
  const { ws, board, boardSlug, selectBoard, createBoard, setModal, closeWorkspace, renameBoard, myDay, setMyDay, agenda, setAgenda, reorderBoards } = useStore()
  // borden slepen om de volgorde te veranderen
  const [dragSlug, setDragSlug] = useState<string | null>(null)
  const [over, setOver] = useState<{ slug: string; after: boolean } | null>(null)
  const dropBoard = (): void => {
    const from = dragSlug
    const target = over
    setDragSlug(null)
    setOver(null)
    if (!ws || !from || !target || from === target.slug) return
    const rest = ws.boards.map((b) => b.slug).filter((x) => x !== from)
    const i = rest.indexOf(target.slug)
    rest.splice(i + (target.after ? 1 : 0), 0, from)
    if (rest.join('|') !== ws.boards.map((b) => b.slug).join('|')) void reorderBoards(rest)
  }
  const [menu, setMenu] = useState<{ board: BoardSummary; x: number; y: number } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const finishRename = (slug: string, value: string, old: string): void => {
    setRenaming(null)
    const t = value.trim()
    if (t && t !== old) void renameBoard(slug, t)
  }
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebarCollapsed') === '1'
    } catch {
      return false
    }
  })
  if (!ws) return <></>
  const toggle = (): void => {
    setCollapsed(!collapsed)
    try {
      localStorage.setItem('sidebarCollapsed', collapsed ? '0' : '1')
    } catch {
      /* negeren */
    }
  }
  const submit = (): void => {
    const t = title.trim()
    setAdding(false)
    setTitle('')
    if (t) void createBoard(t)
  }

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-head">
        <button className="icon-btn" onClick={toggle} title={collapsed ? 'Zijbalk uitklappen' : 'Zijbalk inklappen'}>
          ☰
        </button>
        {!collapsed && <span className="spacer" />}
        <ThemeToggle />
      </div>
      <OrgSwitcher collapsed={collapsed} />
      {!collapsed && (
        <>
          <button className={`board-link myday-link ${myDay ? 'active' : ''}`} onClick={() => setMyDay(!myDay)} title={`Mijn dag (${ws.settings.shortcuts.myDay})`}>
            <span className="board-icon">☀️</span>
            <span className="board-title">Mijn dag</span>
          </button>
          <button className={`board-link agenda-link ${agenda ? 'active' : ''}`} onClick={() => setAgenda(!agenda)} title="Agenda: deadlines en afspraken van al je borden">
            <span className="board-icon">📅</span>
            <span className="board-title">Agenda</span>
          </button>
          <button className="board-link myday-link focus-link" onClick={() => useStore.getState().openFocus()} title={`Focusmodus (${ws.settings.shortcuts.focus})`}>
            <span className="board-icon">🎯</span>
            <span className="board-title">Focus</span>
          </button>
          <div className="sidebar-section">Borden</div>
          <nav className="board-list">
            {ws.boards.map((b) =>
              renaming === b.slug ? (
                <div key={b.slug} className="board-link renaming">
                  <span className="board-icon">{b.icon || '▤'}</span>
                  <input
                    className="inline-input"
                    autoFocus
                    defaultValue={b.title}
                    onFocus={(e) => e.currentTarget.select()}
                    onBlur={(e) => finishRename(b.slug, e.currentTarget.value, b.title)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                      if (e.key === 'Escape') setRenaming(null)
                    }}
                  />
                </div>
              ) : (
                <div
                  key={b.slug}
                  className={`board-link has-menu ${b.slug === boardSlug && !myDay && !agenda ? 'active' : ''} ${menu?.board.slug === b.slug ? 'menu-open' : ''} ${
                    dragSlug === b.slug ? 'dragging' : ''
                  } ${over?.slug === b.slug && dragSlug !== b.slug ? (over.after ? 'drop-after' : 'drop-before') : ''}`}
                  role="button"
                  tabIndex={0}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', b.title)
                    setDragSlug(b.slug)
                  }}
                  onDragEnd={() => {
                    setDragSlug(null)
                    setOver(null)
                  }}
                  onDragOver={(e) => {
                    if (!dragSlug) return
                    e.preventDefault()
                    const r = e.currentTarget.getBoundingClientRect()
                    const after = e.clientY > r.top + r.height / 2
                    if (over?.slug !== b.slug || over.after !== after) setOver({ slug: b.slug, after })
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    dropBoard()
                  }}
                  onClick={() => void selectBoard(b.slug)}
                  onDoubleClick={() => setRenaming(b.slug)}
                  onKeyDown={(e) => e.key === 'Enter' && void selectBoard(b.slug)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    setMenu({ board: b, x: e.clientX, y: e.clientY })
                  }}
                  title="Slepen om de volgorde te veranderen · rechtsklik of ⋯ voor meer opties · dubbelklik om te hernoemen"
                >
                  <span className="board-icon">{b.icon || '▤'}</span>
                  <span className="board-title">{b.title}</span>
                  <span className="count">{b.slug === boardSlug && board ? board.cards.length : b.cardCount}</span>
                  <button
                    className="icon-btn small board-more"
                    title="Meer opties"
                    onClick={(e) => {
                      e.stopPropagation()
                      const r = e.currentTarget.getBoundingClientRect()
                      setMenu({ board: b, x: r.left, y: r.bottom + 4 })
                    }}
                  >
                    ⋯
                  </button>
                </div>
              )
            )}
            {menu && (
              <BoardMenu
                board={ws.boards.find((x) => x.slug === menu.board.slug) ?? menu.board}
                x={menu.x}
                y={menu.y}
                onClose={closeMenu}
                onRename={() => setRenaming(menu.board.slug)}
              />
            )}
            {adding ? (
              <input
                className="inline-input"
                autoFocus
                placeholder="Naam van het bord"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={submit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submit()
                  if (e.key === 'Escape') {
                    setTitle('')
                    setAdding(false)
                  }
                }}
              />
            ) : (
              <button className="board-link add" onClick={() => setAdding(true)}>
                ＋ Nieuw bord
              </button>
            )}
          </nav>
          <div className="sidebar-foot">
            <button className="board-link" onClick={() => setModal('palette')}>
              ⌘ Opdrachten <kbd>{ws.settings.shortcuts.palette}</kbd>
            </button>
            <button className="board-link" onClick={() => setModal('settings', 'look')}>
              ⚙ Instellingen
            </button>
            <button className="board-link" onClick={() => void closeWorkspace()}>
              ⇄ Startscherm
            </button>
          </div>
        </>
      )}
    </aside>
  )
}

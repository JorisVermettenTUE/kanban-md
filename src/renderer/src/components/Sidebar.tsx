import { useState } from 'react'
import { useStore } from '../store'

export function Sidebar(): JSX.Element {
  const { ws, board, boardSlug, selectBoard, createBoard, setModal, closeWorkspace } = useStore()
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
  const wsName = ws.path.split(/[\\/]/).pop()

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-head">
        <button className="icon-btn" onClick={toggle} title={collapsed ? 'Zijbalk uitklappen' : 'Zijbalk inklappen'}>
          ☰
        </button>
        {!collapsed && (
          <div className="ws-name" title={ws.path} onClick={() => void window.api.workspace.reveal()}>
            <span className="logo-sm">▦</span> {wsName}
          </div>
        )}
      </div>
      {!collapsed && (
        <>
          <div className="sidebar-section">Borden</div>
          <nav className="board-list">
            {ws.boards.map((b) => (
              <button
                key={b.slug}
                className={`board-link ${b.slug === boardSlug ? 'active' : ''}`}
                onClick={() => void selectBoard(b.slug)}
              >
                <span className="board-icon">{b.icon || '▤'}</span>
                <span className="board-title">{b.title}</span>
                <span className="count">{b.slug === boardSlug && board ? board.cards.length : b.cardCount}</span>
              </button>
            ))}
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
              ⌘ Command palette <kbd>{ws.settings.shortcuts.palette}</kbd>
            </button>
            <button className="board-link" onClick={() => setModal('templates', 'templates')}>
              🧩 Sjablonen
            </button>
            <button className="board-link" onClick={() => setModal('settings', 'look')}>
              ⚙ Instellingen
            </button>
            <button className="board-link" onClick={() => void closeWorkspace()}>
              ⇄ Andere werkmap
            </button>
          </div>
        </>
      )}
    </aside>
  )
}

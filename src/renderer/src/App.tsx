import { useEffect, useMemo } from 'react'
import { useStore } from './store'
import { Welcome } from './components/Welcome'
import { Sidebar } from './components/Sidebar'
import { Toolbar } from './components/Toolbar'
import { BoardView } from './views/BoardView'
import { ListView } from './views/ListView'
import { CalendarView } from './views/CalendarView'
import { BacklogView } from './views/BacklogView'
import { StatsView } from './views/StatsView'
import { DeadlinesView } from './views/DeadlinesView'
import { TeamView } from './views/TeamView'
import { MyDayView } from './views/MyDayView'
import { CardMenu } from './components/CardMenu'
import { FocusMode } from './components/FocusMode'
import { CardDetail } from './components/CardDetail'
import { Settings } from './components/Settings'
import { CommandPalette } from './components/CommandPalette'
import { ArchiveModal } from './components/ArchiveModal'
import { Toasts } from './components/ui'
import { TimerWidget } from './components/TimerWidget'
import { moveSelectedCard, moveSelection } from './nav'
import { toggleTimer } from './timer'
import { isTyping, matches } from './shortcuts'
import type { WorkspaceSettings } from '@shared/types'

function useTheme(settings: WorkspaceSettings | undefined): void {
  const prefersDark = useMemo(() => window.matchMedia('(prefers-color-scheme: dark)'), [])
  useEffect(() => {
    const root = document.documentElement
    const apply = (): void => {
      const s = settings
      const theme = s?.theme ?? 'system'
      const custom = s?.customThemes.find((t) => t.name === theme)
      const base = custom ? custom.base : theme === 'system' ? (prefersDark.matches ? 'dark' : 'light') : theme
      root.dataset.theme = base
      root.style.cssText = ''
      root.style.setProperty('--accent', s?.accent ?? '#5b6cff')
      root.style.setProperty('--font-size', `${s?.fontSize ?? 14}px`)
      if (custom) for (const [k, v] of Object.entries(custom.vars)) root.style.setProperty(k.startsWith('--') ? k : `--${k}`, v)
      root.classList.toggle('compact', !!s?.compact)
      let style = document.getElementById('custom-css')
      if (!style) {
        style = document.createElement('style')
        style.id = 'custom-css'
        document.head.appendChild(style)
      }
      style.textContent = s?.customCss ?? ''
    }
    apply()
    prefersDark.addEventListener('change', apply)
    return () => prefersDark.removeEventListener('change', apply)
  }, [settings, prefersDark])
}

function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const s = useStore.getState()
      if (!s.ws) return
      const sc = s.ws.settings.shortcuts
      const typing = isTyping(e)
      const modalOpen = !!s.modal || !!s.openCardId
      if (matches(e, sc.palette)) {
        e.preventDefault()
        s.setModal(s.modal === 'palette' ? null : 'palette')
        return
      }
      if (matches(e, sc.settings)) {
        e.preventDefault()
        s.setModal('settings')
        return
      }
      if (matches(e, sc.toggleTheme)) {
        e.preventDefault()
        s.toggleTheme()
        return
      }
      if (matches(e, sc.switchOrg)) {
        e.preventDefault()
        window.dispatchEvent(new Event('kanban:switch-org'))
        return
      }
      if (typing) return
      if (matches(e, sc.undo)) {
        e.preventDefault()
        void s.undo()
        return
      }
      if (modalOpen || s.focus) return
      if (matches(e, sc.myDay)) {
        e.preventDefault()
        s.setMyDay(!s.myDay)
        return
      }
      if (s.myDay) return
      if (matches(e, sc.focus) && s.board) {
        e.preventDefault()
        const sel = s.selectedCardId && s.board.cards.some((c) => c.id === s.selectedCardId) ? s.selectedCardId : null
        const running = s.board.cards.find((c) => c.timerStart)?.id ?? null
        s.openFocus(sel ?? running)
        return
      }
      if (matches(e, sc.search)) {
        e.preventDefault()
        document.getElementById('search-input')?.focus()
      } else if (matches(e, sc.newCard)) {
        e.preventDefault()
        void s.createCard({ title: 'Nieuwe kaart' }, true)
      } else if (matches(e, sc.viewBoard)) s.setView('board')
      else if (matches(e, sc.viewList)) s.setView('list')
      else if (matches(e, sc.viewCalendar)) s.setView('calendar')
      else if (matches(e, sc.viewBacklog) && s.board?.meta.settings.sprintsEnabled) s.setView('backlog')
      else if (matches(e, sc.viewStats)) s.setView('stats')
      else if (matches(e, sc.viewDeadlines)) s.setView('deadlines')
      else if (matches(e, sc.viewTeam)) s.setView('team')
      else if (s.view === 'board' && s.board) {
        const sel = s.selectedCardId && s.board.cards.some((c) => c.id === s.selectedCardId) ? s.selectedCardId : null
        const arrows: Record<string, 'up' | 'down' | 'left' | 'right'> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }
        const moves: [string | undefined, 'up' | 'down' | 'left' | 'right'][] = [
          [sc.moveLeft, 'left'],
          [sc.moveRight, 'right'],
          [sc.moveUp, 'up'],
          [sc.moveDown, 'down']
        ]
        const mv = moves.find(([k]) => matches(e, k))
        if (mv && sel) {
          e.preventDefault()
          moveSelectedCard(mv[1])
        } else if (arrows[e.key] && !e.shiftKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault()
          moveSelection(arrows[e.key])
        } else if (sel && matches(e, sc.openCard)) {
          e.preventDefault()
          s.openCard(sel)
        } else if (sel && matches(e, sc.archiveCard)) {
          e.preventDefault()
          void s.archiveCard(sel)
        } else if (sel && matches(e, sc.deleteCard)) {
          e.preventDefault()
          const c = s.board.cards.find((x) => x.id === sel)
          if (c && confirm(`"${c.title}" verwijderen?`)) void s.deleteCard(sel)
        } else if (sel && matches(e, sc.toggleTimer)) {
          e.preventDefault()
          void toggleTimer(sel)
        } else if (sel && matches(e, sc.pomodoro)) {
          e.preventDefault()
          void toggleTimer(sel, 'pomodoro')
        } else if (e.key === 'Escape' && sel) s.selectCard(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export default function App(): JSX.Element {
  const { ws, loading, board, view, openCardId, modal, init, focus, myDay } = useStore()
  useTheme(ws?.settings)
  useShortcuts()
  useEffect(() => {
    void init()
  }, [init])

  if (loading) return <div className="splash">Laden…</div>
  if (!ws)
    return (
      <>
        <Welcome />
        <Toasts />
      </>
    )

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        {myDay ? (
          <div className="view">
            <MyDayView />
          </div>
        ) : board ? (
          <>
            <Toolbar />
            <div className="view">
              {view === 'board' && <BoardView />}
              {view === 'list' && <ListView />}
              {view === 'calendar' && <CalendarView />}
              {view === 'backlog' && board.meta.settings.sprintsEnabled && <BacklogView />}
              {view === 'stats' && <StatsView />}
              {view === 'deadlines' && <DeadlinesView />}
              {view === 'team' && <TeamView />}
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h2>Geen bord geselecteerd</h2>
            <p>Maak links een nieuw bord aan.</p>
          </div>
        )}
      </main>
      {openCardId && board && <CardDetail key={openCardId} />}
      {(modal === 'settings' || modal === 'boardSettings' || modal === 'templates') && <Settings />}
      {modal === 'palette' && <CommandPalette />}
      {modal === 'archive' && <ArchiveModal />}
      {focus && board && <FocusMode />}
      <CardMenu />
      <TimerWidget />
      <Toasts />
    </div>
  )
}

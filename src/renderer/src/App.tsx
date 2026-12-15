import { useEffect, useMemo, useState } from 'react'
import { useStore } from './store'
import { Welcome } from './components/Welcome'
import { Sidebar } from './components/Sidebar'
import { Toolbar } from './components/Toolbar'
import { BoardView } from './views/BoardView'
import { ListView } from './views/ListView'
import { CalendarView } from './views/CalendarView'
import { BacklogView } from './views/BacklogView'
import { DeadlinesView } from './views/DeadlinesView'
import { TeamView } from './views/TeamView'
import { AgendaView } from './views/AgendaView'
import { MyDayView } from './views/MyDayView'
import { CardMenu } from './components/CardMenu'
import { FocusMini, FocusMode, useFocusEngine, useFocusWidgetBridge } from './components/FocusMode'
import { CardDetail } from './components/CardDetail'
import { Settings } from './components/Settings'
import { CommandPalette } from './components/CommandPalette'
import { ArchiveModal } from './components/ArchiveModal'
import { ProfilePrompt } from './components/ProfilePrompt'
import { AskHost, confirmDeleteCard, Toasts } from './components/ui'
import { moveSelectedCard, moveSelection } from './nav'
import { isTyping, matches } from './shortcuts'
import type { WorkspaceSettings } from '@shared/types'

type Look = Pick<WorkspaceSettings, 'theme' | 'accent' | 'fontSize'>
const LOOK_KEY = 'lastLook'

/** Het uiterlijk van de laatst geopende organisatie, zodat het startscherm (zonder organisatie) er net zo uitziet. */
function lastLook(): Partial<Look> | undefined {
  try {
    return JSON.parse(localStorage.getItem(LOOK_KEY) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

/** Eén melding als er op GitHub een nieuwere versie staat, met een knop naar de downloadpagina. */
function useUpdateNotice(): void {
  const toast = useStore((s) => s.toast)
  useEffect(() => {
    const t = setTimeout(() => {
      void window.api.app
        .checkUpdate()
        .then((u) => {
          if (u) toast(`Er is een nieuwe versie van Kanban MD: ${u.version}`, { label: 'Downloaden', run: () => void window.api.shell.openExternal(u.url) })
        })
        .catch(() => undefined)
    }, 4000)
    return () => clearTimeout(t)
  }, [toast])
}

function useTheme(settings: WorkspaceSettings | undefined): void {
  const prefersDark = useMemo(() => window.matchMedia('(prefers-color-scheme: dark)'), [])
  useEffect(() => {
    const root = document.documentElement
    if (settings) {
      try {
        const look: Look = { theme: settings.theme, accent: settings.accent, fontSize: settings.fontSize }
        localStorage.setItem(LOOK_KEY, JSON.stringify(look))
      } catch {
        /* negeren */
      }
    }
    const apply = (): void => {
      const s = settings ?? lastLook()
      const theme = s?.theme ?? 'system'
      const base = theme === 'system' ? (prefersDark.matches ? 'dark' : 'light') : theme
      root.dataset.theme = base
      void window.api.app.theme(theme).catch(() => undefined)
      root.style.cssText = ''
      root.style.setProperty('--accent', s?.accent ?? '#5b6cff')
      root.style.setProperty('--font-size', `${s?.fontSize ?? 14}px`)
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
      if (modalOpen || s.focusOpen) return
      if (matches(e, sc.myDay)) {
        e.preventDefault()
        s.setMyDay(!s.myDay)
        return
      }
      if (s.myDay || s.agenda) return
      if (matches(e, sc.focus)) {
        e.preventDefault()
        s.openFocus()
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
          if (c) void confirmDeleteCard(c.title).then((ok) => void (ok && s.deleteCard(sel)))
        } else if (e.key === 'Escape' && sel) s.selectCard(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export default function App(): JSX.Element {
  const { ws, loading, board, view, openCardId, modal, init, focusOpen, myDay, agenda, profile } = useStore()
  // "Later" bij het profiel aanmaken geldt tot de app opnieuw start
  const [profileLater, setProfileLater] = useState(false)
  useFocusEngine()
  useTheme(ws?.settings)
  // na useTheme, zodat het widget de net gekozen kleuren krijgt
  useFocusWidgetBridge()
  useShortcuts()
  useEffect(() => {
    void init()
  }, [init])
  useUpdateNotice()

  if (loading) return <div className="splash">Laden…</div>
  if (!ws)
    return (
      <>
        <Welcome />
        <Toasts />
        <AskHost />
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
        ) : agenda ? (
          <div className="view">
            <AgendaView />
          </div>
        ) : board ? (
          <>
            <Toolbar />
            <div className="view">
              {view === 'board' && <BoardView />}
              {view === 'list' && <ListView />}
              {view === 'calendar' && <CalendarView />}
              {view === 'backlog' && board.meta.settings.sprintsEnabled && <BacklogView />}
              {view === 'deadlines' && <DeadlinesView />}
              {view === 'team' && <TeamView />}
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h2>Geen bord geselecteerd</h2>
            <p>Maak links met <b>＋ Nieuw bord</b> een bord aan.</p>
          </div>
        )}
      </main>
      {openCardId && board && <CardDetail key={openCardId} />}
      {(modal === 'settings' || modal === 'boardSettings') && <Settings />}
      {modal === 'palette' && <CommandPalette />}
      {modal === 'archive' && <ArchiveModal />}
      {focusOpen && <FocusMode />}
      {!profile && !modal && !profileLater && <ProfilePrompt onClose={() => setProfileLater(true)} />}
      <FocusMini />
      <CardMenu />
      <Toasts />
      <AskHost />
    </div>
  )
}

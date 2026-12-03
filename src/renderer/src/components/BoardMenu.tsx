import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { BoardSummary } from '@shared/types'
import { useStore } from '../store'
import { dropdownOpen } from './ui'

export const BOARD_ICONS = ['▤', '🚀', '💼', '🏠', '📚', '🎯', '🛠', '🎨', '💡', '🧪', '📦', '🌱', '🔥', '⭐', '🎮', '🧭']

/** Contextmenu voor een bord in de zijbalk (rechtsklik / twee-vingerklik of de ⋯-knop). */
export function BoardMenu(props: { board: BoardSummary; x: number; y: number; onClose(): void; onRename(): void }): JSX.Element {
  const { board } = props
  const s = useStore.getState()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: props.x, top: props.y })
  const [confirmDelete, setConfirmDelete] = useState(false)

  // binnen het venster houden
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({
      left: Math.min(props.x, window.innerWidth - r.width - 8),
      top: Math.min(props.y, window.innerHeight - r.height - 8)
    })
  }, [props.x, props.y, confirmDelete])

  useEffect(() => {
    const down = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) props.onClose()
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !dropdownOpen()) {
        e.stopPropagation()
        props.onClose()
      }
    }
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', props.onClose)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', props.onClose)
    }
  }, [props.onClose])

  const run = (fn: () => void) => () => {
    props.onClose()
    fn()
  }
  const openSettings = async (tab: string): Promise<void> => {
    if (useStore.getState().boardSlug !== board.slug) await s.selectBoard(board.slug)
    s.setModal('boardSettings', tab)
  }

  return (
    <div className="menu context-menu" ref={ref} style={{ left: pos.left, top: pos.top }} onContextMenu={(e) => e.preventDefault()}>
      <div className="context-title">
        <span>{board.icon || '▤'}</span> {board.title}
      </div>
      {confirmDelete ? (
        <div className="confirm-box">
          <p>
            Bord <strong>{board.title}</strong> met {board.cardCount} kaart{board.cardCount === 1 ? '' : 'en'} verwijderen?
          </p>
          <p className="muted small">Het bord gaat naar de prullenbak (.trash) van deze organisatie en is daar terug te halen.</p>
          <div className="row">
            <button className="btn small" onClick={() => setConfirmDelete(false)}>
              Annuleren
            </button>
            <button className="btn small danger-solid" autoFocus onClick={run(() => void s.deleteBoard(board.slug))}>
              Verwijderen
            </button>
          </div>
        </div>
      ) : (
        <>
          <button onClick={run(() => void s.selectBoard(board.slug))}>↗ Openen</button>
          <button onClick={run(props.onRename)}>✎ Hernoemen</button>
          <div className="icon-row">
            {BOARD_ICONS.map((i) => (
              <button
                key={i}
                className={`icon-choice ${(board.icon || '▤') === i ? 'active' : ''}`}
                title="Icoon kiezen"
                onClick={run(() => void s.renameBoard(board.slug, board.title, i === '▤' ? '' : i))}
              >
                {i}
              </button>
            ))}
          </div>
          <hr />
          <button onClick={run(() => void s.duplicateBoard(board.slug, true))}>⧉ Dupliceren met kaarten</button>
          <button onClick={run(() => void s.duplicateBoard(board.slug, false))} title="Zelfde kolommen, labels en velden, zonder kaarten">
            ⧉ Dupliceren als leeg bord
          </button>
          <hr />
          <button
            onClick={run(async () => {
              const data = await window.api.boards.load(board.slug)
              const on = !data.meta.settings.sprintsEnabled
              await window.api.boards.saveMeta({ ...data.meta, settings: { ...data.meta.settings, sprintsEnabled: on } })
              if (useStore.getState().boardSlug !== board.slug) await s.selectBoard(board.slug)
              else await s.reloadBoard()
              if (on) s.setView('backlog')
              s.toast(on ? 'Sprints aangezet: plan je werk in de Sprints-tab' : 'Sprints uitgezet (je sprints blijven bewaard)')
            })}
          >
            🏃 Sprints aan/uit
          </button>
          <button onClick={run(() => void openSettings('board'))}>⚙ Bordinstellingen</button>
          <button onClick={run(() => void openSettings('columns'))}>▥ Kolommen beheren</button>
          <button onClick={run(() => void window.api.boards.exportMarkdown(board.slug).then((p) => p && s.toast(`Geëxporteerd naar ${p}`)))}>
            ⤓ Exporteren als Markdown
          </button>
          <button onClick={run(() => void window.api.boards.reveal(board.slug))}>📂 Map openen in Verkenner</button>
          <hr />
          <button className="danger" onClick={() => setConfirmDelete(true)}>
            🗑 Verwijderen…
          </button>
        </>
      )}
    </div>
  )
}

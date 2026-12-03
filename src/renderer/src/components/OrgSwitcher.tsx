import { useEffect, useRef, useState } from 'react'
import type { WorkspaceRef } from '@shared/types'
import { useStore } from '../store'
import { initials, textColorFor } from './ui'

/** Logo-tegel van een organisatie/werkruimte: emoji-icoon of initialen op de eigen kleur; 👥 = gedeeld. */
export function OrgBadge(props: { name: string; color: string; icon?: string; size?: number; shared?: boolean }): JSX.Element {
  const size = props.size ?? 28
  return (
    <span
      className={`org-badge ${props.shared ? 'is-shared' : ''}`}
      style={{ width: size, height: size, background: props.color, color: textColorFor(props.color), fontSize: props.icon ? size * 0.55 : size * 0.4 }}
      title={props.shared ? 'Gedeelde organisatie' : undefined}
    >
      {props.icon || initials(props.name) || '?'}
      {props.shared && (
        <span className="org-shared" style={{ fontSize: Math.max(8, size * 0.36) }} aria-label="gedeeld">
          👥
        </span>
      )}
    </span>
  )
}

export function OrgSwitcher(props: { collapsed: boolean }): JSX.Element | null {
  const ws = useStore((s) => s.ws)
  const { openWorkspace, createWorkspace, pickWorkspace, setModal } = useStore.getState()
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<WorkspaceRef[]>([])
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) void window.api.workspace.recent().then(setList)
  }, [open, ws])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  // sneltoets (Ctrl+O) opent deze lijst
  useEffect(() => {
    const onOpen = (): void => setOpen(true)
    window.addEventListener('kanban:switch-org', onOpen)
    return () => window.removeEventListener('kanban:switch-org', onOpen)
  }, [])

  if (!ws) return null
  const s = ws.settings
  const name = s.orgName || ws.path.split(/[\\/]/).pop() || 'Werkruimte'

  return (
    <div className="org-switcher" ref={ref}>
      <button
        className="org-current"
        onClick={() => setOpen(!open)}
        title={`${name}${s.shared ? ' (gedeeld)' : ''}\n${ws.path}\nKlik om van organisatie te wisselen`}
      >
        <OrgBadge name={name} color={s.orgColor} icon={s.orgIcon} shared={s.shared} />
        {!props.collapsed && (
          <>
            <span className="org-name">{name}</span>
            <span className="muted">▾</span>
          </>
        )}
      </button>
      {open && (
        <div className="menu org-menu">
          <div className="sidebar-section">Organisaties / werkruimtes</div>
          {list.map((w) => (
            <div key={w.path} className={`org-item ${w.path === ws.path ? 'active' : ''}`}>
              <button
                className="org-item-main"
                title={w.path}
                onClick={() => {
                  setOpen(false)
                  if (w.path !== ws.path) void openWorkspace(w.path)
                }}
              >
                <OrgBadge name={w.name} color={w.color} icon={w.icon} shared={w.shared} size={24} />
                <span className="org-item-text">
                  <span>
                    {w.name}
                    {w.shared && <span className="muted small"> · gedeeld</span>}
                  </span>
                  <span className="muted small">{w.path}</span>
                </span>
                {w.path === ws.path && <span>✓</span>}
              </button>
              {w.path !== ws.path && (
                <button
                  className="icon-btn small"
                  title="Uit deze lijst halen (bestanden blijven staan)"
                  onClick={async () => {
                    await window.api.workspace.forget(w.path)
                    setList(await window.api.workspace.recent())
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          <hr />
          <button onClick={() => { setOpen(false); void createWorkspace() }}>＋ Nieuwe organisatie…</button>
          <button onClick={() => { setOpen(false); void pickWorkspace() }}>📂 Bestaande map openen…</button>
          <button onClick={() => { setOpen(false); setModal('settings', 'general') }}>✎ Naam, kleur en icoon van "{name}"</button>
        </div>
      )}
    </div>
  )
}

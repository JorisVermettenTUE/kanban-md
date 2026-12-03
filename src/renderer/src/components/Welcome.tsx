import { useEffect, useState } from 'react'
import type { WorkspaceRef } from '@shared/types'
import { useStore } from '../store'
import { OrgBadge } from './OrgSwitcher'

export function Welcome(): JSX.Element {
  const pick = useStore((s) => s.pickWorkspace)
  const open = useStore((s) => s.openWorkspace)
  const create = useStore((s) => s.createWorkspace)
  const [recent, setRecent] = useState<WorkspaceRef[]>([])
  useEffect(() => {
    void window.api.workspace.recent().then(setRecent)
  }, [])
  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="logo">▦</div>
        <h1>Kanban MD</h1>
        <p className="muted">
          Een lokaal Kanban-bord. Alles wordt opgeslagen als gewone <strong>Markdown-bestanden</strong> in een map die jij
          kiest: leesbaar, doorzoekbaar en geschikt voor git of OneDrive.
        </p>
        <p className="muted small">
          Tip: maak een aparte werkruimte per organisatie, bijvoorbeeld <strong>Werk</strong>, <strong>TU/e</strong> en{' '}
          <strong>Persoonlijk</strong>. Elke werkruimte is een eigen map met eigen borden; je wisselt er linksboven tussen.
        </p>
        <div className="row center">
          <button className="btn primary big" onClick={() => void create()}>
            ＋ Nieuwe organisatie
          </button>
          <button className="btn big" onClick={() => void pick()}>
            📂 Bestaande map openen
          </button>
        </div>
        {recent.length > 0 && (
          <div className="recent">
            <h3>Jouw organisaties</h3>
            {recent.map((r) => (
              <button key={r.path} className="recent-item" onClick={() => void open(r.path)} title={r.path}>
                <OrgBadge name={r.name} color={r.color} icon={r.icon} shared={r.shared} size={32} />
                <span className="org-item-text">
                  <span>{r.name}</span>
                  <span className="muted small">{r.path}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

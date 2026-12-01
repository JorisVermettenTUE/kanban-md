import { useEffect, useState } from 'react'
import { useStore } from '../store'

export function Welcome(): JSX.Element {
  const pick = useStore((s) => s.pickWorkspace)
  const open = useStore((s) => s.openWorkspace)
  const [recent, setRecent] = useState<string[]>([])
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
        <button className="btn primary big" onClick={() => void pick()}>
          📂 Map kiezen of aanmaken
        </button>
        {recent.length > 0 && (
          <div className="recent">
            <h3>Recent geopend</h3>
            {recent.map((r) => (
              <button key={r} className="recent-item" onClick={() => void open(r)} title={r}>
                <span>📁 {r.split(/[\\/]/).pop()}</span>
                <span className="muted small">{r}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

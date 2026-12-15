import { useCallback, useEffect, useState } from 'react'
import type { WorkspaceRef } from '@shared/types'
import { useStore } from '../store'
import { OrgBadge } from './OrgSwitcher'
import { OrgDeleteModal, OrgEditModal } from './OrgDialogs'
import { ProfilePrompt } from './ProfilePrompt'
import { Avatar } from './ui'

/** Jij, rechtsboven: je foto en naam; klik om je profiel te bewerken. */
function ProfileChip(props: { onClick(): void }): JSX.Element {
  const profile = useStore((s) => s.profile)
  if (!profile)
    return (
      <button className="me-chip empty" onClick={props.onClick} title="Eén keer, voor al je organisaties">
        <span className="me-chip-empty-avatar">👤</span>
        <span className="me-chip-text">
          <strong>Maak je profiel</strong>
          <span className="muted small">Naam, foto en kleur</span>
        </span>
      </button>
    )
  return (
    <button className="me-chip" onClick={props.onClick} title="Je profiel bewerken (geldt voor al je organisaties)">
      <Avatar name={profile.name} color={profile.color} size={36} />
      <span className="me-chip-text">
        <strong>{profile.name}</strong>
        <span className="muted small">{profile.role || 'Profiel bewerken'}</span>
      </span>
      <span className="me-chip-edit" aria-hidden>
        ✎
      </span>
    </button>
  )
}

export function Welcome(): JSX.Element {
  const pick = useStore((s) => s.pickWorkspace)
  const open = useStore((s) => s.openWorkspace)
  const profile = useStore((s) => s.profile)
  const [recent, setRecent] = useState<WorkspaceRef[]>([])
  const [editProfile, setEditProfile] = useState(false)
  const [editing, setEditing] = useState<WorkspaceRef | null>(null)
  const [deleting, setDeleting] = useState<WorkspaceRef | null>(null)
  const reload = useCallback(() => void window.api.workspace.recent().then(setRecent), [])
  useEffect(reload, [reload])
  // organisaties slepen om de volgorde te veranderen
  const [dragPath, setDragPath] = useState<string | null>(null)
  const [over, setOver] = useState<{ path: string; after: boolean } | null>(null)
  const dropOrg = (): void => {
    const from = dragPath
    const target = over
    setDragPath(null)
    setOver(null)
    if (!from || !target || from === target.path) return
    const rest = recent.filter((r) => r.path !== from)
    const i = rest.findIndex((r) => r.path === target.path)
    rest.splice(i + (target.after ? 1 : 0), 0, recent.find((r) => r.path === from)!)
    setRecent(rest)
    void window.api.workspace.reorder(rest.map((r) => r.path)).catch(reload)
  }

  const addButton = (
    <button className={`btn big ${recent.length ? 'add-org' : 'primary'}`} onClick={() => void pick()}>
      ＋ Organisatie toevoegen
    </button>
  )
  const addHelp = (
    <p className="muted small welcome-pick-help">
      Kies een map. Een <strong>lege map</strong> wordt een nieuwe organisatie; een map met een <strong>bestaande organisatie</strong>{' '}
      (bijvoorbeeld een gedeelde OneDrive-map) wordt gewoon geopend.
    </p>
  )

  return (
    <div className="welcome">
      <div className="welcome-top">
        <ProfileChip onClick={() => setEditProfile(true)} />
      </div>
      <div className="welcome-card">
        <div className="logo">▦</div>
        <h1>{profile ? `Hoi ${profile.name.split(' ')[0]}` : 'Kanban MD'}</h1>
        {recent.length > 0 ? (
          <p className="muted">Kies een organisatie om verder te werken.</p>
        ) : (
          <>
            <p className="muted">
              Een lokaal Kanban-bord. Alles wordt opgeslagen als gewone <strong>Markdown-bestanden</strong> in een map die jij kiest:
              leesbaar, doorzoekbaar en geschikt voor git of OneDrive.
            </p>
            <p className="muted small">
              Tip: maak een aparte organisatie per onderdeel van je leven, bijvoorbeeld <strong>Werk</strong>, <strong>TU/e</strong> en{' '}
              <strong>Persoonlijk</strong>. Elke organisatie is een eigen map met eigen borden; je wisselt er linksboven tussen.
            </p>
            {addButton}
            {addHelp}
          </>
        )}

        {recent.length > 0 && (
          <div className="recent">
            <h3>Jouw organisaties</h3>
            {recent.map((r) => (
              <div
                key={r.path}
                className={`recent-item org-row ${dragPath === r.path ? 'dragging' : ''} ${
                  over?.path === r.path && dragPath !== r.path ? (over.after ? 'drop-after' : 'drop-before') : ''
                }`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', r.name)
                  setDragPath(r.path)
                }}
                onDragEnd={() => {
                  setDragPath(null)
                  setOver(null)
                }}
                onDragOver={(e) => {
                  if (!dragPath) return
                  e.preventDefault()
                  const box = e.currentTarget.getBoundingClientRect()
                  const after = e.clientY > box.top + box.height / 2
                  if (over?.path !== r.path || over.after !== after) setOver({ path: r.path, after })
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  dropOrg()
                }}
              >
                <button className="org-row-main" onClick={() => void open(r.path)} title={`${r.path}\nKlik om te openen · sleep om de volgorde te veranderen`}>
                  <OrgBadge name={r.name} color={r.color} icon={r.icon} shared={r.shared} size={32} />
                  <span className="org-item-text">
                    <span>
                      {r.name}
                      {r.shared && <span className="muted small"> · gedeeld</span>}
                    </span>
                    <span className="muted small">{r.path}</span>
                  </span>
                </button>
                <span className="org-row-actions">
                  <button className="icon-btn" title="Naam, kleur en icoon" onClick={() => setEditing(r)}>
                    ✎
                  </button>
                  <button className="icon-btn" title="Uit de lijst halen of verwijderen…" onClick={() => setDeleting(r)}>
                    🗑
                  </button>
                </span>
              </div>
            ))}
            {addButton}
            {addHelp}
          </div>
        )}
      </div>
      {editProfile && <ProfilePrompt initial={profile} onClose={() => setEditProfile(false)} />}
      {editing && <OrgEditModal org={editing} onClose={() => setEditing(null)} onSaved={reload} />}
      {deleting && (
        <OrgDeleteModal
          org={deleting}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setDeleting(null)
            reload()
          }}
        />
      )}
    </div>
  )
}

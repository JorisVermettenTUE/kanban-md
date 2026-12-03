import { useState } from 'react'
import type { WorkspaceRef } from '@shared/types'
import { useStore } from '../store'
import { OrgBadge, ORG_ICONS } from './OrgSwitcher'
import { ColorPicker, Modal } from './ui'

const folderName = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p

/** Naam, kleur en icoon van een organisatie aanpassen, ook als hij niet geopend is (bv. vanaf het startscherm). */
export function OrgEditModal(props: { org: WorkspaceRef; onClose(): void; onSaved(): void }): JSX.Element {
  const toast = useStore((s) => s.toast)
  const fallback = folderName(props.org.path)
  const [name, setName] = useState(props.org.name === fallback ? '' : props.org.name)
  const [color, setColor] = useState(props.org.color)
  const [icon, setIcon] = useState(props.org.icon)
  const [busy, setBusy] = useState(false)
  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.api.workspace.updateOrg(props.org.path, { orgName: name.trim(), orgColor: color, orgIcon: icon })
      props.onSaved()
      props.onClose()
    } catch (e) {
      toast(`Opslaan lukte niet: ${e instanceof Error ? e.message : String(e)}`)
      setBusy(false)
    }
  }
  return (
    <Modal onClose={props.onClose} title="✎ Organisatie bewerken" className="org-edit">
      <div className="modal-body form">
        <div className="row">
          <OrgBadge name={name.trim() || fallback} color={color} icon={icon} shared={props.org.shared} size={44} />
          <label style={{ flex: 1 }}>
            Naam
            <input
              className="input"
              autoFocus
              placeholder={fallback}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void save()}
            />
          </label>
        </div>
        <div>
          <div className="prop-label">Kleur</div>
          <ColorPicker value={color} onChange={(v) => setColor(v || '#5b6cff')} />
        </div>
        <div>
          <div className="prop-label">Icoon (leeg = initialen)</div>
          <div className="swatches">
            <button className={`swatch icon ${!icon ? 'active' : ''}`} onClick={() => setIcon('')}>
              Aa
            </button>
            {ORG_ICONS.map((i) => (
              <button key={i} className={`swatch icon ${icon === i ? 'active' : ''}`} onClick={() => setIcon(i)}>
                {i}
              </button>
            ))}
          </div>
        </div>
        <p className="muted small">
          Map: <code className="path">{props.org.path}</code>
          {props.org.shared && <> · Gedeeld: de anderen zien de nieuwe naam en kleur ook.</>}
        </p>
      </div>
      <div className="modal-foot">
        <span className="spacer" />
        <button className="btn" onClick={props.onClose}>
          Annuleren
        </button>
        <button className="btn primary" disabled={busy} onClick={() => void save()}>
          Opslaan
        </button>
      </div>
    </Modal>
  )
}

/**
 * Organisatie verwijderen: alleen uit je lijst halen (map blijft staan), of de hele map naar de Prullenbak.
 * `onDone(trashed)` na afloop; de aanroeper ververst de lijst of sluit de geopende organisatie.
 */
export function OrgDeleteModal(props: { org: WorkspaceRef; onClose(): void; onDone(trashed: boolean): void }): JSX.Element {
  const toast = useStore((s) => s.toast)
  const { org } = props
  const [mode, setMode] = useState<'forget' | 'trash'>('forget')
  const [sure, setSure] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const blocked = mode === 'trash' && org.shared && !sure
  const go = async (): Promise<void> => {
    setBusy(true)
    setError('')
    if (mode === 'forget') {
      await window.api.workspace.forget(org.path)
      toast(`"${org.name}" staat niet meer in je lijst; de map is blijven staan`)
      props.onDone(false)
      return
    }
    const res = await window.api.workspace.trash(org.path)
    if (!res.ok) {
      setError(res.error ?? 'Verwijderen lukte niet')
      setBusy(false)
      return
    }
    toast(`"${org.name}" is verwijderd. Je vindt de map nog in de Prullenbak van Windows.`)
    props.onDone(true)
  }
  return (
    <Modal onClose={props.onClose} title={`Organisatie verwijderen`} className="org-delete">
      <div className="modal-body form">
        <div className="org-delete-head">
          <OrgBadge name={org.name} color={org.color} icon={org.icon} shared={org.shared} size={40} />
          <span className="org-item-text">
            <strong>{org.name}</strong>
            <span className="muted small">{org.path}</span>
          </span>
        </div>
        <label className={`choice ${mode === 'forget' ? 'active' : ''}`}>
          <input type="radio" name="org-delete" checked={mode === 'forget'} onChange={() => setMode('forget')} />
          <span>
            <strong>Alleen uit de lijst halen</strong>
            <span className="muted small">
              De map met alle borden blijft staan. Je kunt hem later weer openen met <b>＋ Organisatie toevoegen</b>.
            </span>
          </span>
        </label>
        <label className={`choice danger-choice ${mode === 'trash' ? 'active' : ''}`}>
          <input type="radio" name="org-delete" checked={mode === 'trash'} onChange={() => setMode('trash')} />
          <span>
            <strong>Helemaal verwijderen</strong>
            <span className="muted small">
              De map met alle borden, kaarten en bijlagen gaat naar de Prullenbak van Windows. Daar kun je hem nog terugzetten.
            </span>
          </span>
        </label>
        {mode === 'trash' && org.shared && (
          <div className="share-warn">
            ⚠ Deze organisatie is <b>gedeeld</b>. Verwijder je de map, dan verdwijnt hij ook bij iedereen met wie je hem deelt. Wil je er
            alleen zelf mee stoppen? Kies dan <b>Alleen uit de lijst halen</b>.
            <label className="check-row">
              <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
              Ja, ook voor de anderen verwijderen
            </label>
          </div>
        )}
        {error && <div className="share-warn">{error}</div>}
      </div>
      <div className="modal-foot">
        <span className="spacer" />
        <button className="btn" onClick={props.onClose}>
          Annuleren
        </button>
        <button className={`btn ${mode === 'trash' ? 'danger-solid' : 'primary'}`} disabled={busy || blocked} onClick={() => void go()}>
          {mode === 'trash' ? 'Naar de Prullenbak' : 'Uit de lijst halen'}
        </button>
      </div>
    </Modal>
  )
}

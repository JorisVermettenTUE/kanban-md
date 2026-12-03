import { useState } from 'react'
import { useStore } from '../store'
import { Modal } from './ui'

/** Bij een gedeelde organisatie zonder naam: vraag eenmalig hoe je heet (voor opmerkingen, toewijzen en Mijn dag). */
export function NamePrompt(props: { onLater(): void }): JSX.Element {
  const ws = useStore((s) => s.ws!)
  const save = useStore((s) => s.saveSettings)
  const [name, setName] = useState('')
  const org = ws.settings.orgName || ws.path.split(/[\\/]/).pop() || 'deze organisatie'
  const submit = (): void => {
    const n = name.trim()
    if (n) void save({ ...ws.settings, userName: n })
  }
  return (
    <Modal onClose={props.onLater} title="👋 Hoe heet je?" className="name-prompt">
      <div className="form">
        <p>
          <strong>{org}</strong> is een gedeelde organisatie. Met je naam zien anderen wie een opmerking schreef, kun je kaarten aan jezelf
          toewijzen en heb je je eigen Mijn dag.
        </p>
        <input
          className="input"
          autoFocus
          placeholder="Je naam, bv. Sanne"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <p className="muted small">Gebruik dezelfde naam als in de Team-tab van de borden. Je naam staat alleen op deze pc en is later te wijzigen bij Instellingen → Algemeen.</p>
        <div className="row">
          <span className="spacer" />
          <button className="btn" onClick={props.onLater}>
            Later
          </button>
          <button className="btn primary" disabled={!name.trim()} onClick={submit}>
            Opslaan
          </button>
        </div>
      </div>
    </Modal>
  )
}

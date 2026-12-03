import { useState } from 'react'
import type { TeamMember } from '@shared/types'
import { useStore } from '../store'
import { Modal } from './ui'
import { defaultColor, PersonFields } from './PersonFields'

/** Eenmalig je profiel aanmaken: geldt voor al je organisaties, en je staat ermee in elk team. */
export function ProfilePrompt(props: { onLater(): void }): JSX.Element {
  const save = useStore((s) => s.saveProfile)
  const [p, setP] = useState<TeamMember>({ name: '' })
  const name = p.name.trim()
  const submit = (): void => {
    if (name) void save({ ...p, name, color: p.color || defaultColor(name) })
  }
  return (
    <Modal onClose={props.onLater} title="👋 Maak je profiel" className="profile-prompt">
      <div className="modal-body form">
        <p className="muted small">
          Eén keer, voor al je organisaties. Je staat ermee in het team van elk bord, anderen zien wie een opmerking schreef en je hebt je
          eigen Mijn dag. Alleen de naam is nodig; de rest kan later.
        </p>
        <PersonFields value={p} onChange={setP} onEnter={submit} withColor autoFocus namePlaceholder="Je naam, bv. Sanne" />
      </div>
      <div className="modal-foot">
        <span className="spacer" />
        <button className="btn" onClick={props.onLater}>
          Later
        </button>
        <button className="btn primary" disabled={!name} onClick={submit}>
          Profiel opslaan
        </button>
      </div>
    </Modal>
  )
}

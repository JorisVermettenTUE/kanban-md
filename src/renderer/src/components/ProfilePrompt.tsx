import { useState } from 'react'
import type { TeamMember } from '@shared/types'
import { cleanMember } from '@shared/util'
import { useStore } from '../store'
import { Modal } from './ui'
import { defaultColor, PersonFields } from './PersonFields'

/**
 * Je profiel aanmaken (eenmalig) of bewerken. Geldt voor al je organisaties: je staat ermee in elk team.
 * Zonder `initial` = aanmaken (met "Later"), met `initial` = bewerken.
 */
export function ProfilePrompt(props: { initial?: TeamMember | null; onClose(): void }): JSX.Element {
  const save = useStore((s) => s.saveProfile)
  const toast = useStore((s) => s.toast)
  const editing = !!props.initial
  const [p, setP] = useState<TeamMember>(props.initial ?? { name: '' })
  const name = p.name.trim()
  const changed = !editing || JSON.stringify(cleanMember(p)) !== JSON.stringify(cleanMember(props.initial!))
  const submit = async (): Promise<void> => {
    if (!name || !changed) return
    if (await save({ ...p, name, color: p.color || defaultColor(name) })) {
      if (editing) toast('Profiel opgeslagen: bijgewerkt in al je organisaties')
      props.onClose()
    }
  }
  return (
    <Modal onClose={props.onClose} title={editing ? '👤 Je profiel' : '👋 Maak je profiel'} className="profile-prompt">
      <div className="modal-body form">
        <p className="muted small">
          {editing
            ? 'Je profiel geldt voor al je organisaties: je staat ermee in het team van elk bord.'
            : 'Eén keer, voor al je organisaties. Je staat ermee in het team van elk bord, anderen zien wie een opmerking schreef en je hebt je eigen Mijn dag. Alleen de naam is nodig; de rest kan later.'}
        </p>
        <PersonFields value={p} onChange={setP} onEnter={() => void submit()} withColor withPhoto autoFocus namePlaceholder="Je naam, bv. Sanne" />
        {editing && name && name !== props.initial!.name && (
          <p className="muted small">Je kaarten, afspraken en Mijn dag gaan mee naar de nieuwe naam, in al je organisaties.</p>
        )}
      </div>
      <div className="modal-foot">
        <span className="spacer" />
        <button className="btn" onClick={props.onClose}>
          {editing ? 'Annuleren' : 'Later'}
        </button>
        <button className="btn primary" disabled={!name || !changed} onClick={() => void submit()}>
          {editing ? 'Opslaan' : 'Profiel opslaan'}
        </button>
      </div>
    </Modal>
  )
}

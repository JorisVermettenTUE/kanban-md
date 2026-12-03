import type { TeamMember } from '@shared/types'
import { Avatar, ColorPicker, hueFor, SWATCHES } from './ui'

export const ROLES = ['Projectleider', 'Ontwikkelaar', 'Ontwerper', 'Tester', 'Onderzoeker', 'Student', 'Begeleider', 'Docent', 'Opdrachtgever', 'Klant', 'Collega']

// alleen heldere kleuren als standaard (geen grijs/zwart)
const BRIGHT = SWATCHES.filter((c) => !['#8b93a7', '#7e868c', '#333333'].includes(c))
export function defaultColor(name: string): string {
  return BRIGHT[hueFor(name) % BRIGHT.length]
}

/** Velden van een persoon: naam, rol, e-mail, telefoon, notitie en (voor teamleden en je profiel) een kleur. */
export function PersonFields(props: {
  value: TeamMember
  onChange(p: TeamMember): void
  onEnter?(): void
  withColor?: boolean
  autoFocus?: boolean
  namePlaceholder?: string
}): JSX.Element {
  const p = props.value
  const set = (patch: Partial<TeamMember>): void => props.onChange({ ...p, ...patch })
  const name = p.name.trim()
  return (
    <>
      <div className="row">
        {props.withColor && <Avatar name={name || '?'} size={44} color={p.color || (name ? defaultColor(name) : undefined)} />}
        <label style={{ flex: 1 }}>
          Naam
          <input
            className="input"
            autoFocus={props.autoFocus}
            placeholder={props.namePlaceholder}
            value={p.name}
            onChange={(e) => set({ name: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && props.onEnter?.()}
          />
        </label>
      </div>
      <label>
        Rol / functie
        <input className="input" list="roles" value={p.role ?? ''} onChange={(e) => set({ role: e.target.value })} />
        <datalist id="roles">
          {ROLES.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
      </label>
      <div className="row">
        <label style={{ flex: 1 }}>
          E-mail
          <input className="input" type="email" value={p.email ?? ''} onChange={(e) => set({ email: e.target.value })} />
        </label>
        <label style={{ flex: 1 }}>
          Telefoon
          <input className="input" type="tel" value={p.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} placeholder="06 12345678" />
        </label>
      </div>
      <label>
        Notitie
        <textarea
          className="input"
          rows={3}
          value={p.notes ?? ''}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder="Bv. bereikbaarheid, kamernummer, voorkeur voor Teams…"
        />
      </label>
      {props.withColor && (
        <div>
          <div className="prop-label">Kleur (op kaarten)</div>
          <ColorPicker value={p.color} onChange={(v) => set({ color: v || undefined })} />
        </div>
      )}
    </>
  )
}

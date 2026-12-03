import { useRef, useState } from 'react'
import type { TeamMember } from '@shared/types'
import { Avatar, ColorPicker, hueFor, SWATCHES } from './ui'
import { friendlyError } from '../errors'

export const ROLES = ['Projectleider', 'Ontwikkelaar', 'Ontwerper', 'Tester', 'Onderzoeker', 'Student', 'Begeleider', 'Docent', 'Opdrachtgever', 'Klant', 'Collega']

// alleen heldere kleuren als standaard (geen grijs/zwart)
const BRIGHT = SWATCHES.filter((c) => !['#8b93a7', '#7e868c', '#333333'].includes(c))
export function defaultColor(name: string): string {
  return BRIGHT[hueFor(name) % BRIGHT.length]
}

/** Afbeelding vierkant bijsnijden (midden) en verkleinen tot een kleine JPEG als data-URL. */
export async function squarePhoto(file: Blob, size = 256): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('Deze afbeelding kan niet worden gelezen. Kies een JPG, PNG of WebP.'))
      i.src = url
    })
    const s = Math.min(img.naturalWidth, img.naturalHeight)
    const c = document.createElement('canvas')
    c.width = c.height = size
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ffffff' // doorzichtige PNG: witte achtergrond
    ctx.fillRect(0, 0, size, size)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size)
    return c.toDataURL('image/jpeg', 0.88)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Grote ronde foto met "Foto kiezen" / "Weghalen"; je kunt ook een afbeelding op de cirkel slepen. */
function PhotoPicker(props: { p: TeamMember; onChange(photo: string | undefined): void }): JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const name = props.p.name.trim()
  const use = async (file: File | undefined): Promise<void> => {
    if (!file) return
    try {
      setError('')
      props.onChange(await squarePhoto(file))
    } catch (e) {
      setError(friendlyError(e))
    }
  }
  return (
    <div className="photo-picker">
      <button
        type="button"
        className={`photo-circle ${over ? 'over' : ''}`}
        title="Foto kiezen (of sleep een afbeelding hierheen)"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          void use(e.dataTransfer.files[0])
        }}
      >
        <Avatar name={name || '?'} size={76} color={props.p.color || (name ? defaultColor(name) : undefined)} photo={props.p.photo ?? null} />
        <span className="photo-overlay">📷</span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        hidden
        onChange={(e) => {
          void use(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <div className="photo-actions">
        <button type="button" className="link-btn" onClick={() => input.current?.click()}>
          {props.p.photo ? 'Andere foto' : 'Foto kiezen'}
        </button>
        {props.p.photo && (
          <button type="button" className="link-btn muted" onClick={() => props.onChange(undefined)}>
            Weghalen
          </button>
        )}
      </div>
      {error && <div className="share-warn small">{error}</div>}
    </div>
  )
}

/**
 * Velden van een persoon: naam, rol, e-mail, telefoon, notitie, (voor teamleden en je profiel) een kleur
 * en (alleen je profiel) een foto.
 */
export function PersonFields(props: {
  value: TeamMember
  onChange(p: TeamMember): void
  onEnter?(): void
  withColor?: boolean
  withPhoto?: boolean
  autoFocus?: boolean
  namePlaceholder?: string
}): JSX.Element {
  const p = props.value
  const set = (patch: Partial<TeamMember>): void => props.onChange({ ...p, ...patch })
  const name = p.name.trim()
  return (
    <>
      <div className={`row ${props.withPhoto ? 'person-head' : ''}`}>
        {props.withPhoto ? (
          <PhotoPicker p={p} onChange={(photo) => set({ photo })} />
        ) : (
          props.withColor && <Avatar name={name || '?'} size={44} color={p.color || (name ? defaultColor(name) : undefined)} />
        )}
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
          <div className="prop-label">Kleur (op kaarten{props.withPhoto ? ', als je geen foto hebt' : ''})</div>
          <ColorPicker value={p.color} onChange={(v) => set({ color: v || undefined })} />
        </div>
      )}
    </>
  )
}

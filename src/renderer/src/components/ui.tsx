import { ReactNode, useEffect, useRef, useState } from 'react'
import { useStore } from '../store'

/** Is er een dropdown of bevestigingsvraag open? Dan is Escape daarvoor, niet om het venster of menu te sluiten. */
export function dropdownOpen(): boolean {
  if (pendingAsk) return true
  // een keuzelijst die Escape zelf afhandelt (bv. kaart koppelen in het kaartvenster)
  if (document.querySelector('[data-own-escape]')) return true
  try {
    return !!document.querySelector('select:open')
  } catch {
    return false
  }
}

export function Modal(props: {
  onClose(): void
  children: ReactNode
  wide?: boolean
  className?: string
  title?: ReactNode
}): JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !dropdownOpen()) {
        e.stopPropagation()
        props.onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [props.onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={`modal ${props.wide ? 'modal-wide' : ''} ${props.className ?? ''}`} role="dialog">
        {props.title !== undefined && (
          <div className="modal-head">
            <h2>{props.title}</h2>
            <button className="icon-btn" onClick={props.onClose} title="Sluiten (Esc)">
              ✕
            </button>
          </div>
        )}
        {props.children}
      </div>
    </div>
  )
}

export function Toasts(): JSX.Element {
  const toasts = useStore((s) => s.toasts)
  const dismiss = useStore((s) => s.dismissToast)
  const focusOpen = useStore((s) => s.focusOpen)
  if (focusOpen) return <></>
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.text}</span>
          {t.action && (
            <button
              className="link-btn"
              onClick={() => {
                t.action!.run()
                dismiss(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
          <button className="icon-btn small" onClick={() => dismiss(t.id)}>
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}

/** Tekst die je kunt aanklikken om inline te bewerken. */
export function InlineEdit(props: {
  value: string
  onSave(v: string): void
  className?: string
  placeholder?: string
  autoEdit?: boolean
  multiline?: boolean
}): JSX.Element {
  const [editing, setEditing] = useState(!!props.autoEdit)
  const [draft, setDraft] = useState(props.value)
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  useEffect(() => setDraft(props.value), [props.value])
  useEffect(() => {
    if (editing) {
      ref.current?.focus()
      ref.current?.select()
    }
  }, [editing])
  const commit = (): void => {
    setEditing(false)
    const v = draft.trim()
    if (v && v !== props.value) props.onSave(v)
    else setDraft(props.value)
  }
  if (!editing)
    return (
      <span className={`inline-edit ${props.className ?? ''}`} onClick={() => setEditing(true)} title="Klik om te bewerken">
        {props.value || <span className="muted">{props.placeholder}</span>}
      </span>
    )
  const common = {
    ref,
    className: `inline-input ${props.className ?? ''}`,
    value: draft,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        commit()
      }
      if (e.key === 'Escape') {
        e.stopPropagation()
        setDraft(props.value)
        setEditing(false)
      }
    }
  }
  return props.multiline ? <textarea rows={2} {...common} /> : <input {...common} />
}

export const SWATCHES = [
  '#f31260', '#ff4ecd', '#a66cff', '#5b6cff', '#006fee', '#0ec5e8', '#17c964', '#9be15d',
  '#f5d524', '#f5a524', '#ff7a45', '#8b93a7', '#7e868c', '#333333'
]

/** Een rustig rijtje van 8 kleuren (bv. voor de cover van een kaart). */
const FEW_SWATCHES = ['#f31260', '#ff4ecd', '#a66cff', '#5b6cff', '#0ec5e8', '#17c964', '#f5d524', '#f5a524']

export function ColorPicker(props: { value?: string; onChange(v: string): void; allowNone?: boolean; few?: boolean }): JSX.Element {
  const swatches = props.few ? FEW_SWATCHES : SWATCHES
  return (
    <div className="swatches">
      {props.allowNone && (
        <button className={`swatch none ${!props.value ? 'active' : ''}`} onClick={() => props.onChange('')} title="Geen">
          ⊘
        </button>
      )}
      {swatches.map((c) => (
        <button
          key={c}
          className={`swatch ${props.value === c ? 'active' : ''}`}
          style={{ background: c }}
          onClick={() => props.onChange(c)}
          title={c}
        />
      ))}
      {!props.few && (
        <label className="swatch custom" title="Eigen kleur">
          <input type="color" value={props.value || '#888888'} onChange={(e) => props.onChange(e.target.value)} />
          +
        </label>
      )}
    </div>
  )
}

/** Klein uitklapmenu. */
export function Menu(props: { button: ReactNode; children: ReactNode; className?: string; title?: string }): JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  return (
    <div className={`menu-wrap ${props.className ?? ''}`} ref={ref}>
      <button className="icon-btn" onClick={() => setOpen(!open)} title={props.title}>
        {props.button}
      </button>
      {open && (
        <div className="menu" onClick={() => setOpen(false)}>
          {props.children}
        </div>
      )}
    </div>
  )
}

export function textColorFor(bg: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(bg)
  if (!m) return '#fff'
  const n = parseInt(m[1], 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#1a1a1a' : '#ffffff'
}

export function initials(name: string): string {
  return name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

export function hueFor(name: string): number {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

/**
 * Adres van een profielfoto voor <img>: een nieuwe foto (data-URL) zoals hij is, je eigen foto van deze pc,
 * of de foto van een teamlid in de geopende organisatie.
 */
export function photoUrl(photo: string | undefined, mine: boolean): string | undefined {
  if (!photo) return undefined
  if (photo.startsWith('data:image/')) return photo
  return `kanban://${mine ? 'me' : 'ws'}/${photo}`
}

export function Avatar(props: { name: string; size?: number; color?: string; photo?: string | null }): JSX.Element {
  const size = props.size ?? 22
  const member = useStore((s) => s.board?.meta.team.find((m) => m.name === props.name))
  const me = useStore((s) => (s.profile?.name === props.name ? s.profile : null))
  const bg = props.color ?? member?.color ?? `hsl(${hueFor(props.name)} 55% 45%)`
  // photo: null = bewust zonder foto; anders je eigen foto (van deze pc) of die van het teamlid
  const src = props.photo === null ? undefined : props.photo !== undefined ? photoUrl(props.photo, true) : me?.photo ? photoUrl(me.photo, true) : photoUrl(member?.photo, false)
  const [failed, setFailed] = useState<string | null>(null)
  const role = member?.role ?? me?.role
  return (
    <span
      className={`avatar ${src && failed !== src ? 'has-photo' : ''}`}
      title={role ? `${props.name} · ${role}` : props.name}
      style={{ width: size, height: size, fontSize: size * 0.45, background: bg, color: textColorFor(bg.startsWith('#') ? bg : '#555555') }}
    >
      {src && failed !== src ? <img src={src} alt="" draggable={false} onError={() => setFailed(src)} /> : initials(props.name)}
    </span>
  )
}

export const PRIORITY_META: Record<string, { label: string; icon: string; color: string }> = {
  low: { label: 'Laag', icon: '▽', color: '#8b93a7' },
  medium: { label: 'Normaal', icon: '◇', color: '#006fee' },
  high: { label: 'Hoog', icon: '▲', color: '#f5a524' },
  urgent: { label: 'Urgent', icon: '⚠', color: '#f31260' }
}

export function formatDate(iso: string | undefined): string {
  if (!iso) return ''
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })
}

/** "3 dec, 15:45" (jaartal alleen als het niet dit jaar is) */
export function formatDateTime(iso: string | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return `${formatDate(iso)}, ${d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}`
}

// Na "Niet meer vragen" verwijder je kaarten zonder vraag (per pc; terug aan te zetten in Instellingen).
const SKIP_DELETE_KEY = 'skipDeleteCardConfirm'
export function deleteConfirmSkipped(): boolean {
  try {
    return localStorage.getItem(SKIP_DELETE_KEY) === '1'
  } catch {
    return false
  }
}
export function setDeleteConfirmSkipped(skip: boolean): void {
  try {
    if (skip) localStorage.setItem(SKIP_DELETE_KEY, '1')
    else localStorage.removeItem(SKIP_DELETE_KEY)
  } catch {
    /* geen opslag: dan blijft de vraag gewoon komen */
  }
}

/** Eén vraag voor elke plek waar je een kaart verwijdert. Met vinkje "Niet meer vragen"; daarna meteen verwijderen. */
export function confirmDeleteCard(title: string): Promise<boolean> {
  if (deleteConfirmSkipped()) return Promise.resolve(true)
  return ask(`"${title}" verwijderen?`, {
    detail: 'De kaart en zijn bijlagen gaan naar de prullenbak (.trash). Met Ctrl+Z zet je ze terug.',
    dontAskAgain: () => setDeleteConfirmSkipped(true)
  })
}

// ----- bevestigingsvraag in de stijl van de app (in plaats van het kale Windows-venster) -----

interface Ask {
  question: string
  detail?: string
  ok: string
  danger: boolean
  /** toont een vinkje "Niet meer vragen"; wordt aangeroepen als je met het vinkje aan op ja klikt */
  dontAskAgain?: () => void
  resolve(ok: boolean): void
}
let pendingAsk: Ask | null = null
let showAsk: ((a: Ask | null) => void) | null = null

/** Stelt een ja/nee-vraag. Standaard met een rode knop "Verwijderen". */
export function ask(
  question: string,
  opts: { detail?: string; ok?: string; danger?: boolean; dontAskAgain?: () => void } = {}
): Promise<boolean> {
  return new Promise((resolve) => {
    pendingAsk?.resolve(false)
    pendingAsk = { question, detail: opts.detail, ok: opts.ok ?? 'Verwijderen', danger: opts.danger ?? true, dontAskAgain: opts.dontAskAgain, resolve }
    if (showAsk) showAsk(pendingAsk)
    else {
      pendingAsk = null
      resolve(confirm(question))
    }
  })
}

/** Toont de openstaande vraag van ask(). Eén keer in de app plaatsen. */
export function AskHost(): JSX.Element {
  const [cur, setCur] = useState<Ask | null>(null)
  const okRef = useRef<HTMLButtonElement>(null)
  const skipRef = useRef(false)
  const [skip, setSkip] = useState(false)
  skipRef.current = skip
  useEffect(() => {
    showAsk = setCur
    return () => {
      if (showAsk === setCur) showAsk = null
    }
  }, [])
  const answer = (ok: boolean): void => {
    if (ok && skipRef.current) pendingAsk?.dontAskAgain?.()
    pendingAsk?.resolve(ok)
    pendingAsk = null
    setCur(null)
  }
  useEffect(() => {
    if (!cur) return
    setSkip(false)
    okRef.current?.focus()
    // Enter = ja, Escape = nee; andere toetsen niet doorgeven aan de sneltoetsen van de app
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        e.stopImmediatePropagation()
        answer(e.key === 'Enter')
      } else if (e.key !== 'Tab') e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [cur])
  if (!cur) return <></>
  return (
    <div className="modal-backdrop ask-backdrop" onMouseDown={(e) => e.target === e.currentTarget && answer(false)}>
      <div className="modal ask" role="alertdialog" aria-label={cur.question}>
        <div className="modal-body">
          <strong className="ask-question">{cur.question}</strong>
          {cur.detail && <p className="muted small">{cur.detail}</p>}
          {cur.dontAskAgain && (
            <label className="check-row small ask-skip">
              <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} />
              Niet meer vragen
            </label>
          )}
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={() => answer(false)}>
            Annuleren
          </button>
          <button ref={okRef} className={`btn ${cur.danger ? 'danger' : 'primary'}`} onClick={() => answer(true)}>
            {cur.ok}
          </button>
        </div>
      </div>
    </div>
  )
}

/** "1 kaart" / "3 kaarten" */
export function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

export function isImage(name: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(name)
}

export function fileIcon(name: string): string {
  if (isImage(name)) return '🖼'
  if (/\.pdf$/i.test(name)) return '📕'
  if (/\.(docx?|odt|rtf)$/i.test(name)) return '📝'
  if (/\.(xlsx?|ods|csv)$/i.test(name)) return '📊'
  if (/\.(pptx?|odp)$/i.test(name)) return '📽'
  if (/\.(zip|rar|7z|tar|gz)$/i.test(name)) return '🗜'
  if (/\.(mp4|mov|avi|mkv|webm)$/i.test(name)) return '🎞'
  if (/\.(mp3|wav|ogg|flac|m4a)$/i.test(name)) return '🎵'
  if (/\.(md|txt|json|ya?ml|ts|js|py|cs|html|css)$/i.test(name)) return '📄'
  return '📎'
}

/** Schuifschakelaar met label (aan/uit). */
export function Switch(props: { on: boolean; onChange(on: boolean): void; label: React.ReactNode; title?: string }): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      className={`switch cal-toggle ${props.on ? 'on' : ''}`}
      title={props.title}
      onClick={() => props.onChange(!props.on)}
    >
      <span className="switch-track">
        <span className="switch-knob" />
      </span>
      <span className="switch-label">{props.label}</span>
    </button>
  )
}

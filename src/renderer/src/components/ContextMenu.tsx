import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dropdownOpen } from './ui'

/** Zwevend menu op muispositie dat binnen het venster blijft en sluit bij klik buiten / Esc. */
export function ContextMenu(props: { x: number; y: number; onClose(): void; children: ReactNode; className?: string; deps?: unknown[] }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: props.x, top: props.y })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({
      left: Math.max(8, Math.min(props.x, window.innerWidth - r.width - 8)),
      top: Math.max(8, Math.min(props.y, window.innerHeight - r.height - 8))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.x, props.y, ...(props.deps ?? [])])

  useEffect(() => {
    const down = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) props.onClose()
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !dropdownOpen()) {
        e.stopPropagation()
        props.onClose()
      }
    }
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', props.onClose)
    window.addEventListener('resize', props.onClose)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', props.onClose)
      window.removeEventListener('resize', props.onClose)
    }
  }, [props.onClose])

  return (
    <div
      className={`menu context-menu ${props.className ?? ''}`}
      ref={ref}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {props.children}
    </div>
  )
}

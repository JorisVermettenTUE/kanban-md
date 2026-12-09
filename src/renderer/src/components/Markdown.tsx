import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useStore } from '../store'
import { friendlyError } from '../errors'

/**
 * Markdown-weergave met:
 *  - aanklikbare checkboxen (onToggle met index)
 *  - [[wiki-links]] naar andere kaarten
 *  - ![](att:bestand.png) → bijlage van de kaart
 */
export function Markdown(props: {
  source: string
  cardId?: string
  onToggle?(index: number): void
  className?: string
}): JSX.Element {
  const board = useStore((s) => s.board)
  const boardSlug = useStore((s) => s.boardSlug)
  const openCard = useStore((s) => s.openCard)
  const toast = useStore((s) => s.toast)
  const src = props.source
    .replace(/^(\s*[-*+]\s+\[[ xX]\])[ \t]*$/gm, '$1 \u200b')
    .replace(/\[\[([^\]]+)\]\]/g, (_m, t: string) => `[${t}](wiki:${encodeURIComponent(t.trim())})`)
  let checkbox = 0

  const resolveAtt = (url: string): string => {
    if (url.startsWith('att:') && boardSlug && props.cardId)
      return window.api.attachments.url(boardSlug, props.cardId, decodeURIComponent(url.slice(4)))
    return url
  }

  return (
    <div className={`markdown ${props.className ?? ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => (/^(wiki|att|kanban|file):/i.test(url) ? url : defaultUrlTransform(url))}
        components={{
          a({ href, children }) {
            const h = href ?? ''
            if (h.startsWith('wiki:')) {
              const title = decodeURIComponent(h.slice(5))
              const target = [...(board?.cards ?? []), ...(board?.archived ?? [])].find(
                (c) => c.title.toLowerCase() === title.toLowerCase() || c.id === title
              )
              return (
                <a
                  className={`wiki-link ${target ? '' : 'missing'}`}
                  title={target ? 'Open kaart' : 'Kaart niet gevonden'}
                  onClick={(e) => {
                    e.preventDefault()
                    if (target) openCard(target.id)
                  }}
                >
                  {children}
                </a>
              )
            }
            if (h.startsWith('att:') && boardSlug && props.cardId) {
              const name = decodeURIComponent(h.slice(4))
              return (
                <a onClick={() => void window.api.attachments.open(boardSlug, props.cardId!, name)}>{children}</a>
              )
            }
            if (/^file:/i.test(h)) {
              return (
                <a
                  className="file-link"
                  title="Openen vanaf deze pc"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    window.api.shell.openFile(h).catch((err: unknown) => toast(friendlyError(err)))
                  }}
                >
                  {children}
                </a>
              )
            }
            return (
              <a
                href={h}
                onClick={(e) => {
                  e.preventDefault()
                  void window.api.shell.openExternal(h)
                }}
              >
                {children}
              </a>
            )
          },
          img({ src, alt }) {
            return <img src={resolveAtt(String(src ?? ''))} alt={alt ?? ''} />
          },
          input(p) {
            if (p.type !== 'checkbox') return <input {...p} />
            const idx = checkbox++
            return (
              <input
                type="checkbox"
                checked={!!p.checked}
                disabled={!props.onToggle}
                onChange={() => props.onToggle?.(idx)}
                onClick={(e) => e.stopPropagation()}
              />
            )
          }
        }}
      >
        {src}
      </ReactMarkdown>
    </div>
  )
}

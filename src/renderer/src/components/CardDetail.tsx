import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import CodeMirror, { EditorView, ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import type { Card, Priority } from '@shared/types'
import { PRIORITIES } from '@shared/types'
import {
  addChecklistItem,
  addComment,
  checklistStats,
  formatCommentDate,
  removeComment,
  setDescription,
  splitBody,
  toggleChecklistItem
} from '@shared/body'
import { myPlan, todayIso } from '@shared/util'
import { useStore } from '../store'
import { Markdown } from './Markdown'
import { Avatar, ColorPicker, ask, confirmDeleteCard, dropdownOpen, fileIcon, formatDate, formatDateTime, isImage, Modal, PRIORITY_META, textColorFor } from './ui'
import { AssigneePicker } from './AssigneePicker'
import { addToGoogle, addToOutlook } from '../calendar'
import { DUE_PRESETS, plusDays } from '../quickparse'

const api = window.api

export function CardDetail(): JSX.Element | null {
  const id = useStore((s) => s.openCardId)!
  const board = useStore((s) => s.board)!
  const slug = useStore((s) => s.boardSlug)!
  const ws = useStore((s) => s.ws)!
  const { openCard, updateCard, deleteCard, archiveCard, restoreCard, duplicateCard, createCard, toast } = useStore.getState()
  const card = board.cards.find((c) => c.id === id) ?? board.archived.find((c) => c.id === id)

  const latest = useCallback((): Card | undefined => {
    const b = useStore.getState().board
    return b?.cards.find((c) => c.id === id) ?? b?.archived.find((c) => c.id === id)
  }, [id])

  const patch = useCallback(
    (p: Partial<Card>, label = 'wijziging'): void => {
      const cur = latest()
      if (cur) void updateCard({ ...cur, ...p }, label)
    },
    [latest, updateCard]
  )

  // ----- beschrijving (debounced opslaan) -----
  const { description, comments } = useMemo(() => splitBody(card?.body ?? ''), [card?.body])
  const [draft, setDraft] = useState(description)
  const [editing, setEditing] = useState(!description)
  const dirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const editorRef = useRef<ReactCodeMirrorRef>(null)

  // Nieuwe tekst van buitenaf (bv. een collega of het bestand zelf) overnemen, maar nooit je eigen typwerk overschrijven
  useEffect(() => {
    if (dirty.current) return
    // je eigen opslag komt terug (spaties aan het eind worden niet bewaard): niets aan je tekst veranderen
    if (description === draftRef.current.replace(/\s+$/, '')) return
    // je bent aan het typen: je tekst niet onder je handen vervangen
    if (editorRef.current?.view?.hasFocus) return
    setDraft(description)
  }, [description])

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    if (!dirty.current) return
    dirty.current = false
    const cur = latest()
    if (cur) void updateCard({ ...cur, body: setDescription(cur.body, draftRef.current) }, 'beschrijving')
  }, [latest, updateCard])
  const draftRef = useRef(draft)
  draftRef.current = draft

  useEffect(() => () => flush(), [flush])

  const onDraft = (v: string): void => {
    setDraft(v)
    dirty.current = true
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 700)
  }

  const close = useCallback(() => {
    flush()
    openCard(null)
  }, [flush, openCard])

  // Enter sluit het kaartvenster, zolang je niet in een tekstveld aan het typen bent.
  // Een lege, onaangeroerde beschrijving telt niet als typen: zo sluit je een net gemaakte kaart meteen weer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || dropdownOpen()) return
      const el = document.activeElement as HTMLElement | null
      const inModal = !el || el === document.body || !!el.closest('.card-modal')
      if (!inModal) return
      const inEditor = !!el?.closest('.cm-editor')
      if (inEditor) {
        if (draftRef.current.trim() !== '' || dirty.current) return
      } else if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) {
        const t = (el as HTMLInputElement).type
        if (el.tagName !== 'INPUT' || !['checkbox', 'radio', 'button'].includes(t)) return
      }
      e.preventDefault()
      e.stopPropagation()
      close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [close])

  // ----- bijlagen -----
  const [dropping, setDropping] = useState(false)
  const addFiles = async (files: File[]): Promise<string[]> => {
    const cur = latest()
    if (!cur || files.length === 0) return []
    const paths = files.map((f) => api.attachments.pathForFile(f)).filter(Boolean)
    let names: string[] = []
    if (paths.length) names = await api.attachments.add(slug, cur.id, paths)
    // bestanden zonder pad (bv. uit klembord)
    for (const f of files.filter((f) => !api.attachments.pathForFile(f))) {
      const ext = f.type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'bin'
      const name = f.name && f.name !== 'image.png' ? f.name : `plakken-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`
      names.push(await api.attachments.addData(slug, cur.id, name, await f.arrayBuffer()))
    }
    const now = latest()
    if (now && names.length) {
      const firstImg = names.find(isImage)
      patch({ attachments: [...now.attachments, ...names], cover: now.cover || (firstImg ?? undefined) }, 'bijlage toevoegen')
      toast(`${names.length} bijlage(n) toegevoegd`)
    }
    return names
  }

  const onPasteEditor = async (e: ClipboardEvent): Promise<void> => {
    const files = [...(e.clipboardData?.files ?? [])]
    if (!files.length) return
    e.preventDefault()
    const names = await addFiles(files)
    const view = editorRef.current?.view
    if (view && names.length) {
      const text = names.map((n) => (isImage(n) ? `![${n}](att:${encodeURIComponent(n)})` : `[${n}](att:${encodeURIComponent(n)})`)).join('\n')
      view.dispatch(view.state.replaceSelection(text))
    }
  }

  const [newItem, setNewItem] = useState('')
  const [newComment, setNewComment] = useState('')
  const [newLabel, setNewLabel] = useState('')
  const [newColumn, setNewColumn] = useState('')
  const [linking, setLinking] = useState<'child' | 'parent' | null>(null)

  const extensions = useMemo(
    () => [
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      EditorView.lineWrapping,
      EditorView.domEventHandlers({
        paste: (e) => {
          if (e.clipboardData?.files.length) {
            void onPasteEditor(e)
            return true
          }
          return false
        },
        // Een losgelaten bestand wordt een bijlage (dat doet het kaartvenster eromheen). Zonder dit plakt de
        // editor ook nog de inhoud van een tekstbestand in de beschrijving. Tekst slepen blijft gewoon werken.
        drop: (e) => !!e.dataTransfer?.files.length
      })
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id]
  )

  if (!card) {
    return null
  }

  const meta = board.meta
  // net aangemaakt met de standaardtitel (bv. ＋ Subtaak): eerst de titel invullen, anders meteen de beschrijving
  const placeholderTitle = card.title === 'Nieuwe kaart' || card.title === 'Nieuwe subtaak'
  const cl = checklistStats(card.body)
  const subtasks = board.cards.filter((c) => c.parent === card.id)
  const parent = card.parent ? [...board.cards, ...board.archived].find((c) => c.id === card.parent) : undefined
  const backlinks = board.cards.filter((c) => c.id !== card.id && c.body.toLowerCase().includes(`[[${card.title.toLowerCase()}]]`))
  const userName = ws.settings.userName
  const onMyDay = myPlan(card, userName)?.date === todayIso()
  const toggleMyDay = useStore.getState().toggleMyDay

  return (
    <Modal onClose={close} wide className="card-modal">
      <div
        className={`card-detail ${dropping ? 'dropping' : ''}`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
            setDropping(true)
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDropping(false)
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return
          e.preventDefault()
          setDropping(false)
          void addFiles([...e.dataTransfer.files])
        }}
      >
        {dropping && <div className="drop-hint">Laat los om als bijlage toe te voegen 📎</div>}
        {card.cover && !isImage(card.cover) && <div className="detail-cover" style={{ background: card.cover }} />}
        {card.cover && isImage(card.cover) && card.attachments.includes(card.cover) && (
          <img className="detail-cover-img" src={api.attachments.url(slug, card.id, card.cover)} alt="" />
        )}
        <div className="detail-head">
          <textarea
            className="title-input"
            rows={1}
            defaultValue={card.title}
            key={card.title}
            // net aangemaakte kaart: titel meteen geselecteerd om te overschrijven
            autoFocus={placeholderTitle}
            onFocus={(e) => placeholderTitle && e.currentTarget.select()}
            onBlur={(e) => {
              const v = e.target.value.replace(/\s+/g, ' ').trim()
              if (v && v !== card.title) patch({ title: v }, 'titel')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                e.currentTarget.blur()
              }
            }}
          />
          <button className="icon-btn" onClick={close} title="Sluiten (Esc)">
            ✕
          </button>
        </div>
        <div className="detail-sub muted small">
          in <strong>{meta.columns.find((c) => c.id === card.column)?.name}</strong>
          {card.archived && <span className="tag warn">gearchiveerd</span>}
          {parent && (
            <>
              {' '}
              · subtaak van{' '}
              <a className="wiki-link" onClick={() => openCard(parent.id)}>
                {parent.title}
              </a>{' '}
              <button className="link-btn small" title="Geen subtaak meer van deze kaart" onClick={() => patch({ parent: undefined }, 'loskoppelen')}>
                loskoppelen
              </button>
            </>
          )}
          {!card.parent && (
            <>
              {' '}
              ·{' '}
              <button className="link-btn small" data-link-toggle onClick={() => setLinking(linking === 'parent' ? null : 'parent')}>
                ⑂ subtaak maken van…
              </button>
            </>
          )}
          {' '}· aangemaakt {formatDate(card.created)} · bijgewerkt {formatDateTime(card.updated)}
        </div>

        {linking === 'parent' && (
          <LinkCardPicker
            placeholder="Onder welke kaart hangen? Typ om te zoeken…"
            candidates={board.cards.filter((c) => c.id !== card.id && !isDescendant(board.cards, c.id, card.id))}
            onPick={(c) => {
              setLinking(null)
              patch({ parent: c.id }, 'subtaak maken')
              toast(`"${card.title}" is nu een subtaak van "${c.title}"`)
            }}
            onClose={() => setLinking(null)}
          />
        )}

        <div className="detail-body">
          <div className="detail-main">
            {/* Beschrijving */}
            <section>
              <div className="section-head">
                <h3>Beschrijving</h3>
                <div className="seg">
                  <button className={editing ? 'on' : ''} onClick={() => setEditing(true)}>
                    Bewerken
                  </button>
                  <button
                    className={!editing ? 'on' : ''}
                    onClick={() => {
                      flush()
                      setEditing(false)
                    }}
                  >
                    Voorbeeld
                  </button>
                </div>
              </div>
              {editing ? (
                <div className="editor">
                  <CodeMirror
                    ref={editorRef}
                    value={draft}
                    onChange={onDraft}
                    extensions={extensions}
                    autoFocus={!description && !placeholderTitle}
                    basicSetup={{ lineNumbers: false, foldGutter: false, highlightActiveLine: false }}
                    theme={document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'}
                    placeholder="Schrijf in Markdown… - [ ] maakt een checklist, [[Kaarttitel]] linkt naar een kaart, plak een afbeelding om die als bijlage toe te voegen."
                    onBlur={flush}
                  />
                  <div className="muted small hint">
                    Markdown · <code>- [ ]</code> checklist · <code>[[titel]]</code> kaartlink · plak/sleep bestanden · wordt automatisch opgeslagen
                  </div>
                </div>
              ) : (
                <div className="preview" onDoubleClick={() => setEditing(true)} title="Dubbelklik om te bewerken">
                  {description ? (
                    <Markdown source={description} cardId={card.id} onToggle={(i) => patch({ body: toggleChecklistItem(latest()!.body, i) }, 'checklist')} />
                  ) : (
                    <p className="muted">Geen beschrijving. Klik op Bewerken.</p>
                  )}
                </div>
              )}
            </section>

            {/* Checklist */}
            <section>
              <div className="section-head">
                <h3>
                  Checklist {cl.total > 0 && <span className="muted">{cl.done}/{cl.total}</span>}
                </h3>
              </div>
              {cl.total > 0 && (
                <div className="progress big">
                  <div style={{ width: `${(cl.done / cl.total) * 100}%` }} />
                </div>
              )}
              <input
                className="input"
                placeholder="Item toevoegen en Enter drukken…"
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newItem.trim()) {
                    flush()
                    const cur = latest()!
                    patch({ body: addChecklistItem(cur.body, newItem.trim()) }, 'checklist')
                    setNewItem('')
                    setEditing(false)
                  }
                }}
              />
            </section>

            {/* Subtaken */}
            <section>
              <div className="section-head">
                <h3>Subtaken {subtasks.length > 0 && <span className="muted">{subtasks.length}</span>}</h3>
                <div className="row">
                <button
                  className="btn small"
                  onClick={async () => {
                    const sub = await createCard({ title: 'Nieuwe subtaak', column: meta.columns[0]?.id, parent: card.id, sprint: card.sprint })
                    if (sub) openCard(sub.id)
                  }}
                >
                  ＋ Subtaak
                </button>
                <button className="btn small" data-link-toggle title="Een kaart die al bestaat onder deze kaart hangen" onClick={() => setLinking(linking === 'child' ? null : 'child')}>
                  ⑂ Bestaande kaart
                </button>
                </div>
              </div>
              {linking === 'child' && (
                <LinkCardPicker
                  placeholder="Welke kaart wordt een subtaak? Typ om te zoeken…"
                  candidates={board.cards.filter((c) => c.id !== card.id && c.parent !== card.id && !isDescendant(board.cards, card.id, c.id))}
                  onPick={(c) => {
                    setLinking(null)
                    void updateCard({ ...c, parent: card.id }, 'subtaak koppelen')
                    toast(`"${c.title}" is nu een subtaak`)
                  }}
                  onClose={() => setLinking(null)}
                />
              )}
              {subtasks.map((s) => {
                const col = meta.columns.find((c) => c.id === s.column)
                return (
                  <div key={s.id} className="subtask" onClick={() => openCard(s.id)}>
                    <span>{col?.done ? '✅' : '⬜'}</span>
                    <span className={col?.done ? 'strike' : ''}>{s.title}</span>
                    <span className="spacer" />
                    <span className="tag" style={{ borderColor: col?.color }}>
                      {col?.name}
                    </span>
                    <button
                      className="icon-btn small unlink"
                      title="Loskoppelen (wordt weer een losse kaart)"
                      onClick={(e) => {
                        e.stopPropagation()
                        void updateCard({ ...s, parent: undefined }, 'loskoppelen')
                      }}
                    >
                      ✕
                    </button>
                  </div>
                )
              })}
            </section>

            {/* Bijlagen */}
            <section>
              <div className="section-head">
                <h3>Bijlagen {card.attachments.length > 0 && <span className="muted">{card.attachments.length}</span>}</h3>
                <label className="btn small">
                  ＋ Bestand
                  <input type="file" multiple hidden onChange={(e) => void addFiles([...(e.target.files ?? [])])} />
                </label>
              </div>
              {card.attachments.length === 0 ? (
                <div className="dropzone muted small">Sleep bestanden hierheen of plak een afbeelding in de beschrijving.</div>
              ) : (
                <div className="attachments">
                  {card.attachments.map((name) => (
                    <div key={name} className="attachment">
                      <div className="att-thumb" onClick={() => void api.attachments.open(slug, card.id, name)} title="Openen">
                        {isImage(name) ? <img src={api.attachments.url(slug, card.id, name)} alt={name} /> : <span className="att-icon">{fileIcon(name)}</span>}
                      </div>
                      <div className="att-info">
                        <div className="att-name" title={name}>
                          {name}
                          {card.cover === name && <span className="tag">cover</span>}
                        </div>
                        <div className="att-actions">
                          <button className="link-btn" onClick={() => void api.attachments.open(slug, card.id, name)}>
                            Openen
                          </button>
                          <button className="link-btn" onClick={() => void api.attachments.reveal(slug, card.id, name)}>
                            In map
                          </button>
                          {isImage(name) && card.cover !== name && (
                            <button className="link-btn" onClick={() => patch({ cover: name }, 'cover')}>
                              Als cover
                            </button>
                          )}
                          <button
                            className="link-btn"
                            onClick={() => {
                              const view = editorRef.current?.view
                              const md = isImage(name) ? `![${name}](att:${encodeURIComponent(name)})` : `[${name}](att:${encodeURIComponent(name)})`
                              if (view && editing) view.dispatch(view.state.replaceSelection(md))
                              else {
                                void navigator.clipboard.writeText(md)
                                toast('Markdown-link gekopieerd')
                              }
                            }}
                          >
                            Link
                          </button>
                          <button
                            className="link-btn danger"
                            onClick={async () => {
                              if (!(await ask(`Bijlage "${name}" verwijderen?`))) return
                              await api.attachments.remove(slug, card.id, name)
                              const cur = latest()!
                              patch({ attachments: cur.attachments.filter((a) => a !== name), cover: cur.cover === name ? undefined : cur.cover }, 'bijlage verwijderen')
                            }}
                          >
                            Verwijderen
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Opmerkingen */}
            <section>
              <div className="section-head">
                <h3>Opmerkingen {comments.length > 0 && <span className="muted">{comments.length}</span>}</h3>
              </div>
              <div className="comments">
                {comments.map((c, i) => (
                  <div key={i} className="comment">
                    <Avatar name={c.author || '?'} size={26} />
                    <div className="comment-body">
                      <div className="muted small">
                        <strong>{c.author || 'Onbekend'}</strong> · {c.at}
                        <button
                          className="link-btn danger small"
                          onClick={() => void ask('Opmerking verwijderen?').then((ok) => void (ok && patch({ body: removeComment(latest()!.body, i) }, 'opmerking verwijderen')))}
                        >
                          verwijderen
                        </button>
                      </div>
                      <Markdown source={c.text} cardId={card.id} />
                    </div>
                  </div>
                ))}
              </div>
              <textarea
                className="input"
                rows={2}
                placeholder={userName ? `Opmerking als ${userName}… (Ctrl+Enter)` : 'Opmerking… (maak je profiel aan bij Instellingen → Profiel) (Ctrl+Enter)'}
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && newComment.trim()) {
                    flush()
                    patch({ body: addComment(latest()!.body, { at: formatCommentDate(), author: userName, text: newComment.trim() }) }, 'opmerking')
                    setNewComment('')
                  }
                }}
              />
            </section>

            {backlinks.length > 0 && (
              <section>
                <h3>Verwezen vanuit</h3>
                {backlinks.map((b) => (
                  <div key={b.id}>
                    <a className="wiki-link" onClick={() => openCard(b.id)}>
                      ↩ {b.title}
                    </a>
                  </div>
                ))}
              </section>
            )}
          </div>

          {/* Zijkolom met eigenschappen */}
          <aside className="detail-side">
            <Prop label="Kolom">
              <div className="label-picker">
                {meta.columns.map((c) => {
                  const on = card.column === c.id
                  const color = c.color ?? '#8b93a7'
                  return (
                    <button
                      key={c.id}
                      className={`label toggle ${on ? 'on' : ''}`}
                      style={on ? { background: color, borderColor: color, color: textColorFor(color) } : { borderColor: color }}
                      onClick={() => !on && patch({ column: c.id, archived: undefined }, 'verplaatsen')}
                    >
                      {c.name}
                    </button>
                  )
                })}
                <input
                  className="input tiny"
                  placeholder="+ kolom"
                  title="Naam van een nieuwe kolom en Enter: de kaart gaat er meteen naartoe"
                  value={newColumn}
                  onChange={(e) => setNewColumn(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || !newColumn.trim()) return
                    const name = newColumn.trim()
                    const existing = meta.columns.find((c) => c.name.toLowerCase() === name.toLowerCase())
                    if (existing) {
                      patch({ column: existing.id, archived: undefined }, 'verplaatsen')
                    } else {
                      let cid = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kolom'
                      while (meta.columns.some((c) => c.id === cid)) cid += '-2'
                      void useStore.getState().saveMeta({ ...meta, columns: [...meta.columns, { id: cid, name }] })
                      patch({ column: cid, archived: undefined }, 'verplaatsen')
                    }
                    setNewColumn('')
                  }}
                />
              </div>
            </Prop>

            {meta.settings.sprintsEnabled && (
              <Prop label="Sprint">
                <select className="select" value={card.sprint ?? ''} onChange={(e) => patch({ sprint: e.target.value || undefined }, 'sprint')}>
                  <option value="">Nog niet ingepland (geen sprint)</option>
                  {board.sprints
                    .filter((s) => s.status !== 'completed' || s.slug === card.sprint)
                    .map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.status === 'active' ? '▶ ' : ''}
                        {s.name}
                      </option>
                    ))}
                </select>
              </Prop>
            )}

            <Prop label="Labels">
              <div className="label-picker">
                {meta.labels.map((l) => {
                  const on = card.labels.includes(l.id)
                  return (
                    <button
                      key={l.id}
                      className={`label toggle ${on ? 'on' : ''}`}
                      style={on ? { background: l.color, color: textColorFor(l.color) } : { borderColor: l.color }}
                      onClick={() => patch({ labels: on ? card.labels.filter((x) => x !== l.id) : [...card.labels, l.id] }, 'labels')}
                    >
                      {l.name}
                    </button>
                  )
                })}
                <input
                  className="input tiny"
                  placeholder="+ label"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || !newLabel.trim()) return
                    const name = newLabel.trim()
                    let lid = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'label'
                    while (meta.labels.some((x) => x.id === lid)) lid += '-2'
                    const colors = ['#5b6cff', '#17c964', '#f5a524', '#f31260', '#a66cff', '#0ec5e8', '#ff4ecd']
                    void useStore.getState().saveMeta({ ...meta, labels: [...meta.labels, { id: lid, name, color: colors[meta.labels.length % colors.length] }] })
                    patch({ labels: [...card.labels, lid] }, 'labels')
                    setNewLabel('')
                  }}
                />
              </div>
            </Prop>

            <Prop label="Prioriteit">
              <div className="seg-grid cols-5">
                <button className={!card.priority ? 'on' : ''} onClick={() => patch({ priority: undefined }, 'prioriteit')} title="Geen prioriteit">
                  <span className="seg-icon">—</span>
                  <span className="seg-label">Geen</span>
                </button>
                {PRIORITIES.map((p) => (
                  <button
                    key={p}
                    className={card.priority === p ? 'on' : ''}
                    style={card.priority === p ? { background: PRIORITY_META[p].color, color: '#fff' } : { color: PRIORITY_META[p].color }}
                    onClick={() => patch({ priority: p as Priority }, 'prioriteit')}
                    title={PRIORITY_META[p].label}
                  >
                    <span className="seg-icon">{PRIORITY_META[p].icon}</span>
                    <span className="seg-label">{PRIORITY_META[p].label}</span>
                  </button>
                ))}
              </div>
            </Prop>

            <Prop label="Deadline">
              <div className="due-presets">
                {DUE_PRESETS.map(([l, n]) => (
                  <button key={l} className={`chip ${card.due === plusDays(n) ? 'on' : ''}`} onClick={() => patch({ due: plusDays(n) }, 'deadline')}>
                    {l}
                  </button>
                ))}
                {card.due && (
                  <button className="chip due-clear" onClick={() => patch({ due: undefined }, 'deadline')} title="Deadline wissen">
                    ✕ wissen
                  </button>
                )}
              </div>
              <input type="date" className="input" value={card.due ?? ''} onChange={(e) => patch({ due: e.target.value || undefined }, 'deadline')} />
              {card.due && (
                <div className="row small">
                  <button className="link-btn small" onClick={() => addToGoogle({ title: card.title, date: card.due!, details: `Kaart op bord ${meta.title} (Kanban MD)` })}>
                    ＋ Google Agenda
                  </button>
                  <button className="link-btn small" onClick={() => addToOutlook({ title: card.title, date: card.due!, details: `Kaart op bord ${meta.title} (Kanban MD)` }, card.id)}>
                    ＋ Outlook (.ics)
                  </button>
                </div>
              )}
            </Prop>

            <Prop label="Toegewezen aan">
              <AssigneePicker value={card.assignee} onChange={(a) => patch({ assignee: a }, 'toewijzen')} />
            </Prop>


            <Prop label="Cover">
              <ColorPicker allowNone few value={card.cover && !isImage(card.cover) ? card.cover : ''} onChange={(v) => patch({ cover: v || undefined }, 'cover')} />
            </Prop>


            <div className="side-actions">
              <button
                className={`btn ${onMyDay ? 'accent' : ''}`}
                onClick={() => void toggleMyDay(card.id)}
                title="Op je plan voor vandaag (Mijn dag)"
              >
                ☀️ {onMyDay ? 'Staat op mijn dag' : 'Op mijn dag zetten'}
              </button>
              <button className="btn" onClick={() => void duplicateCard(card.id)}>
                ⧉ Dupliceren
              </button>
              {card.archived ? (
                <button className="btn" onClick={() => void restoreCard(card.id)}>
                  ↺ Herstellen
                </button>
              ) : (
                <button className="btn" onClick={() => void archiveCard(card.id)}>
                  🗄 Archiveren
                </button>
              )}
              <button
                className="btn danger"
                onClick={() => {
                  void confirmDeleteCard(card.title).then((ok) => void (ok && deleteCard(card.id)))
                }}
              >
                🗑 Verwijderen
              </button>
            </div>
          </aside>
        </div>
      </div>
    </Modal>
  )
}

function Prop(props: { label: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="prop">
      <div className="prop-label">{props.label}</div>
      {props.children}
    </div>
  )
}


/** Is `id` een (klein)kind van `ancestor`? Voorkomt een kring van subtaken. */
function isDescendant(cards: Card[], id: string, ancestor: string): boolean {
  const seen = new Set<string>()
  let cur = cards.find((c) => c.id === id)
  while (cur?.parent && !seen.has(cur.id)) {
    if (cur.parent === ancestor) return true
    seen.add(cur.id)
    const p = cur.parent
    cur = cards.find((c) => c.id === p)
  }
  return false
}

/** Zoek een kaart om te koppelen (als subtaak of als hoofdtaak). Pijltjes + Enter kiezen, Escape sluit. */
function LinkCardPicker(props: { candidates: Card[]; placeholder: string; onPick(c: Card): void; onClose(): void }): JSX.Element {
  const board = useStore((s) => s.board)!
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const onClose = useRef(props.onClose)
  onClose.current = props.onClose
  // ergens anders klikken sluit de lijst (de knop die hem opent, regelt dat zelf)
  useEffect(() => {
    const down = (e: MouseEvent): void => {
      const t = e.target as HTMLElement
      if (ref.current?.contains(t) || t.closest('[data-link-toggle]')) return
      onClose.current()
    }
    document.addEventListener('mousedown', down)
    return () => document.removeEventListener('mousedown', down)
  }, [])
  const hits = props.candidates.filter((c) => c.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 50)
  const pos = Math.min(active, Math.max(hits.length - 1, 0))
  return (
    <div className="link-picker" data-own-escape ref={ref}>
      <input
        className="input"
        autoFocus
        placeholder={props.placeholder}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setActive(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive(Math.min(pos + 1, hits.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive(Math.max(pos - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (hits[pos]) props.onPick(hits[pos])
          } else if (e.key === 'Escape') {
            e.preventDefault()
            props.onClose()
          }
        }}
      />
      <div className="link-picker-list">
        {hits.length === 0 && <div className="muted small" style={{ padding: '6px 10px' }}>Geen kaarten gevonden.</div>}
        {hits.map((c, i) => {
          const col = board.meta.columns.find((x) => x.id === c.column)
          const parent = c.parent ? board.cards.find((x) => x.id === c.parent) : undefined
          return (
            <button key={c.id} className={i === pos ? 'active' : ''} onMouseEnter={() => setActive(i)} onClick={() => props.onPick(c)}>
              <span>{c.title}</span>
              {parent && <span className="muted small">(nu subtaak van {parent.title})</span>}
              <span className="spacer" />
              <span className="tag" style={{ borderColor: col?.color }}>
                {col?.name}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

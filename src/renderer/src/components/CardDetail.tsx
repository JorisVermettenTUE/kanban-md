import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import CodeMirror, { EditorView, ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import type { Card, FieldDef, Priority } from '@shared/types'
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
import { formatDuration } from '@shared/util'
import { mmss, startTimer, stopTimer } from '../timer'
import { useStore } from '../store'
import { Markdown } from './Markdown'
import { Avatar, ColorPicker, fileIcon, formatDate, isImage, Modal, PRIORITY_META, textColorFor } from './ui'
import { AssigneePicker } from './AssigneePicker'
import { addToGoogle, addToOutlook } from '../calendar'
import { countdown, eventColor, KIND_META } from '../views/DeadlinesView'

const api = window.api

export function CardDetail(): JSX.Element | null {
  const id = useStore((s) => s.openCardId)!
  const board = useStore((s) => s.board)!
  const slug = useStore((s) => s.boardSlug)!
  const ws = useStore((s) => s.ws)!
  const { openCard, updateCard, deleteCard, archiveCard, restoreCard, duplicateCard, createCard, saveTemplate, toast } = useStore.getState()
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

  useEffect(() => {
    if (!dirty.current) setDraft(description)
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

  // ----- timer -----
  const [, tick] = useState(0)
  useEffect(() => {
    if (!card?.timerStart) return
    const t = setInterval(() => tick((x) => x + 1), 1000)
    return () => clearInterval(t)
  }, [card?.timerStart])

  const [newItem, setNewItem] = useState('')
  const [newComment, setNewComment] = useState('')
  const [newLabel, setNewLabel] = useState('')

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
        }
      })
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id]
  )

  if (!card) {
    return null
  }

  const meta = board.meta
  const cl = checklistStats(card.body)
  const subtasks = board.cards.filter((c) => c.parent === card.id)
  const parent = card.parent ? [...board.cards, ...board.archived].find((c) => c.id === card.parent) : undefined
  const tracked = card.timeLog.reduce((s, e) => s + (Date.parse(e.end) - Date.parse(e.start)), 0)
  const running = card.timerStart ? Date.now() - Date.parse(card.timerStart) : 0
  const backlinks = board.cards.filter((c) => c.id !== card.id && c.body.toLowerCase().includes(`[[${card.title.toLowerCase()}]]`))
  const userName = ws.settings.userName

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
            autoFocus={card.title === 'Nieuwe kaart' || card.title === 'Nieuwe subtaak'}
            onFocus={(e) => (card.title === 'Nieuwe kaart' || card.title === 'Nieuwe subtaak') && e.currentTarget.select()}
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
              </a>
            </>
          )}
          {' '}· aangemaakt {formatDate(card.created)} · bijgewerkt {new Date(card.updated).toLocaleString('nl-NL')}
        </div>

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
                    autoFocus={!description}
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
                <button
                  className="btn small"
                  onClick={async () => {
                    const sub = await createCard({ title: 'Nieuwe subtaak', column: meta.columns[0]?.id, parent: card.id, sprint: card.sprint })
                    if (sub) openCard(sub.id)
                  }}
                >
                  ＋ Subtaak
                </button>
              </div>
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
                              if (!confirm(`Bijlage "${name}" verwijderen?`)) return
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
                          onClick={() => confirm('Opmerking verwijderen?') && patch({ body: removeComment(latest()!.body, i) }, 'opmerking verwijderen')}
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
                placeholder={userName ? `Opmerking als ${userName}… (Ctrl+Enter)` : 'Opmerking… (stel je naam in bij Instellingen) (Ctrl+Enter)'}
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
              <select className="select" value={card.column} onChange={(e) => patch({ column: e.target.value }, 'verplaatsen')}>
                {meta.columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Prop>

            {(board.events.some((ev) => ev.cards.includes(card.id)) || board.events.some((ev) => !ev.done)) && (
              <Prop label="Deadlines / events">
                <div className="linked-events">
                  {board.events
                    .filter((ev) => ev.cards.includes(card.id))
                    .map((ev) => {
                      const cd = countdown(ev.date, ev.endDate, !!ev.done)
                      return (
                        <div
                          key={ev.id}
                          className="linked-event"
                          style={{ ['--ev' as string]: eventColor(ev) }}
                          onClick={() => {
                            close()
                            useStore.getState().setView('deadlines')
                          }}
                          title="Naar Deadlines"
                        >
                          {KIND_META[ev.kind].icon} <strong>{ev.title}</strong> · {formatDate(ev.date)} · <span className={`dl-countdown ${cd.cls}`}>{cd.text}</span>
                          <button
                            className="link-btn danger small"
                            title="Ontkoppelen"
                            onClick={(e) => {
                              e.stopPropagation()
                              void useStore.getState().saveEvent({ ...ev, cards: ev.cards.filter((x) => x !== card.id) })
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      )
                    })}
                  {board.events.some((ev) => !ev.done && !ev.cards.includes(card.id)) && (
                    <select
                      className="select small"
                      value=""
                      onChange={(e) => {
                        const ev = board.events.find((x) => x.id === e.target.value)
                        if (ev) void useStore.getState().saveEvent({ ...ev, cards: [...ev.cards, card.id] })
                      }}
                    >
                      <option value="">＋ Koppelen aan deadline…</option>
                      {board.events
                        .filter((ev) => !ev.done && !ev.cards.includes(card.id))
                        .map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {KIND_META[ev.kind].icon} {ev.title} ({formatDate(ev.date)})
                          </option>
                        ))}
                    </select>
                  )}
                </div>
              </Prop>
            )}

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
                  placeholder="+ nieuw label"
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
              <div className="row">
                <input type="date" className="input" value={card.due ?? ''} onChange={(e) => patch({ due: e.target.value || undefined }, 'deadline')} />
                {card.due && (
                  <button className="icon-btn small" onClick={() => patch({ due: undefined }, 'deadline')} title="Wissen">
                    ✕
                  </button>
                )}
              </div>
              {card.due && (
                <div className="row small">
                  <button className="link-btn small" onClick={() => addToGoogle({ title: card.title, date: card.due!, details: `Kaart op bord ${meta.title} (Kanban MD)` })}>
                    📅 Google Agenda
                  </button>
                  <button className="link-btn small" onClick={() => addToOutlook({ title: card.title, date: card.due!, details: `Kaart op bord ${meta.title} (Kanban MD)` }, card.id)}>
                    📥 Outlook (.ics)
                  </button>
                </div>
              )}
            </Prop>

            <Prop label="Toegewezen aan">
              <AssigneePicker value={card.assignee} onChange={(a) => patch({ assignee: a }, 'toewijzen')} />
            </Prop>

            {meta.settings.storyPoints && (
              <Prop label="Story points">
                <div className="seg-grid cols-8">
                  {[0, 1, 2, 3, 5, 8, 13, 21].map((p) => (
                    <button key={p} className={card.points === p ? 'on' : ''} onClick={() => patch({ points: card.points === p ? undefined : p }, 'punten')}>
                      {p}
                    </button>
                  ))}
                </div>
              </Prop>
            )}

            {meta.fields.map((f) => (
              <Prop key={f.id} label={f.name}>
                <FieldInput field={f} value={card.fields[f.id]} onChange={(v) => patch({ fields: { ...latest()!.fields, [f.id]: v } }, f.name)} />
              </Prop>
            ))}

            <Prop label="Cover">
              <ColorPicker allowNone value={card.cover && !isImage(card.cover) ? card.cover : ''} onChange={(v) => patch({ cover: v || undefined }, 'cover')} />
            </Prop>

            <Prop label="Tijd">
              <div className="row">
                <span className="mono">{formatDuration(tracked + running)}</span>
                {(card.pomodoros ?? 0) > 0 && <span title="Voltooide pomodoro's">🍅 {card.pomodoros}</span>}
                <span className="spacer" />
                {card.timerStart ? (
                  <button className="btn small danger" onClick={() => void stopTimer(card.id)}>
                    ■ Stop {card.timerMode === 'pomodoro' ? '🍅' : ''}
                  </button>
                ) : (
                  <>
                    <button className="btn small" onClick={() => void startTimer(card.id)} title="Vrije timer">
                      ▶ Timer
                    </button>
                    <button className="btn small" onClick={() => void startTimer(card.id, 'pomodoro')} title={`Pomodoro van ${ws.settings.pomodoroWork} minuten`}>
                      🍅 Pomodoro
                    </button>
                  </>
                )}
              </div>
              <button
                className="btn small focus-btn"
                onClick={() => {
                  flush()
                  useStore.getState().openFocus(card.id)
                }}
                title="Focusmodus: grote timer en checklist, zonder afleiding (F)"
              >
                🎯 Focusmodus
              </button>
              {card.timerStart && card.timerMode === 'pomodoro' && (
                <div className="muted small">Nog {mmss(ws.settings.pomodoroWork * 60000 - running)} in deze pomodoro</div>
              )}
              {card.timeLog.length > 0 && (
                <details className="small muted">
                  <summary>{card.timeLog.length} sessie(s)</summary>
                  {card.timeLog.map((e, i) => (
                    <div key={i}>
                      {new Date(e.start).toLocaleString('nl-NL')} — {formatDuration(Date.parse(e.end) - Date.parse(e.start))}
                    </div>
                  ))}
                </details>
              )}
            </Prop>

            <div className="side-actions">
              <button className="btn" onClick={() => void duplicateCard(card.id)}>
                ⧉ Dupliceren
              </button>
              <button
                className="btn"
                onClick={() => {
                  void saveTemplate({ slug: '', name: card.title, labels: card.labels, priority: card.priority, body: card.body })
                  toast('Opgeslagen als sjabloon')
                }}
              >
                🧩 Als sjabloon
              </button>
              <button className="btn" onClick={() => void api.cards.reveal(slug, card)}>
                📄 Toon .md-bestand
              </button>
              <button
                className="btn"
                onClick={() => {
                  void navigator.clipboard.writeText(`[[${card.title}]]`)
                  toast('Kaartlink gekopieerd')
                }}
              >
                🔗 Kopieer kaartlink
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
                  if (confirm(`"${card.title}" verwijderen? (Het bestand gaat naar .trash in je werkmap.)`)) void deleteCard(card.id)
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

function FieldInput(props: { field: FieldDef; value: unknown; onChange(v: unknown): void }): JSX.Element {
  const { field, value } = props
  const [draft, setDraft] = useState(value === undefined ? '' : String(value))
  useEffect(() => setDraft(value === undefined ? '' : String(value)), [value])
  const commitText = (): void => {
    const v = field.type === 'number' ? (draft === '' ? undefined : Number(draft)) : draft || undefined
    if (v !== value) props.onChange(v)
  }
  switch (field.type) {
    case 'checkbox':
      return <input type="checkbox" checked={!!value} onChange={(e) => props.onChange(e.target.checked || undefined)} />
    case 'select':
      return (
        <select className="select" value={String(value ?? '')} onChange={(e) => props.onChange(e.target.value || undefined)}>
          <option value="">—</option>
          {(field.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )
    case 'date':
      return <input type="date" className="input" value={String(value ?? '')} onChange={(e) => props.onChange(e.target.value || undefined)} />
    case 'url':
      return (
        <div className="row">
          <input className="input" type="url" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commitText} placeholder="https://…" />
          {typeof value === 'string' && value && (
            <button className="icon-btn small" onClick={() => void window.api.shell.openExternal(value)} title="Openen">
              ↗
            </button>
          )}
        </div>
      )
    default:
      return (
        <input
          className="input"
          type={field.type === 'number' ? 'number' : 'text'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      )
  }
}

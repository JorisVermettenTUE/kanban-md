import { useCallback, useEffect, useRef, useState } from 'react'
import type { CaptureBoard, CaptureContext, Priority, WorkspaceRef } from '@shared/types'
import { PRIORITIES } from '@shared/types'
import { dropdownOpen, PRIORITY_META } from './ui'
import { DUE_PRESETS, parseQuick, plusDays, stripQuick } from '../quickparse'
import { friendlyError } from '../errors'

const api = window.api

export function QuickCapture(): JSX.Element {
  const [ctx, setCtx] = useState<CaptureContext | null>(null)
  const [wsPath, setWsPath] = useState('')
  const [boards, setBoards] = useState<CaptureBoard[]>([])
  const [me, setMe] = useState({ userName: '', autoAssignMe: true })
  const [board, setBoard] = useState('')
  const [column, setColumn] = useState('')
  const [text, setText] = useState('')
  const [notes, setNotes] = useState('')
  const [showNotes, setShowNotes] = useState(false)
  const [priority, setPriority] = useState<Priority | undefined>()
  const [due, setDue] = useState<string | undefined>()
  const [assignee, setAssignee] = useState<string | undefined>()
  const [assigneeTouched, setAssigneeTouched] = useState(false)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const reset = useCallback(async () => {
    const c = await api.capture.context()
    setCtx(c)
    document.documentElement.dataset.theme = c.theme
    document.documentElement.style.setProperty('--accent', c.accent)
    const ws = c.workspaces.find((w) => w.path === c.lastWorkspace)?.path ?? c.current ?? c.workspaces[0]?.path ?? ''
    setWsPath(ws)
    setText('')
    setNotes('')
    setShowNotes(false)
    setPriority(undefined)
    setDue(undefined)
    setAssigneeTouched(false)
    setSaved('')
    setError('')
    setTimeout(() => inputRef.current?.focus(), 30)
  }, [])

  useEffect(() => {
    void reset()
    return api.capture.onOpen(() => void reset())
  }, [reset])

  useEffect(() => {
    if (!wsPath) return
    void api.capture.boards(wsPath).then((r) => {
      setBoards(r.boards)
      setMe({ userName: r.userName, autoAssignMe: r.autoAssignMe })
      const b = r.boards.find((x) => x.slug === (wsPath === ctx?.lastWorkspace ? ctx?.lastBoard : '')) ?? r.boards[0]
      setBoard(b?.slug ?? '')
    })
  }, [wsPath, ctx])

  const cur = boards.find((b) => b.slug === board)
  useEffect(() => {
    setColumn(cur?.columns[0]?.id ?? '')
  }, [cur])
  useEffect(() => {
    if (!assigneeTouched) setAssignee(me.autoAssignMe && me.userName ? me.userName : undefined)
  }, [me, assigneeTouched])

  const people = [...new Set([...(cur?.team ?? []), me.userName].filter(Boolean))]
  const parsed = parseQuick(text, people)
  const effPriority = parsed.priority ?? priority
  const effAssignee = parsed.assignee ?? assignee
  const effDue = parsed.due ?? due
  // een klik op een knop wint van wat je in de titel typte (bv. "morgen" of "!hoog")
  const pickDue = (v: string | undefined): void => {
    if (parsed.due) setText(stripQuick(text, 'due', people))
    setDue(v)
  }
  const pickPriority = (v: Priority | undefined): void => {
    if (parsed.priority) setText(stripQuick(text, 'priority', people))
    setPriority(v)
  }
  const pickAssignee = (v: string | undefined): void => {
    if (parsed.assignee) setText(stripQuick(text, 'assignee', people))
    setAssignee(v)
    setAssigneeTouched(true)
  }

  const save = async (keepOpen: boolean): Promise<void> => {
    if (!parsed.title || !wsPath || !board) return
    setError('')
    try {
      await api.capture.create(wsPath, board, {
        title: parsed.title,
        column,
        priority: effPriority,
        assignee: effAssignee,
        due: effDue,
        body: notes.trim() ? notes.trim() + '\n' : ''
      })
      const where = `${cur?.title ?? board}${ctx && ctx.workspaces.length > 1 ? ' · ' + (ctx.workspaces.find((w) => w.path === wsPath)?.name ?? '') : ''}`
      if (keepOpen) {
        setSaved(`✓ "${parsed.title}" toegevoegd aan ${where}`)
        setText('')
        setNotes('')
        setPriority(undefined)
        setDue(undefined)
        inputRef.current?.focus()
      } else {
        setSaved(`✓ Toegevoegd aan ${where}`)
        setTimeout(() => void api.capture.close(), 450)
      }
    } catch (e) {
      setError(friendlyError(e))
    }
  }

  const ws: WorkspaceRef | undefined = ctx?.workspaces.find((w) => w.path === wsPath)

  if (ctx && ctx.workspaces.length === 0)
    return (
      <div className="capture">
        <p>Open eerst Kanban MD en voeg een organisatie toe.</p>
        <button className="btn" onClick={() => void api.capture.close()}>
          Sluiten
        </button>
      </div>
    )

  return (
    <div
      className="capture"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !dropdownOpen()) void api.capture.close()
      }}
    >
      <div className="capture-head">
        <span className="capture-title">⚡ Snel vastleggen</span>
        <span className="spacer" />
        {ctx && ctx.workspaces.length > 1 && (
          <select className="select small" value={wsPath} onChange={(e) => setWsPath(e.target.value)} title="Organisatie" style={{ borderColor: ws?.color }}>
            {ctx.workspaces.map((w) => (
              <option key={w.path} value={w.path}>
                {w.icon ? w.icon + ' ' : ''}
                {w.name}
              </option>
            ))}
          </select>
        )}
        <select className="select small" value={board} onChange={(e) => setBoard(e.target.value)} title="Bord">
          {boards.map((b) => (
            <option key={b.slug} value={b.slug}>
              {b.icon ? b.icon + ' ' : ''}
              {b.title}
            </option>
          ))}
        </select>
        <select className="select small" value={column} onChange={(e) => setColumn(e.target.value)} title="Kolom">
          {cur?.columns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <input
        ref={inputRef}
        className="capture-input"
        placeholder="Wat moet er gebeuren?  (bv. Verslag nakijken !hoog @Sanne morgen)"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void save(e.ctrlKey)
          }
        }}
      />
      {showNotes ? (
        <textarea className="input" rows={3} placeholder="Notitie (Markdown)…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      ) : (
        <button className="link-btn small capture-notes" onClick={() => setShowNotes(true)}>
          ＋ notitie
        </button>
      )}
      <div className="capture-row">
        <span className="capture-label">Deadline</span>
        {[['Geen', undefined] as const, ...DUE_PRESETS.map(([l, n]) => [l, plusDays(n)] as const)].map(([l, v]) => (
          <button key={l} className={`chip ${effDue === v ? 'on' : ''}`} onClick={() => pickDue(v)}>
            {l}
          </button>
        ))}
        <input type="date" className="input tiny-date" value={effDue ?? ''} onChange={(e) => pickDue(e.target.value || undefined)} />
      </div>
      <div className="capture-row">
        <span className="capture-label">Prioriteit</span>
        <button className={`chip ${!effPriority ? 'on' : ''}`} onClick={() => pickPriority(undefined)}>
          —
        </button>
        {PRIORITIES.map((p) => (
          <button
            key={p}
            className={`chip ${effPriority === p ? 'on' : ''}`}
            style={{ ['--chip' as string]: PRIORITY_META[p].color }}
            onClick={() => pickPriority(p)}
          >
            {PRIORITY_META[p].icon} {PRIORITY_META[p].label}
          </button>
        ))}
      </div>
      {people.length > 0 && (
        <div className="capture-row">
          <span className="capture-label">Voor</span>
          <button className={`chip ${!effAssignee ? 'on' : ''}`} onClick={() => pickAssignee(undefined)}>
            Niemand
          </button>
          {people.map((p) => (
            <button key={p} className={`chip ${effAssignee === p ? 'on' : ''}`} onClick={() => pickAssignee(p)}>
              @{p}
            </button>
          ))}
        </div>
      )}
      <div className="capture-foot">
        <span className={`small ${error ? 'danger' : saved ? 'ok-text' : 'muted'}`}>
          {error || saved || 'Enter = opslaan · Ctrl+Enter = opslaan en nog een · Esc = sluiten'}
        </span>
        <span className="spacer" />
        <button className="btn small" onClick={() => void api.capture.close()}>
          Annuleren
        </button>
        <button className="btn small primary" disabled={!parsed.title || !board} onClick={() => void save(false)}>
          Toevoegen
        </button>
      </div>
    </div>
  )
}

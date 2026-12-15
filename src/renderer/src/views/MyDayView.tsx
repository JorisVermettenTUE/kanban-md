import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CaptureBoard, MyDayItem, MyDayResult, WorkspaceRef } from '@shared/types'
import { todayIso } from '@shared/util'
import { useStore } from '../store'
import { OrgBadge } from '../components/OrgSwitcher'
import { formatDate, PRIORITY_META } from '../components/ui'
import { countdown } from './DeadlinesView'
import { friendlyError } from '../errors'

/** "Mijn dag": plan je dag met kaarten van alle borden en organisaties. */
export function MyDayView(): JSX.Element {
  const ws = useStore((s) => s.ws)!
  const currentBoard = useStore((s) => s.boardSlug)
  const { openItem, setModal, toast } = useStore.getState()
  const [data, setData] = useState<MyDayResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [overKey, setOverKey] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await window.api.myday.collect(false))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    return window.api.onChange(() => void load())
  }, [load])

  const today = todayIso()
  const items = data?.items ?? []
  const multiOrg = new Set(items.map((i) => i.wsPath)).size > 1

  // ---------- indeling ----------
  const plan = useMemo(
    () => items.filter((i) => i.kind === 'card' && i.planned === today).sort((a, b) => (a.planOrder ?? 0) - (b.planOrder ?? 0)),
    [items, today]
  )
  const earlier = items.filter((i) => i.kind === 'card' && i.planned && i.planned < today && !i.done)
  const doneCount = plan.filter((i) => i.done).length
  const noName = Object.values(data?.names ?? {}).every((n) => !n)

  // ---------- acties (direct zichtbaar, daarna opgeslagen) ----------
  const patchLocal = (key: string, p: Partial<MyDayItem>): void =>
    setData((d) => (d ? { ...d, items: d.items.map((x) => (x.key === key ? { ...x, ...p } : x)) } : d))
  const fail = (e: unknown): void => {
    toast(friendlyError(e))
    void load()
  }
  const nextOrder = (): number => (plan.length ? Math.max(...plan.map((i) => i.planOrder ?? 0)) + 1000 : 1000)

  const addToPlan = (i: MyDayItem, order = nextOrder()): void => {
    patchLocal(i.key, { planned: today, planOrder: order })
    window.api.myday.plan(i.wsPath, i.board.slug, i.id, today, order).catch(fail)
  }
  const removeFromPlan = (i: MyDayItem): void => {
    patchLocal(i.key, { planned: undefined, planOrder: undefined })
    window.api.myday.plan(i.wsPath, i.board.slug, i.id, null).catch(fail)
  }
  const toggleDone = (i: MyDayItem): void => {
    patchLocal(i.key, { done: !i.done })
    ;(i.done ? window.api.myday.reopen : window.api.myday.complete)(i.wsPath, i.board.slug, i.id).catch(fail)
    if (!i.done && plan.filter((x) => !x.done).length === 1) toast('🎉 Alles van je plan voor vandaag is af!')
  }
  const moveEarlierToToday = (): void => {
    let order = nextOrder()
    for (const i of earlier) addToPlan(i, (order += 1000))
  }
  const dropOn = (target: MyDayItem | null): void => {
    const from = plan.find((i) => i.key === dragKey)
    setDragKey(null)
    setOverKey(null)
    if (!from) return
    const rest = plan.filter((i) => i.key !== from.key)
    const idx = target ? rest.findIndex((i) => i.key === target.key) : rest.length
    rest.splice(idx < 0 ? rest.length : idx, 0, from)
    const updates = rest.map((i, n) => ({ wsPath: i.wsPath, board: i.board.slug, id: i.id, order: (n + 1) * 1000 }))
    setData((d) => (d ? { ...d, items: d.items.map((x) => ({ ...x, planOrder: updates.find((u) => u.id === x.id && u.wsPath === x.wsPath)?.order ?? x.planOrder })) } : d))
    window.api.myday.reorder(updates).catch(fail)
  }

  const meta = (i: MyDayItem): JSX.Element => (
    <div className="dl-meta">
      {multiOrg && (
        <span className="myday-org">
          <OrgBadge name={i.org.name} color={i.org.color} icon={i.org.icon} shared={i.org.shared} size={16} /> {i.org.name}
        </span>
      )}
      <span>
        {i.board.icon ?? '▤'} {i.board.title}
      </span>
      {i.column && (
        <span className="myday-col" style={{ ['--col' as string]: i.column.color ?? 'var(--muted)' }}>
          {i.column.name}
        </span>
      )}
      {i.priority && (
        <span style={{ color: PRIORITY_META[i.priority].color }}>
          {PRIORITY_META[i.priority].icon} {PRIORITY_META[i.priority].label}
        </span>
      )}
      {i.date && (
        <span className={`dl-countdown ${countdown(i.date, undefined, !!i.done).cls}`}>
          ⏰ {formatDate(i.date)}
        </span>
      )}
      {i.checklist && (
        <span>
          ☑ {i.checklist.done}/{i.checklist.total}
        </span>
      )}
      {!i.mine && i.kind === 'card' && !i.planned && <span className="tag">niet toegewezen</span>}
    </div>
  )

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Goedemorgen' : hour < 18 ? 'Goedemiddag' : 'Goedenavond'
  const name = ws.settings.userName

  return (
    <div className="myday-view planner">
      <div className="myday-hero">
        <div>
          <h1>
            ☀️ {greet}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="muted">{new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <span className="spacer" />
        {plan.length > 0 && (
          <div className="plan-progress" title={`${doneCount} van ${plan.length} af`}>
            <strong>
              {doneCount}/{plan.length}
            </strong>
            <span className="muted small">af vandaag</span>
            <div className="progress big">
              <div style={{ width: `${(doneCount / plan.length) * 100}%` }} />
            </div>
          </div>
        )}
      </div>

      {noName && (
        <div className="panel notice">
          <span>Vul je naam in bij je profiel, dan kan Mijn dag zien welke kaarten van jou zijn.</span>
          <button className="btn small" onClick={() => setModal('settings', 'profile')}>
            Naam instellen
          </button>
        </div>
      )}

      <section className="planner-main">
        <h2>📝 Mijn plan voor vandaag</h2>

        <QuickPlanAdd defaultWs={ws.path} defaultBoard={currentBoard} order={nextOrder()} onAdded={() => void load()} />

        {earlier.length > 0 && (
          <div className="panel notice earlier">
            <span>
              <strong>{earlier.length}</strong> taak{earlier.length === 1 ? '' : 'en'} van een eerdere dag nog niet af
            </span>
            <button className="btn small primary" onClick={moveEarlierToToday}>
              Naar vandaag
            </button>
          </div>
        )}

        <div className="plan-list" onDragOver={(e) => dragKey && e.preventDefault()} onDrop={() => dropOn(null)}>
          {plan.map((i) => (
            <div
              key={i.key}
              className={`plan-row ${i.done ? 'done' : ''} ${overKey === i.key ? 'drop-before' : ''}`}
              draggable
              onDragStart={() => setDragKey(i.key)}
              onDragEnd={() => {
                setDragKey(null)
                setOverKey(null)
              }}
              onDragOver={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setOverKey(i.key)
              }}
              onDrop={(e) => {
                e.stopPropagation()
                dropOn(i)
              }}
            >
              <span className="plan-grip" title="Slepen om de volgorde te veranderen">
                ⋮⋮
              </span>
              <button className={`plan-check ${i.done ? 'on' : ''}`} onClick={() => toggleDone(i)} title={i.done ? 'Toch nog niet af' : 'Afvinken'}>
                {i.done ? '✓' : ''}
              </button>
              <div className="myday-main" onClick={() => void openItem(i)}>
                <div className="myday-title">{i.title}</div>
                {meta(i)}
              </div>
              <button className="icon-btn small" onClick={() => removeFromPlan(i)} title="Van mijn plan halen">
                ✕
              </button>
            </div>
          ))}
          {!loading && plan.length === 0 && (
            <div className="plan-empty">
              <p>
                <strong>Wat ga je vandaag doen?</strong>
              </p>
              <p className="muted small">
                Typ hierboven een nieuwe taak, of zet kaarten op je dag vanuit een bord: <b>Ctrl + klik</b> op een kaart,{' '}
                <b>rechtsklik → Op mijn dag zetten</b>, of <b>☀️ Op mijn dag zetten</b> in de kaart.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

/** Waar een nieuwe taak terechtkomt; onthouden per pc. */
type Dest = { ws: string; board: string }
const DEST_KEY = 'myday:dest'
function readDest(): Dest | null {
  try {
    return JSON.parse(localStorage.getItem(DEST_KEY) ?? 'null') as Dest | null
  } catch {
    return null
  }
}

/**
 * Nieuwe taak direct op het plan van vandaag: typ de titel en Enter. Rechts in het veld staat waar hij komt;
 * klik erop voor al je borden, per organisatie.
 */
function QuickPlanAdd(props: { defaultWs: string; defaultBoard: string | null; order: number; onAdded(): void }): JSX.Element {
  const [orgs, setOrgs] = useState<WorkspaceRef[]>([])
  const [boards, setBoards] = useState<Record<string, CaptureBoard[]>>({})
  const [me, setMe] = useState<Record<string, { userName: string; autoAssignMe: boolean }>>({})
  const [dest, setDest] = useState<Dest | null>(null)
  const [picking, setPicking] = useState(false)
  const [title, setTitle] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  // alle organisaties en hun borden
  useEffect(() => {
    let live = true
    void window.api.capture.context().then(async (c) => {
      const lists = await Promise.all(c.workspaces.map((w) => window.api.capture.boards(w.path).catch(() => null)))
      if (!live) return
      const b: Record<string, CaptureBoard[]> = {}
      const m: Record<string, { userName: string; autoAssignMe: boolean }> = {}
      c.workspaces.forEach((w, i) => {
        const r = lists[i]
        if (!r) return
        b[w.path] = r.boards
        m[w.path] = { userName: r.userName, autoAssignMe: r.autoAssignMe }
      })
      setOrgs(c.workspaces.filter((w) => b[w.path]?.length))
      setBoards(b)
      setMe(m)
    })
    return () => {
      live = false
    }
  }, [])

  // bestemming: je laatste keuze, anders het bord waar je net was
  const valid = (d: Dest | null): d is Dest => !!d && !!boards[d.ws]?.some((x) => x.slug === d.board)
  const fallback: Dest | null = boards[props.defaultWs]?.length
    ? { ws: props.defaultWs, board: boards[props.defaultWs].some((x) => x.slug === props.defaultBoard) ? props.defaultBoard! : boards[props.defaultWs][0].slug }
    : orgs[0]
      ? { ws: orgs[0].path, board: boards[orgs[0].path][0].slug }
      : null
  const target = valid(dest) ? dest : valid(readDest()) ? readDest() : fallback
  const org = orgs.find((o) => o.path === target?.ws)
  const board = target ? boards[target.ws]?.find((x) => x.slug === target.board) : undefined

  const choose = (d: Dest): void => {
    setDest(d)
    setPicking(false)
    try {
      localStorage.setItem(DEST_KEY, JSON.stringify(d))
    } catch {
      /* negeren */
    }
    input.current?.focus()
  }

  // ergens anders klikken of Escape sluit de bordkeuze
  useEffect(() => {
    if (!picking) return
    const down = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node)) setPicking(false)
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setPicking(false)
      }
    }
    document.addEventListener('mousedown', down)
    window.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', key, true)
    }
  }, [picking])

  const add = async (): Promise<void> => {
    const t = title.trim()
    if (!t || !target) return
    setTitle('')
    const who = me[target.ws] ?? { userName: '', autoAssignMe: false }
    await window.api.capture.create(target.ws, target.board, {
      title: t,
      planned: { [who.userName]: todayIso() },
      planOrder: { [who.userName]: props.order },
      assignee: who.autoAssignMe && who.userName ? who.userName : undefined
    })
    props.onAdded()
  }

  return (
    <div className="plan-add" ref={box}>
      <div className="plan-add-field">
        <input
          ref={input}
          className="input"
          placeholder="＋ Nieuwe taak voor vandaag (Enter)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
        {board && (
          <button
            className={`plan-dest ${picking ? 'open' : ''}`}
            style={{ ['--org' as string]: org?.color ?? 'var(--accent)' }}
            onClick={() => setPicking(!picking)}
            title="Op welk bord komt de nieuwe taak?"
          >
            {orgs.length > 1 && org && (
              <>
                <OrgBadge name={org.name} color={org.color} icon={org.icon} shared={org.shared} size={16} />
                <span className="plan-dest-org">{org.name}</span>
                <span className="muted">›</span>
              </>
            )}
            <span className="plan-dest-board">{board.title}</span>
            <span className="muted">▾</span>
          </button>
        )}
      </div>
      {picking && (
        <div className="plan-dest-picker">
          {orgs.map((o) => (
            <div key={o.path} className="plan-dest-org-row">
              <span className="plan-dest-org-name">
                <OrgBadge name={o.name} color={o.color} icon={o.icon} shared={o.shared} size={18} /> {o.name}
              </span>
              <div className="plan-dest-boards">
                {boards[o.path].map((b) => (
                  <button
                    key={b.slug}
                    className={`chip ${target?.ws === o.path && target.board === b.slug ? 'on' : ''}`}
                    style={{ ['--chip' as string]: o.color || 'var(--accent)' }}
                    onClick={() => choose({ ws: o.path, board: b.slug })}
                  >
                    {b.icon ? b.icon + ' ' : ''}
                    {b.title}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CaptureBoard, MyDayItem, MyDayResult, WorkspaceRef } from '@shared/types'
import { plusDays as plus, todayIso } from '@shared/util'
import { useStore } from '../store'
import { OrgBadge } from '../components/OrgSwitcher'
import { formatDate, PRIORITY_META, Switch } from '../components/ui'
import { countdown, KIND_META } from './DeadlinesView'
import { FilterDropdown } from '../components/Toolbar'
import { friendlyError } from '../errors'

const pref = {
  get(k: string, d: boolean): boolean {
    try {
      const v = localStorage.getItem(k)
      return v === null ? d : v === '1'
    } catch {
      return d
    }
  },
  set(k: string, v: boolean): void {
    try {
      localStorage.setItem(k, v ? '1' : '0')
    } catch {
      /* negeren */
    }
  }
}

const PRIO_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 }
const byPriorityThenDate = (a: MyDayItem, b: MyDayItem): number =>
  (PRIO_RANK[a.priority ?? ''] ?? 9) - (PRIO_RANK[b.priority ?? ''] ?? 9) || (a.date ?? '9999').localeCompare(b.date ?? '9999')

/** "Mijn dag": plan je dag met kaarten van alle borden en organisaties. */
export function MyDayView(): JSX.Element {
  const ws = useStore((s) => s.ws)!
  const currentBoard = useStore((s) => s.boardSlug)
  const { openItem, setModal, toast } = useStore.getState()
  const [data, setData] = useState<MyDayResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [unassigned, setUnassigned] = useState(() => pref.get('myday:unassigned', false))
  const [dragKey, setDragKey] = useState<string | null>(null)
  // organisaties die je niet in de suggesties wilt zien (onthouden per computer)
  const [hiddenOrgs, setHiddenOrgs] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem('myday:hiddenOrgs') ?? '[]') as string[])
    } catch {
      return new Set()
    }
  })
  const [orgList, setOrgList] = useState<WorkspaceRef[]>([])
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set())
  // "Later" en "Zonder deadline" standaard ingeklapt, zodat de lijst rustig blijft
  const [shut, setShut] = useState<Set<string>>(new Set(['later', 'nodue']))
  const toggleShut = (key: string): void => {
    const n = new Set(shut)
    if (n.has(key)) n.delete(key)
    else n.add(key)
    setShut(n)
  }
  useEffect(() => {
    void window.api.capture.context().then((c) => setOrgList(c.workspaces))
  }, [])
  const toggleOrg = (path: string): void => {
    const n = new Set(hiddenOrgs)
    if (n.has(path)) n.delete(path)
    else n.add(path)
    setHiddenOrgs(n)
    try {
      localStorage.setItem('myday:hiddenOrgs', JSON.stringify([...n]))
    } catch {
      /* negeren */
    }
  }
  const [overKey, setOverKey] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await window.api.myday.collect(unassigned))
    } finally {
      setLoading(false)
    }
  }, [unassigned])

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
  const agenda = items
    .filter((i) => i.kind === 'event' && i.date! <= today && (i.endDate && i.endDate > i.date! ? i.endDate : i.date!) >= today)
    .sort((a, b) => (a.time ?? '00:00').localeCompare(b.time ?? '00:00'))
  const upcoming = items
    .filter((i) => i.kind === 'event' && i.date! > today && i.date! <= plus(7))
    .sort((a, b) => (a.date! + (a.time ?? '')).localeCompare(b.date! + (b.time ?? '')))
  const candidates = items.filter((i) => i.kind === 'card' && !i.done && !i.planned && !hiddenOrgs.has(i.wsPath))
  const suggestions: { key: string; title: string; items: MyDayItem[] }[] = [
    { key: 'overdue', title: 'Verlopen', items: candidates.filter((i) => i.date && i.date < today) },
    { key: 'today', title: 'Deadline vandaag', items: candidates.filter((i) => i.date === today) },
    { key: 'tomorrow', title: 'Deadline morgen', items: candidates.filter((i) => i.date === plus(1)) },
    { key: 'doing', title: 'Al mee bezig', items: candidates.filter((i) => !i.date && i.column && !i.column.first) },
    { key: 'week', title: 'Deze week', items: candidates.filter((i) => i.date && i.date > plus(1) && i.date <= plus(7)) },
    { key: 'later', title: 'Later', items: candidates.filter((i) => i.date && i.date > plus(7)) },
    { key: 'nodue', title: 'Zonder deadline', items: candidates.filter((i) => !i.date && (!i.column || i.column.first)) }
  ]
  for (const s of suggestions) s.items.sort(byPriorityThenDate)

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

      <div className="planner-grid">
        {/* ---------- links: mijn plan ---------- */}
        <section className="planner-main">
          <h2>📝 Mijn plan voor vandaag</h2>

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
                <p className="muted small">Kies rechts uit de suggesties met ＋, of typ hieronder een nieuwe taak.</p>
              </div>
            )}
          </div>

          <QuickPlanAdd defaultWs={ws.path} defaultBoard={currentBoard} order={nextOrder()} onAdded={() => void load()} />
        </section>

        {/* ---------- rechts: agenda en suggesties ---------- */}
        <aside className="planner-side">
          <section>
            <h3>📅 Vandaag in je agenda</h3>
            {agenda.length === 0 ? (
              <p className="muted small">Geen afspraken of deadlines vandaag.</p>
            ) : (
              <div className="agenda-list">
                {agenda.map((e) => (
                  <div key={e.key} className="agenda-row" onClick={() => void openItem(e)}>
                    <span className="agenda-time mono">{e.time ?? 'hele dag'}</span>
                    <span>{KIND_META[e.eventKind ?? 'event'].icon}</span>
                    <span className="agenda-title">{e.title}</span>
                    {e.people && e.people.length > 0 && <span className="muted small">met {e.people.join(', ')}</span>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="side-head">
              <h3>💡 Suggesties</h3>
              <span className="spacer" />
              {orgList.length > 0 && (
                <FilterDropdown
                  label="Organisaties"
                  count={orgList.some((o) => hiddenOrgs.has(o.path)) ? 1 : 0}
                  valueLabel={`${orgList.filter((o) => !hiddenOrgs.has(o.path)).length} van ${orgList.length}`}
                >
                  {orgList.map((o) => (
                    <label key={o.path} className="fdrop-item">
                      <input type="checkbox" checked={!hiddenOrgs.has(o.path)} onChange={() => toggleOrg(o.path)} />
                      <OrgBadge name={o.name} color={o.color} icon={o.icon} shared={o.shared} size={18} /> {o.name}
                    </label>
                  ))}
                </FilterDropdown>
              )}
              <Switch
                on={unassigned}
                onChange={(on) => {
                  setUnassigned(on)
                  pref.set('myday:unassigned', on)
                }}
                label="Ook niet-toegewezen"
                title="Ook kaarten zonder persoon (met een deadline) voorstellen"
              />
            </div>
            {suggestions.every((s) => s.items.length === 0) && (
              <p className="muted small">
                {hiddenOrgs.size ? 'Geen suggesties in de gekozen organisaties.' : 'Geen suggesties: er staan geen open kaarten op jouw naam.'}
              </p>
            )}
            {suggestions
              .filter((s) => s.items.length)
              .map((s) => (
                <div key={s.key} className={`suggest-group ${s.key}`}>
                  <button className="suggest-title" onClick={() => toggleShut(s.key)} title={shut.has(s.key) ? 'Uitklappen' : 'Inklappen'}>
                    <span className="suggest-caret">{shut.has(s.key) ? '▸' : '▾'}</span> {s.title} <span className="count">{s.items.length}</span>
                  </button>
                  {!shut.has(s.key) && (openGroups.has(s.key) ? s.items : s.items.slice(0, 8)).map((i) => (
                    <div key={i.key} className="suggest-row">
                      <button className="btn small suggest-add" onClick={() => addToPlan(i)} title="Op mijn plan voor vandaag zetten">
                        ＋
                      </button>
                      <div className="myday-main" onClick={() => void openItem(i)}>
                        <div className="suggest-name">{i.title}</div>
                        {meta(i)}
                      </div>
                    </div>
                  ))}
                  {!shut.has(s.key) && s.items.length > 8 && (
                    <button
                      className="link-btn small suggest-more"
                      onClick={() => {
                        const n = new Set(openGroups)
                        if (n.has(s.key)) n.delete(s.key)
                        else n.add(s.key)
                        setOpenGroups(n)
                      }}
                    >
                      {openGroups.has(s.key) ? 'minder tonen' : `+ ${s.items.length - 8} meer tonen`}
                    </button>
                  )}
                </div>
              ))}
          </section>

          {upcoming.length > 0 && (
            <section>
              <h3>🗓 Binnenkort</h3>
              <div className="agenda-list">
                {upcoming.map((e) => (
                  <div key={e.key} className="agenda-row" onClick={() => void openItem(e)}>
                    <span className="agenda-time">{formatDate(e.date)}</span>
                    <span>{KIND_META[e.eventKind ?? 'event'].icon}</span>
                    <span className="agenda-title">{e.title}</span>
                    {e.time && <span className="muted small">{e.time}</span>}
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}

/** Nieuwe taak direct op het plan van vandaag: kies organisatie en bord, typ de titel, Enter. */
function QuickPlanAdd(props: { defaultWs: string; defaultBoard: string | null; order: number; onAdded(): void }): JSX.Element {
  const [workspaces, setWorkspaces] = useState<WorkspaceRef[]>([])
  const [wsPath, setWsPath] = useState(props.defaultWs)
  const [boards, setBoards] = useState<CaptureBoard[]>([])
  const [board, setBoard] = useState(props.defaultBoard ?? '')
  const [me, setMe] = useState({ userName: '', autoAssignMe: true })
  const [title, setTitle] = useState('')

  useEffect(() => {
    void window.api.capture.context().then((c) => setWorkspaces(c.workspaces))
  }, [])
  useEffect(() => {
    void window.api.capture.boards(wsPath).then((r) => {
      setBoards(r.boards)
      setMe({ userName: r.userName, autoAssignMe: r.autoAssignMe })
      setBoard((b) => (r.boards.some((x) => x.slug === b) ? b : r.boards[0]?.slug ?? ''))
    })
  }, [wsPath])

  const add = async (): Promise<void> => {
    const t = title.trim()
    if (!t || !board) return
    setTitle('')
    await window.api.capture.create(wsPath, board, {
      title: t,
      planned: { [me.userName]: todayIso() },
      planOrder: { [me.userName]: props.order },
      assignee: me.autoAssignMe && me.userName ? me.userName : undefined
    })
    props.onAdded()
  }

  return (
    <div className="plan-add">
      <input
        className="input"
        placeholder="＋ Nieuwe taak voor vandaag (Enter)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && void add()}
      />
      <div className="row small">
        <span className="muted">op</span>
        {workspaces.length > 1 && (
          <select className="select small" value={wsPath} onChange={(e) => setWsPath(e.target.value)} title="Organisatie">
            {workspaces.map((w) => (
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
      </div>
    </div>
  )
}

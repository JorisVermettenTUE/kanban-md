import { CSSProperties, useMemo, useState } from 'react'
import {
  closestCorners,
  CollisionDetection,
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useDroppable,
  useSensor,
  pointerWithin,
  useSensors
} from '@dnd-kit/core'
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { BoardData, Card, Column, Label, Priority, SwimlaneMode } from '@shared/types'
import { autoArchiveAfter, DEFAULT_AUTO_ARCHIVE_DAYS, PRIORITIES } from '@shared/types'
import { orderBetween } from '@shared/util'
import { useStore } from '../store'
import { visibleCards } from '../filter'
import { CardTile } from '../components/CardTile'
import { ask, count, InlineEdit, Menu, PRIORITY_META } from '../components/ui'
import { ARCHIVE_OPTIONS, DayChips } from '../components/Settings'

const SEP = '::'
const cid = (lane: string, col: string): string => `c${SEP}${lane}${SEP}${col}`
/**
 * Waar laat je een kaart los? Eerst kijken waar de muis is (een kaart, anders de kolom eronder); alleen als de muis
 * nergens boven hangt de dichtstbijzijnde hoeken. Alleen op hoeken letten ging mis bij hoge kaarten (bv. een subtaak
 * met "Subtaak van"): die kwamen dan in de kolom ernaast terecht in plaats van in een lege kolom.
 */
const collision: CollisionDetection = (args) => {
  if (String(args.active.id).startsWith(`col${SEP}`)) return closestCorners(args)
  const hits = pointerWithin(args)
  const cards = hits.filter((h) => !String(h.id).startsWith(`c${SEP}`) && !String(h.id).startsWith(`col${SEP}`))
  if (cards.length) return cards
  const lists = hits.filter((h) => String(h.id).startsWith(`c${SEP}`))
  if (lists.length) return lists
  return closestCorners(args)
}
const parseCid = (id: string): { lane: string; col: string } => {
  const [, lane, col] = id.split(SEP)
  return { lane, col }
}
const colDndId = (id: string): string => `col${SEP}${id}`

interface Lane {
  key: string
  title: string
  color?: string
}

function laneOf(card: Card, mode: SwimlaneMode, labels: Label[]): string {
  if (mode === 'assignee') return card.assignee ?? ''
  if (mode === 'priority') return card.priority ?? ''
  // eerste label dat nog bestaat; anders "Zonder label" (zodat de kaart niet verdwijnt)
  if (mode === 'label') return card.labels.find((id) => labels.some((l) => l.id === id)) ?? ''
  return ''
}

function computeLanes(board: BoardData, cards: Card[], mode: SwimlaneMode): Lane[] {
  if (mode === 'none') return [{ key: '', title: '' }]
  if (mode === 'assignee') {
    const team = board.meta.team.map((m) => m.name)
    const names = [...team, ...[...new Set(cards.map((c) => c.assignee).filter((x): x is string => !!x && !team.includes(x)))].sort()]
    return [...names.map((n) => ({ key: n, title: `@${n}` })), { key: '', title: 'Niet toegewezen' }]
  }
  if (mode === 'priority')
    return [
      ...[...PRIORITIES].reverse().map((p) => ({ key: p, title: `${PRIORITY_META[p].icon} ${PRIORITY_META[p].label}`, color: PRIORITY_META[p].color })),
      { key: '', title: 'Geen prioriteit' }
    ]
  return [...board.meta.labels.map((l) => ({ key: l.id, title: l.name, color: l.color })), { key: '', title: 'Zonder label' }]
}

function applyLane(card: Card, mode: SwimlaneMode, lane: string, oldLane: string): Card {
  if (mode === 'assignee') return { ...card, assignee: lane || undefined }
  if (mode === 'priority') return { ...card, priority: (lane || undefined) as Priority | undefined }
  if (mode === 'label') {
    const labels = card.labels.filter((l) => l !== oldLane)
    return { ...card, labels: lane ? [lane, ...labels.filter((l) => l !== lane)] : labels }
  }
  return card
}

export function BoardView(): JSX.Element {
  const board = useStore((s) => s.board)!
  const slug = useStore((s) => s.boardSlug)!
  const filter = useStore((s) => s.filter)
  const sprintFilter = useStore((s) => s.sprintFilter)
  const { updateCards, saveMeta, openCard } = useStore.getState()
  const meta = board.meta
  const mode = meta.settings.swimlanes

  const visible = useMemo(() => visibleCards(board, filter, sprintFilter), [board, filter, sprintFilter])
  const lanes = useMemo(() => computeLanes(board, visible, mode), [board, visible, mode])
  const baseItems = useMemo(() => {
    const m: Record<string, string[]> = {}
    for (const lane of lanes)
      for (const col of meta.columns)
        m[cid(lane.key, col.id)] = visible
          .filter((c) => c.column === col.id && laneOf(c, mode, meta.labels) === lane.key)
          .sort((a, b) => a.order - b.order)
          .map((c) => c.id)
    return m
  }, [lanes, meta.columns, meta.labels, visible, mode])

  const [dragItems, setDragItems] = useState<Record<string, string[]> | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [collapsedLanes, setCollapsedLanes] = useState<Set<string>>(new Set())
  const items = dragItems ?? baseItems
  const byId = useMemo(() => new Map(board.cards.map((c) => [c.id, c])), [board.cards])

  // toetsenbord-verplaatsen gaat via onze eigen sneltoetsen (Shift+pijltjes), zie nav.ts
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const findContainer = (id: string, src = items): string | undefined => {
    if (id.startsWith(`c${SEP}`)) return id
    return Object.keys(src).find((k) => src[k].includes(id))
  }

  const onDragStart = (e: DragStartEvent): void => {
    const id = String(e.active.id)
    setActiveId(id)
    if (!id.startsWith(`col${SEP}`)) setDragItems(baseItems)
  }

  const onDragOver = (e: DragOverEvent): void => {
    const { active, over } = e
    const aid = String(active.id)
    if (!over || aid.startsWith(`col${SEP}`)) return
    const oid = String(over.id)
    setDragItems((prev) => {
      const src = prev ?? baseItems
      const from = findContainer(aid, src)
      const to = oid.startsWith(`col${SEP}`) ? undefined : findContainer(oid, src)
      if (!from || !to || from === to) return prev
      const overItems = src[to]
      const overIndex = overItems.indexOf(oid)
      const translated = active.rect.current.translated
      const below = translated && over.rect ? translated.top > over.rect.top + over.rect.height / 2 : false
      const newIndex = overIndex >= 0 ? overIndex + (below ? 1 : 0) : overItems.length
      return {
        ...src,
        [from]: src[from].filter((x) => x !== aid),
        [to]: [...overItems.slice(0, newIndex), aid, ...overItems.slice(newIndex)]
      }
    })
  }

  const onDragEnd = (e: DragEndEvent): void => {
    const { active, over } = e
    const aid = String(active.id)
    setActiveId(null)
    if (aid.startsWith(`col${SEP}`)) {
      if (over && String(over.id).startsWith(`col${SEP}`) && over.id !== active.id) {
        const ids = meta.columns.map((c) => colDndId(c.id))
        const columns = arrayMove(meta.columns, ids.indexOf(aid), ids.indexOf(String(over.id)))
        void saveMeta({ ...meta, columns })
      }
      return
    }
    const src = dragItems ?? baseItems
    setDragItems(null)
    if (!over) return
    const container = findContainer(aid, src)
    if (!container) return
    let list = src[container]
    const oid = String(over.id)
    if (findContainer(oid, src) === container && !oid.startsWith(`c${SEP}`)) {
      const oldIndex = list.indexOf(aid)
      const newIndex = list.indexOf(oid)
      if (oldIndex !== newIndex && newIndex >= 0) list = arrayMove(list, oldIndex, newIndex)
    }
    const { lane, col } = parseCid(container)
    const card = byId.get(aid)
    if (!card) return
    const idx = list.indexOf(aid)
    const prev = byId.get(list[idx - 1])
    const next = byId.get(list[idx + 1])
    let order = orderBetween(prev?.order, next?.order)
    const changed: Card[] = []
    const needsRenumber = prev && next && (next.order - prev.order < 1e-6 || prev.order >= next.order)
    if (needsRenumber) {
      list.forEach((id, i) => {
        const c = byId.get(id)
        if (!c) return
        const o = (i + 1) * 1000
        if (id === aid) order = o
        else if (c.order !== o) changed.push({ ...c, order: o })
      })
    }
    const oldLane = laneOf(card, mode, meta.labels)
    let moved: Card = { ...card, column: col, order }
    if (lane !== oldLane) moved = applyLane(moved, mode, lane, oldLane)
    if (moved.column === card.column && moved.order === card.order && lane === oldLane && !changed.length) return
    void updateCards([moved, ...changed], 'verplaatsen')
  }

  const bg: CSSProperties = {}
  if (meta.settings.background) bg.background = meta.settings.background
  if (meta.settings.backgroundImage)
    bg.backgroundImage = `url("${window.api.attachments.url(slug, '_board', meta.settings.backgroundImage)}")`

  const activeCard = activeId ? byId.get(activeId) : undefined
  const activeCol = activeId?.startsWith(`col${SEP}`) ? meta.columns.find((c) => colDndId(c.id) === activeId) : undefined

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActiveId(null)
        setDragItems(null)
      }}
    >
      <div className={`board ${meta.settings.backgroundImage ? 'has-bg-image' : ''}`} style={bg}>
        {mode === 'none' ? (
          <div className="columns">
            <SortableContext items={meta.columns.map((c) => colDndId(c.id))} strategy={horizontalListSortingStrategy}>
              {meta.columns.map((col) => (
                <SortableColumn key={col.id} column={col} board={board} count={items[cid('', col.id)]?.length ?? 0}>
                  <CardList containerId={cid('', col.id)} ids={items[cid('', col.id)] ?? []} byId={byId} board={board} slug={slug} activeId={activeId} onOpen={openCard} />
                  <QuickAdd column={col.id} />
                </SortableColumn>
              ))}
            </SortableContext>
            <AddColumn />
          </div>
        ) : (
          <div className="lanes">
            <div className="lane-header-row">
              {meta.columns.map((col) => (
                <div key={col.id} className={`lane-col-head ${col.collapsed ? 'collapsed' : ''}`}>
                  <ColumnHeader column={col} board={board} count={lanes.reduce((n, l) => n + (items[cid(l.key, col.id)]?.length ?? 0), 0)} />
                </div>
              ))}
            </div>
            {lanes.map((lane) => {
              const count = meta.columns.reduce((n, c) => n + (items[cid(lane.key, c.id)]?.length ?? 0), 0)
              const closed = collapsedLanes.has(lane.key)
              return (
                <div key={lane.key || '_none'} className="lane">
                  <button
                    className="lane-title"
                    onClick={() => {
                      const s = new Set(collapsedLanes)
                      if (closed) s.delete(lane.key)
                      else s.add(lane.key)
                      setCollapsedLanes(s)
                    }}
                  >
                    <span>{closed ? '▸' : '▾'}</span>
                    {lane.color && <span className="dot" style={{ background: lane.color }} />}
                    {lane.title} <span className="count">{count}</span>
                  </button>
                  {!closed && (
                    <div className="lane-row">
                      {meta.columns.map((col) => (
                        <div key={col.id} className={`lane-cell ${col.collapsed ? 'collapsed' : ''}`}>
                          {!col.collapsed && (
                            <>
                              <CardList containerId={cid(lane.key, col.id)} ids={items[cid(lane.key, col.id)] ?? []} byId={byId} board={board} slug={slug} activeId={activeId} onOpen={openCard} />
                              <QuickAdd column={col.id} lane={{ mode, key: lane.key }} compact />
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeCard ? (
          <div className="drag-overlay">
            <CardTile card={activeCard} board={board} boardSlug={slug} dragging />
          </div>
        ) : activeCol ? (
          <div className="column drag-overlay-col">
            <div className="column-head">
              <strong>{activeCol.name}</strong>
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}

function SortableColumn(props: { column: Column; board: BoardData; count: number; children: React.ReactNode }): JSX.Element {
  const { column } = props
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: colDndId(column.id) })
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
    ['--col-color' as string]: column.color ?? 'var(--muted)'
  }
  // telt wat je ziet (filter, zoeken en sprintkeuze meegerekend)
  const count = props.count
  if (column.collapsed)
    return (
      <div ref={setNodeRef} style={style} className="column collapsed" {...attributes} {...listeners}>
        <CollapsedColumn column={column} board={props.board} count={count} />
      </div>
    )
  return (
    <div ref={setNodeRef} style={style} className="column">
      <div className="column-drag" {...attributes} {...listeners}>
        <ColumnHeader column={column} board={props.board} count={count} />
      </div>
      {props.children}
    </div>
  )
}

function CollapsedColumn(props: { column: Column; board: BoardData; count: number }): JSX.Element {
  const saveMeta = useStore((s) => s.saveMeta)
  const meta = props.board.meta
  const { setNodeRef, isOver } = useDroppable({ id: cid('', props.column.id) })
  return (
    <div
      ref={setNodeRef}
      className={`collapsed-inner ${isOver ? 'over' : ''}`}
      onDoubleClick={() =>
        void saveMeta({ ...meta, columns: meta.columns.map((c) => (c.id === props.column.id ? { ...c, collapsed: undefined } : c)) })
      }
      title="Dubbelklik om uit te klappen"
    >
      <span className="count">{props.count}</span>
      <span className="vertical">{props.column.name}</span>
    </div>
  )
}

/** Net ingevoegde kolom: de naam staat meteen klaar om te typen. */
let freshColumn: string | null = null
const takeFresh = (id: string): boolean => {
  if (freshColumn !== id) return false
  freshColumn = null
  return true
}

/** Nieuwe kolom op een bepaalde plek (0 = helemaal vooraan). */
function insertColumn(meta: BoardData['meta'], index: number, name = 'Nieuwe kolom'): void {
  let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kolom'
  while (meta.columns.some((c) => c.id === id)) id += '-2'
  const columns = [...meta.columns]
  columns.splice(index, 0, { id, name })
  freshColumn = id
  void useStore.getState().saveMeta({ ...meta, columns })
}

function ColumnHeader(props: { column: Column; board: BoardData; count: number }): JSX.Element {
  const { column, board } = props
  const meta = board.meta
  const { saveMeta, updateCards, setModal } = useStore.getState()
  const patchCol = (p: Partial<Column>): void =>
    void saveMeta({ ...meta, columns: meta.columns.map((c) => (c.id === column.id ? { ...c, ...p } : c)) })
  const sortBy = (key: 'priority' | 'due' | 'title' | 'created'): void => {
    const cards = board.cards.filter((c) => c.column === column.id)
    const rank = (c: Card): string | number =>
      key === 'priority' ? -PRIORITIES.indexOf(c.priority ?? ('' as Priority)) : key === 'due' ? c.due ?? '9999' : key === 'title' ? c.title.toLowerCase() : c.created
    const sorted = [...cards].sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0))
    void updateCards(sorted.map((c, i) => ({ ...c, order: (i + 1) * 1000 })), 'sorteren')
  }
  const remove = async (): Promise<void> => {
    const others = meta.columns.filter((c) => c.id !== column.id)
    if (!others.length) return
    const cards = board.cards.filter((c) => c.column === column.id)
    if (!(await ask(`Kolom "${column.name}" verwijderen?`, { detail: cards.length ? `${count(cards.length, 'kaart gaat', 'kaarten gaan')} naar "${others[0].name}".` : undefined }))) return
    if (cards.length) void updateCards(cards.map((c) => ({ ...c, column: others[0].id })), 'kolom verwijderen')
    void saveMeta({ ...meta, columns: others })
  }
  return (
    <div className="column-head">
      <span className="col-dot" style={{ background: column.color ?? 'var(--muted)' }} />
      <InlineEdit
        value={column.name}
        className="col-name"
        autoEdit={takeFresh(column.id)}
        onSave={(name) => patchCol({ name })}
      />
      {column.done && <span title="Kaarten hier gelden als afgerond">✓</span>}
      <span className="count" title="Aantal kaarten">
        {props.count}
      </span>
      <span className="spacer" />
      <div onPointerDown={(e) => e.stopPropagation()}>
        <Menu button="⋯" title="Kolommenu">
          {column.collapsed ? (
            <button onClick={() => patchCol({ collapsed: undefined })}>⇥ Uitklappen</button>
          ) : (
            <button onClick={() => patchCol({ collapsed: true })}>⇤ Inklappen</button>
          )}
          <button onClick={() => patchCol({ done: column.done ? undefined : true })}>
            {column.done ? '✗ Niet meer als "klaar" markeren' : '✓ Markeren als "klaar"-kolom'}
          </button>
          {column.done && (
            <>
              <div className="menu-section">Automatisch archiveren na</div>
              <DayChips
                value={autoArchiveAfter(meta.settings)}
                options={ARCHIVE_OPTIONS}
                onChange={(n) =>
                  void saveMeta({ ...meta, settings: { ...meta.settings, autoArchiveDays: n === DEFAULT_AUTO_ARCHIVE_DAYS ? undefined : n } }).then(() =>
                    useStore.getState().autoArchive()
                  )
                }
              />
            </>
          )}
          <hr />
          <button onClick={() => insertColumn(meta, meta.columns.findIndex((c) => c.id === column.id))}>⇠ Kolom links invoegen</button>
          <button onClick={() => insertColumn(meta, meta.columns.findIndex((c) => c.id === column.id) + 1)}>Kolom rechts invoegen ⇢</button>
          <hr />
          <button onClick={() => sortBy('priority')}>Sorteren op prioriteit</button>
          <button onClick={() => sortBy('due')}>Sorteren op deadline</button>
          <button onClick={() => sortBy('title')}>Sorteren op titel</button>
          <button onClick={() => sortBy('created')}>Sorteren op aanmaakdatum</button>
          <hr />
          <button onClick={() => setModal('boardSettings', 'columns')}>🎨 Kolommen beheren…</button>
          <button
            onClick={async () => {
              const cards = board.cards.filter((c) => c.column === column.id)
              if (cards.length && (await ask(`Alle ${cards.length} kaarten in "${column.name}" archiveren?`, { ok: 'Archiveren', danger: false })))
                void updateCards(cards.map((c) => ({ ...c, archived: true })), 'kolom archiveren')
            }}
          >
            🗄 Alle kaarten archiveren
          </button>
          <button className="danger" onClick={remove}>
            🗑 Kolom verwijderen
          </button>
        </Menu>
      </div>
    </div>
  )
}

function CardList(props: {
  containerId: string
  ids: string[]
  byId: Map<string, Card>
  board: BoardData
  slug: string
  activeId: string | null
  onOpen(id: string): void
}): JSX.Element {
  const { setNodeRef, isOver } = useDroppable({ id: props.containerId })
  return (
    <SortableContext id={props.containerId} items={props.ids} strategy={verticalListSortingStrategy}>
      <div ref={setNodeRef} className={`card-list ${isOver ? 'over' : ''}`} data-container={props.containerId}>
        {props.ids.map((id) => {
          const card = props.byId.get(id)
          return card ? <SortableCard key={id} card={card} board={props.board} slug={props.slug} onOpen={props.onOpen} /> : null
        })}
      </div>
    </SortableContext>
  )
}

function SortableCard(props: { card: Card; board: BoardData; slug: string; onOpen(id: string): void }): JSX.Element {
  const selected = useStore((s) => s.selectedCardId === props.card.id)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.card.id })
  const style: CSSProperties = { transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`sortable-card ${selected ? 'selected' : ''}`}
      data-id={props.card.id}
      onContextMenu={(e) => {
        e.preventDefault()
        useStore.getState().openCardMenu(props.card.id, e.clientX, e.clientY)
      }}
    >
      <CardTile card={props.card} board={props.board} boardSlug={props.slug} onOpen={() => props.onOpen(props.card.id)} />
      <button
        className="card-more"
        title="Meer opties (of rechtsklik)"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          useStore.getState().openCardMenu(props.card.id, r.right - 280, r.bottom + 4)
        }}
      >
        ⋯
      </button>
    </div>
  )
}

function QuickAdd(props: { column: string; lane?: { mode: SwimlaneMode; key: string }; compact?: boolean }): JSX.Element {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const createCard = useStore((s) => s.createCard)
  // titel typen + Enter: kaart wordt gemaakt en meteen geopend om verder in te vullen
  const submit = async (): Promise<void> => {
    const title = text.trim()
    if (!title) return
    setText('')
    setOpen(false)
    let partial: Partial<Card> = { title, column: props.column }
    if (props.lane && props.lane.key) partial = { ...partial, ...applyLane({ labels: [] as string[], ...partial } as Card, props.lane.mode, props.lane.key, '') }
    await createCard(partial, true)
  }
  if (!open)
    return (
      <button className={`quick-add-btn ${props.compact ? 'compact' : ''}`} onClick={() => setOpen(true)}>
        ＋ {props.compact ? '' : 'Kaart toevoegen'}
      </button>
    )
  return (
    <div className="quick-add">
      <input
        className="quick-add-input"
        autoFocus
        placeholder="Titel van de kaart"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => !text.trim() && setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void submit()
          }
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      <div className="row">
        <span className="muted small">Enter om toe te voegen</span>
        <span className="spacer" />
        <button className="btn small" onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(false)}>
          Annuleren
        </button>
        <button className="btn small primary" onMouseDown={(e) => e.preventDefault()} onClick={() => void submit()}>
          Toevoegen
        </button>
      </div>
    </div>
  )
}

function AddColumn(): JSX.Element {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const board = useStore((s) => s.board)!
  const saveMeta = useStore((s) => s.saveMeta)
  const submit = (): void => {
    const n = name.trim()
    setAdding(false)
    setName('')
    if (!n) return
    let id = n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kolom'
    while (board.meta.columns.some((c) => c.id === id)) id += '-2'
    void saveMeta({ ...board.meta, columns: [...board.meta.columns, { id, name: n }] })
  }
  return adding ? (
    <div className="column add-column">
      <input
        className="inline-input"
        autoFocus
        placeholder="Naam van de kolom"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={submit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit()
          if (e.key === 'Escape') setAdding(false)
        }}
      />
    </div>
  ) : (
    <button className="add-column-btn" onClick={() => setAdding(true)}>
      ＋ Kolom
    </button>
  )
}

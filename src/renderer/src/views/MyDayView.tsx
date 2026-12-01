import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MyDayItem, MyDayResult } from '@shared/types'
import { todayIso } from '@shared/util'
import { useStore } from '../store'
import { OrgBadge } from '../components/OrgSwitcher'
import { formatDate, PRIORITY_META } from '../components/ui'
import { countdown, KIND_META } from './DeadlinesView'
import { googleCalendarUrl } from '../calendar'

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

function plus(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const PRIO_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 }

/** "Mijn dag": wat op jouw naam staat, over alle borden én organisaties heen. */
export function MyDayView(): JSX.Element {
  const ws = useStore((s) => s.ws)!
  const { openItem, setModal, toast } = useStore.getState()
  const [data, setData] = useState<MyDayResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [unassigned, setUnassigned] = useState(() => pref.get('myday:unassigned', false))
  const [hiddenOrgs, setHiddenOrgs] = useState<Set<string>>(new Set())
  const [completing, setCompleting] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    setLoading(true)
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
  const items = useMemo(() => (data?.items ?? []).filter((i) => !hiddenOrgs.has(i.wsPath) && !completing.has(i.key)), [data, hiddenOrgs, completing])
  const orgs = useMemo(() => {
    const m = new Map<string, MyDayItem['org'] & { path: string; n: number }>()
    for (const i of data?.items ?? []) {
      const o = m.get(i.wsPath) ?? { ...i.org, path: i.wsPath, n: 0 }
      o.n++
      m.set(i.wsPath, o)
    }
    return [...m.values()]
  }, [data])

  const sortFn = (a: MyDayItem, b: MyDayItem): number =>
    (a.date ?? '9999').localeCompare(b.date ?? '9999') ||
    (a.time ?? '99').localeCompare(b.time ?? '99') ||
    (PRIO_RANK[a.priority ?? ''] ?? 9) - (PRIO_RANK[b.priority ?? ''] ?? 9)

  const groups: { key: string; title: string; hint?: string; items: MyDayItem[] }[] = [
    { key: 'overdue', title: 'Verlopen', items: [] },
    { key: 'today', title: 'Vandaag', items: [] },
    { key: 'tomorrow', title: 'Morgen', items: [] },
    { key: 'week', title: 'Deze week', items: [] },
    { key: 'later', title: 'Binnenkort', hint: 'deadlines en events in de komende twee weken', items: [] },
    { key: 'doing', title: 'Bezig zonder deadline', hint: 'jouw kaarten die al voorbij de eerste kolom zijn', items: [] }
  ]
  const g = Object.fromEntries(groups.map((x) => [x.key, x.items]))
  for (const i of items) {
    const end = i.endDate && i.endDate > (i.date ?? '') ? i.endDate : i.date
    if (!i.date) g.doing.push(i)
    else if ((end ?? i.date) < today) g.overdue.push(i)
    else if (i.date <= today) g.today.push(i)
    else if (i.date === plus(1)) g.tomorrow.push(i)
    else if (i.date <= plus(7)) g.week.push(i)
    else g.later.push(i)
  }
  for (const gr of groups) gr.items.sort(sortFn)

  const noName = Object.values(data?.names ?? {}).every((n) => !n)
  const todayCount = g.overdue.length + g.today.length

  const complete = async (i: MyDayItem): Promise<void> => {
    setCompleting((s) => new Set(s).add(i.key))
    try {
      await window.api.myday.complete(i.wsPath, i.board.slug, i.id)
      toast(`✓ "${i.title}" afgerond`)
    } catch (e) {
      setCompleting((s) => {
        const n = new Set(s)
        n.delete(i.key)
        return n
      })
      toast(`Fout: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const row = (i: MyDayItem): JSX.Element => {
    const cd = i.date ? countdown(i.date, i.endDate, false) : null
    const isEvent = i.kind === 'event'
    return (
      <div key={i.key} className={`myday-row ${isEvent ? 'is-event' : ''}`} onClick={() => void openItem(i)}>
        {isEvent ? (
          <span className="myday-check event" title={KIND_META[i.eventKind ?? 'deadline'].label}>
            {KIND_META[i.eventKind ?? 'deadline'].icon}
          </span>
        ) : (
          <button
            className="myday-check"
            title="Afronden (naar de klaar-kolom)"
            onClick={(e) => {
              e.stopPropagation()
              void complete(i)
            }}
          />
        )}
        <div className="myday-main">
          <div className="myday-title">
            {i.timerRunning && <span title="Timer loopt">⏱ </span>}
            {i.title}
          </div>
          <div className="dl-meta">
            {orgs.length > 1 && (
              <span className="myday-org">
                <OrgBadge name={i.org.name} color={i.org.color} icon={i.org.icon} size={16} /> {i.org.name}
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
            {i.checklist && (
              <span>
                ☑ {i.checklist.done}/{i.checklist.total}
              </span>
            )}
            {!i.mine && <span className="tag">niet toegewezen</span>}
            {i.people && i.people.length > 0 && <span>👥 met {i.people.join(', ')}</span>}
          </div>
        </div>
        <div className="myday-when">
          {i.date && (
            <>
              <span className={`dl-countdown ${cd?.cls ?? ''}`}>{cd?.text}</span>
              <span className="muted small">
                {formatDate(i.date)}
                {i.time ? ` · ${i.time}` : ''}
              </span>
            </>
          )}
        </div>
        {i.date && (
          <button
            className="icon-btn small"
            title="In Google Agenda zetten"
            onClick={(e) => {
              e.stopPropagation()
              void window.api.shell.openExternal(googleCalendarUrl({ title: i.title, date: i.date!, endDate: i.endDate, time: i.time, details: `${i.org.name} · ${i.board.title}` }))
            }}
          >
            📅
          </button>
        )}
      </div>
    )
  }

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Goedemorgen' : hour < 18 ? 'Goedemiddag' : 'Goedenavond'
  const name = ws.settings.userName

  return (
    <div className="myday-view">
      <div className="myday-hero">
        <div>
          <h1>
            ☀️ {greet}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="muted">
            {new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })} ·{' '}
            {loading ? 'laden…' : todayCount ? `${todayCount} ding${todayCount === 1 ? '' : 'en'} voor vandaag` : 'niets dringends vandaag 🎉'}
          </p>
        </div>
        <span className="spacer" />
        <button className="btn" onClick={() => void load()} title="Vernieuwen">
          ⟳
        </button>
      </div>

      {noName && (
        <div className="panel notice">
          <span>Stel je naam in, dan kan "Mijn dag" zien welke kaarten van jou zijn. Doe dit per organisatie, onder Instellingen → Algemeen.</span>
          <button className="btn small" onClick={() => setModal('settings', 'general')}>
            Naam instellen
          </button>
        </div>
      )}

      <div className="myday-filters">
        {orgs.length > 1 &&
          orgs.map((o) => (
            <button
              key={o.path}
              className={`chip ${hiddenOrgs.has(o.path) ? '' : 'on'}`}
              style={{ ['--chip' as string]: o.color }}
              onClick={() => {
                const n = new Set(hiddenOrgs)
                if (n.has(o.path)) n.delete(o.path)
                else n.add(o.path)
                setHiddenOrgs(n)
              }}
            >
              {o.icon ? o.icon + ' ' : ''}
              {o.name} ({o.n})
            </button>
          ))}
        <span className="spacer" />
        <label className="check-row small">
          <input
            type="checkbox"
            checked={unassigned}
            onChange={(e) => {
              setUnassigned(e.target.checked)
              pref.set('myday:unassigned', e.target.checked)
            }}
          />
          Ook niet-toegewezen kaarten met een deadline
        </label>
      </div>

      {!loading && items.length === 0 && (
        <div className="dl-empty">
          <p>Niets op jouw naam met een deadline of in uitvoering. Lekker bezig! ☕</p>
        </div>
      )}

      {groups
        .filter((gr) => gr.items.length)
        .map((gr) => (
          <section key={gr.key} className={`dl-group ${gr.key}`}>
            <h3>
              {gr.title} <span className="count">{gr.items.length}</span>
              {gr.hint && <span className="muted small myday-hint">{gr.hint}</span>}
            </h3>
            <div className="myday-list">{gr.items.map(row)}</div>
          </section>
        ))}
    </div>
  )
}

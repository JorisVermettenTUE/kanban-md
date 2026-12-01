import { useEffect, useState } from 'react'
import type { AppPrefs, BoardMeta, CardDisplay, Column, CustomTheme, FieldDef, FieldType, Label, Template, WorkspaceSettings } from '@shared/types'
import { DEFAULT_SHORTCUTS, PRIORITIES, SHORTCUT_LABELS } from '@shared/types'
import { useStore } from '../store'
import { ColorPicker, Modal, PRIORITY_META, textColorFor } from './ui'
import { OrgBadge } from './OrgSwitcher'
import { eventToShortcut } from '../shortcuts'

const WS_TABS = [
  ['look', '🎨 Uiterlijk'],
  ['shortcuts', '⌨ Sneltoetsen'],
  ['general', '⚙ Algemeen'],
  ['templates', '🧩 Sjablonen']
] as const
const BOARD_TABS = [
  ['board', '▤ Bord'],
  ['columns', '▥ Kolommen'],
  ['labels', '🏷 Labels'],
  ['fields', '🧾 Eigen velden'],
  ['cards', '🃏 Kaartweergave']
] as const

export function Settings(): JSX.Element {
  const { settingsTab, setModal, board } = useStore()
  const [tab, setTab] = useState(settingsTab)
  return (
    <Modal onClose={() => setModal(null)} wide title="Instellingen">
      <div className="settings">
        <nav className="settings-nav">
          <div className="sidebar-section">Werkruimte</div>
          {WS_TABS.map(([id, label]) => (
            <button key={id} className={`board-link ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
          {board && (
            <>
              <div className="sidebar-section">Bord: {board.meta.title}</div>
              {BOARD_TABS.map(([id, label]) => (
                <button key={id} className={`board-link ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </>
          )}
        </nav>
        <div className="settings-body">
          {tab === 'look' && <LookTab />}
          {tab === 'shortcuts' && <ShortcutsTab />}
          {tab === 'general' && <GeneralTab />}
          {tab === 'templates' && <TemplatesTab />}
          {board && tab === 'board' && <BoardTab />}
          {board && tab === 'columns' && <ColumnsTab />}
          {board && tab === 'labels' && <LabelsTab />}
          {board && tab === 'fields' && <FieldsTab />}
          {board && tab === 'cards' && <CardsTab />}
        </div>
      </div>
    </Modal>
  )
}

function useWs(): [WorkspaceSettings, (p: Partial<WorkspaceSettings>) => void] {
  const settings = useStore((s) => s.ws!.settings)
  const save = useStore((s) => s.saveSettings)
  return [settings, (p) => void save({ ...settings, ...p })]
}

function useMeta(): [BoardMeta, (m: BoardMeta) => void] {
  const meta = useStore((s) => s.board!.meta)
  const save = useStore((s) => s.saveMeta)
  return [meta, (m) => void save(m)]
}

const THEME_VARS = ['bg', 'bg-elev', 'bg-col', 'card', 'text', 'muted', 'border']

function LookTab(): JSX.Element {
  const [s, set] = useWs()
  const [newTheme, setNewTheme] = useState('')
  const editing = s.customThemes.find((t) => t.name === s.theme)
  const updateTheme = (t: CustomTheme): void => set({ customThemes: s.customThemes.map((x) => (x.name === t.name ? t : x)) })
  const cssVar = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()
  return (
    <div className="form">
      <h3>Thema</h3>
      <div className="seg wrap">
        {[
          ['system', '🖥 Systeem'],
          ['light', '☀ Licht'],
          ['dark', '🌙 Donker']
        ].map(([v, l]) => (
          <button key={v} className={s.theme === v ? 'on' : ''} onClick={() => set({ theme: v })}>
            {l}
          </button>
        ))}
        {s.customThemes.map((t) => (
          <button key={t.name} className={s.theme === t.name ? 'on' : ''} onClick={() => set({ theme: t.name })}>
            ✦ {t.name}
          </button>
        ))}
      </div>
      <div className="row">
        <input className="input" placeholder="Naam nieuw eigen thema" value={newTheme} onChange={(e) => setNewTheme(e.target.value)} />
        <button
          className="btn"
          disabled={!newTheme.trim() || s.customThemes.some((t) => t.name === newTheme.trim())}
          onClick={() => {
            const base = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
            const vars: Record<string, string> = {}
            for (const v of THEME_VARS) vars[v] = cssVar(v)
            set({ customThemes: [...s.customThemes, { name: newTheme.trim(), base, vars }], theme: newTheme.trim() })
            setNewTheme('')
          }}
        >
          ＋ Thema maken (op basis van huidig)
        </button>
      </div>
      {editing && (
        <div className="panel">
          <h4>Thema "{editing.name}" bewerken</h4>
          <div className="seg">
            {(['light', 'dark'] as const).map((b) => (
              <button key={b} className={editing.base === b ? 'on' : ''} onClick={() => updateTheme({ ...editing, base: b })}>
                Basis: {b === 'light' ? 'licht' : 'donker'}
              </button>
            ))}
          </div>
          <div className="var-grid">
            {THEME_VARS.map((v) => (
              <label key={v} className="var-row">
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(editing.vars[v] ?? '') ? editing.vars[v] : '#888888'} onChange={(e) => updateTheme({ ...editing, vars: { ...editing.vars, [v]: e.target.value } })} />
                <code>--{v}</code>
              </label>
            ))}
          </div>
          <button
            className="btn danger small"
            onClick={() => set({ customThemes: s.customThemes.filter((t) => t.name !== editing.name), theme: 'system' })}
          >
            Thema verwijderen
          </button>
        </div>
      )}

      <h3>Accentkleur</h3>
      <ColorPicker value={s.accent} onChange={(accent) => set({ accent: accent || '#5b6cff' })} />

      <h3>Lettergrootte: {s.fontSize}px</h3>
      <input type="range" min={11} max={20} value={s.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} />

      <label className="check-row">
        <input type="checkbox" checked={s.compact} onChange={(e) => set({ compact: e.target.checked })} /> Compacte modus (smallere kolommen, minder ruimte)
      </label>

      <h3>Eigen CSS</h3>
      <p className="muted small">
        Voor de echte knutselaar: alles is aan te passen. Bijvoorbeeld <code>.card {'{'} border-radius: 0 {'}'}</code> of <code>:root {'{'} --col-width: 340px {'}'}</code>.
      </p>
      <textarea className="input mono" rows={6} value={s.customCss} onChange={(e) => set({ customCss: e.target.value })} spellCheck={false} />
    </div>
  )
}

function ShortcutsTab(): JSX.Element {
  const [s, set] = useWs()
  const [recording, setRecording] = useState<string | null>(null)
  return (
    <div className="form">
      <p className="muted small">Klik op een sneltoets en druk de nieuwe combinatie in. Esc annuleert.</p>
      <table className="table compact">
        <tbody>
          {Object.keys(DEFAULT_SHORTCUTS).map((k) => (
            <tr key={k}>
              <td>{SHORTCUT_LABELS[k] ?? k}</td>
              <td>
                <button
                  className={`kbd-btn ${recording === k ? 'recording' : ''}`}
                  onClick={() => setRecording(k)}
                  onKeyDown={(e) => {
                    if (recording !== k) return
                    e.preventDefault()
                    e.stopPropagation()
                    if (e.key === 'Escape') return setRecording(null)
                    const sc = eventToShortcut(e.nativeEvent)
                    if (!sc || ['Ctrl', 'Alt', 'Shift', 'Ctrl+Shift', 'Ctrl+Alt'].includes(sc)) return
                    set({ shortcuts: { ...s.shortcuts, [k]: sc } })
                    setRecording(null)
                  }}
                  onBlur={() => setRecording(null)}
                >
                  {recording === k ? 'Druk een toets…' : s.shortcuts[k]}
                </button>
              </td>
              <td>
                {s.shortcuts[k] !== DEFAULT_SHORTCUTS[k] && (
                  <button className="link-btn small" onClick={() => set({ shortcuts: { ...s.shortcuts, [k]: DEFAULT_SHORTCUTS[k] } })}>
                    standaard
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Vast: <kbd>←</kbd><kbd>↑</kbd><kbd>→</kbd><kbd>↓</kbd> selecteert een kaart op het bord, Esc sluit vensters of heft de selectie op, Ctrl+Enter plaatst een opmerking.
      </p>
    </div>
  )
}

function GeneralTab(): JSX.Element {
  const [s, set] = useWs()
  const ws = useStore((st) => st.ws!)
  const closeWorkspace = useStore((st) => st.closeWorkspace)
  const [name, setName] = useState(s.userName)
  const [org, setOrg] = useState(s.orgName)
  const orgFallback = ws.path.split(/[\\/]/).pop() ?? ''
  return (
    <div className="form">
      <h3>Organisatie / werkruimte</h3>
      <p className="muted small">
        Gebruik een aparte werkruimte per organisatie (bv. Werk, TU/e, Persoonlijk). Wisselen doe je linksboven in de zijbalk of met{' '}
        <kbd>{s.shortcuts.switchOrg}</kbd>.
      </p>
      <div className="row">
        <OrgBadge name={org || orgFallback} color={s.orgColor} icon={s.orgIcon} size={40} />
        <label style={{ flex: 1 }}>
          Naam
          <input className="input" placeholder={orgFallback} value={org} onChange={(e) => setOrg(e.target.value)} onBlur={() => set({ orgName: org.trim() })} />
        </label>
      </div>
      <div>
        <div className="prop-label">Kleur</div>
        <ColorPicker value={s.orgColor} onChange={(v) => set({ orgColor: v || '#5b6cff' })} />
      </div>
      <div>
        <div className="prop-label">Icoon (leeg = initialen)</div>
        <div className="swatches">
          <button className={`swatch icon ${!s.orgIcon ? 'active' : ''}`} onClick={() => set({ orgIcon: '' })}>Aa</button>
          {ORG_ICONS.map((i) => (
            <button key={i} className={`swatch icon ${s.orgIcon === i ? 'active' : ''}`} onClick={() => set({ orgIcon: i })}>{i}</button>
          ))}
        </div>
      </div>
      <label>
        Jouw naam (voor opmerkingen en "aan mij toewijzen")
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => set({ userName: name.trim() })} />
      </label>
      <label className="check-row">
        <input type="checkbox" checked={s.autoAssignMe} onChange={(e) => set({ autoAssignMe: e.target.checked })} />
        Nieuwe kaarten automatisch aan mij toewijzen{name.trim() ? ` (${name.trim()})` : ' (vul eerst je naam in)'}
      </label>
      <BackgroundPrefs />
      <h3>Pomodoro</h3>
      <div className="row">
        <label className="inline">Focus (min)<input className="input tiny" type="number" min={1} max={180} value={s.pomodoroWork} onChange={(e) => set({ pomodoroWork: Math.max(1, Number(e.target.value) || 25) })} /></label>
        <label className="inline">Korte pauze<input className="input tiny" type="number" min={1} max={60} value={s.pomodoroBreak} onChange={(e) => set({ pomodoroBreak: Math.max(1, Number(e.target.value) || 5) })} /></label>
        <label className="inline">Lange pauze (na 4)<input className="input tiny" type="number" min={1} max={90} value={s.pomodoroLongBreak} onChange={(e) => set({ pomodoroLongBreak: Math.max(1, Number(e.target.value) || 15) })} /></label>
      </div>
      <label className="check-row"><input type="checkbox" checked={s.pomodoroSound} onChange={(e) => set({ pomodoroSound: e.target.checked })} /> Geluid en melding aan het eind van een pomodoro of pauze</label>
      <h3>Werkmap</h3>
      <div className="row">
        <code className="path">{ws.path}</code>
        <button className="btn small" onClick={() => void window.api.workspace.reveal()}>Openen</button>
        <button className="btn small" onClick={() => void closeWorkspace()}>Wisselen</button>
      </div>
      <h3>Geschiedenis met git</h3>
      <label className="check-row">
        <input type="checkbox" checked={s.gitAutoCommit} onChange={(e) => set({ gitAutoCommit: e.target.checked })} />
        Wijzigingen automatisch committen naar een lokale git-repo in de werkmap (15 s na de laatste wijziging)
      </label>
      <p className="muted small">Zo kun je altijd terug in de tijd. Vereist dat git geïnstalleerd is. De map wordt zo nodig een git-repo.</p>
    </div>
  )
}

function TemplatesTab(): JSX.Element {
  const templates = useStore((s) => s.ws!.templates)
  const labels = useStore((s) => s.board?.meta.labels ?? [])
  const { saveTemplate, deleteTemplate } = useStore.getState()
  const [edit, setEdit] = useState<Template | null>(null)
  if (edit)
    return (
      <div className="form">
        <label>Naam<input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
        <div>
          <div className="prop-label">Labels</div>
          <div className="label-picker">
            {labels.map((l) => {
              const on = edit.labels.includes(l.id)
              return (
                <button key={l.id} className={`label toggle ${on ? 'on' : ''}`} style={on ? { background: l.color, color: textColorFor(l.color) } : { borderColor: l.color }} onClick={() => setEdit({ ...edit, labels: on ? edit.labels.filter((x) => x !== l.id) : [...edit.labels, l.id] })}>
                  {l.name}
                </button>
              )
            })}
          </div>
        </div>
        <label>
          Prioriteit
          <select className="select" value={edit.priority ?? ''} onChange={(e) => setEdit({ ...edit, priority: (e.target.value || undefined) as Template['priority'] })}>
            <option value="">—</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}
          </select>
        </label>
        <label>Inhoud (Markdown)<textarea className="input mono" rows={12} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></label>
        <div className="row">
          <button className="btn" onClick={() => setEdit(null)}>Annuleren</button>
          <button className="btn primary" onClick={() => { void saveTemplate(edit); setEdit(null) }} disabled={!edit.name.trim()}>Opslaan</button>
        </div>
      </div>
    )
  return (
    <div className="form">
      <p className="muted small">Sjablonen staan in <code>templates/</code> in je werkmap en zijn te kiezen bij het toevoegen van een kaart.</p>
      {templates.map((t) => (
        <div key={t.slug} className="list-row">
          <span>🧩 {t.name}</span>
          <span className="spacer" />
          <button className="btn small" onClick={() => setEdit(t)}>Bewerken</button>
          <button className="btn small danger" onClick={() => confirm(`Sjabloon "${t.name}" verwijderen?`) && void deleteTemplate(t.slug)}>✕</button>
        </div>
      ))}
      <button className="btn" onClick={() => setEdit({ slug: '', name: 'Nieuw sjabloon', labels: [], body: '## \n\n- [ ] \n' })}>＋ Nieuw sjabloon</button>
    </div>
  )
}

/** Pc-instellingen: globale sneltoets voor Snel vastleggen, systeemvak en meestarten met Windows. */
function BackgroundPrefs(): JSX.Element {
  const [p, setP] = useState<AppPrefs | null>(null)
  const [recording, setRecording] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    void window.api.app.getPrefs().then(setP)
  }, [])
  if (!p) return <></>
  const save = async (next: AppPrefs): Promise<void> => {
    const res = await window.api.app.setPrefs(next)
    if (res.ok) {
      setP(next)
      setMsg('')
    } else setMsg(res.error ?? 'Opslaan mislukt')
  }
  return (
    <>
      <h3>⚡ Snel vastleggen (overal in Windows)</h3>
      <p className="muted small">
        Druk deze sneltoets in elk programma om meteen een kaart toe te voegen, ook als Kanban MD op de achtergrond draait. Tip: typ
        <code> !hoog</code>, <code>@naam</code> of <code>morgen</code> in de titel.
      </p>
      <div className="row">
        <button
          className={`kbd-btn ${recording ? 'recording' : ''}`}
          onClick={() => setRecording(true)}
          onBlur={() => setRecording(false)}
          onKeyDown={(e) => {
            if (!recording) return
            e.preventDefault()
            e.stopPropagation()
            if (e.key === 'Escape') return setRecording(false)
            const sc = eventToShortcut(e.nativeEvent)
            const parts = sc.split('+')
            if (parts.length < 2 || ['Ctrl', 'Alt', 'Shift'].includes(parts[parts.length - 1])) return
            setRecording(false)
            void save({ ...p, captureHotkey: sc })
          }}
        >
          {recording ? 'Druk de combinatie (bv. Ctrl+Alt+K)…' : p.captureHotkey || 'uit'}
        </button>
        {p.captureHotkey && (
          <button className="link-btn small" onClick={() => void save({ ...p, captureHotkey: '' })}>
            uitzetten
          </button>
        )}
        {p.captureHotkey !== 'Ctrl+Alt+K' && (
          <button className="link-btn small" onClick={() => void save({ ...p, captureHotkey: 'Ctrl+Alt+K' })}>
            standaard
          </button>
        )}
      </div>
      {msg && <div className="danger small">{msg}</div>}
      <label className="check-row">
        <input type="checkbox" checked={p.closeToTray} onChange={(e) => void save({ ...p, closeToTray: e.target.checked })} />
        Bij sluiten op de achtergrond blijven draaien (icoon rechtsonder in het systeemvak), zodat de sneltoets blijft werken
      </label>
      <label className="check-row">
        <input type="checkbox" checked={p.openAtLogin} onChange={(e) => void save({ ...p, openAtLogin: e.target.checked })} />
        Automatisch (verborgen) starten met Windows
      </label>
    </>
  )
}

const ORG_ICONS = ['💼', '🎓', '🏠', '🏢', '🧪', '🎨', '⚽', '💰', '❤️', '🌍', '🚀', '📚', '🛠', '🎵', '🐾', '✈️']

const ICONS = ['▤', '🚀', '💼', '🏠', '📚', '🎯', '🛠', '🎨', '💡', '🧪', '📦', '🌱', '🔥', '⭐', '🎮', '🧭']

function BoardTab(): JSX.Element {
  const [meta, save] = useMeta()
  const slug = useStore((s) => s.boardSlug)!
  const { deleteBoard, setModal, toast } = useStore.getState()
  const st = meta.settings
  const [notes, setNotes] = useState(meta.notes)
  return (
    <div className="form">
      <label>Naam<input className="input" defaultValue={meta.title} onBlur={(e) => e.target.value.trim() && save({ ...meta, title: e.target.value.trim() })} /></label>
      <div>
        <div className="prop-label">Icoon</div>
        <div className="swatches">
          {ICONS.map((i) => (
            <button key={i} className={`swatch icon ${meta.icon === i || (!meta.icon && i === '▤') ? 'active' : ''}`} onClick={() => save({ ...meta, icon: i === '▤' ? undefined : i })}>{i}</button>
          ))}
        </div>
      </div>

      <h3>Sprints</h3>
      <label className="check-row">
        <input type="checkbox" checked={st.sprintsEnabled} onChange={(e) => save({ ...meta, settings: { ...st, sprintsEnabled: e.target.checked } })} />
        Sprints gebruiken op dit bord (Sprints-tab met planning, burndown)
      </label>
      <label className="check-row">
        <input type="checkbox" checked={st.storyPoints} onChange={(e) => save({ ...meta, settings: { ...st, storyPoints: e.target.checked } })} />
        Story points gebruiken
      </label>

      <h3>Archiveren</h3>
      <label className="inline">
        Kaarten in een "klaar"-kolom automatisch archiveren na
        <input
          className="input tiny"
          type="number"
          min={0}
          placeholder="uit"
          value={st.autoArchiveDays ?? ''}
          onChange={(e) => save({ ...meta, settings: { ...st, autoArchiveDays: e.target.value === '' || Number(e.target.value) <= 0 ? undefined : Number(e.target.value) } })}
        />
        dagen
      </label>
      <p className="muted small">
        Zo blijft je Klaar-kolom kort en bewaar je toch je geschiedenis: het archief staat in <code>archive/</code> en is te
        doorzoeken via ⋯ → Archief. Leeg = uit.
      </p>

      <h3>Achtergrond</h3>
      <ColorPicker allowNone value={st.background} onChange={(v) => save({ ...meta, settings: { ...st, background: v || undefined } })} />
      <div className="row">
        <label className="btn small">
          🖼 Afbeelding kiezen
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              const p = window.api.attachments.pathForFile(f)
              const [name] = p ? await window.api.attachments.add(slug, '_board', [p]) : [await window.api.attachments.addData(slug, '_board', f.name, await f.arrayBuffer())]
              save({ ...meta, settings: { ...st, backgroundImage: name } })
            }}
          />
        </label>
        {st.backgroundImage && <button className="btn small" onClick={() => save({ ...meta, settings: { ...st, backgroundImage: undefined } })}>Afbeelding weghalen</button>}
      </div>

      <h3>Opgeslagen filters</h3>
      {st.savedFilters.length === 0 && <p className="muted small">Gebruik de Filter-knop en klik op ★ Opslaan.</p>}
      {st.savedFilters.map((f, i) => (
        <div key={i} className="list-row">
          <input className="input" defaultValue={f.name} onBlur={(e) => save({ ...meta, settings: { ...st, savedFilters: st.savedFilters.map((x, j) => (j === i ? { ...x, name: e.target.value || x.name } : x)) } })} />
          <button className="btn small danger" onClick={() => save({ ...meta, settings: { ...st, savedFilters: st.savedFilters.filter((_, j) => j !== i) } })}>✕</button>
        </div>
      ))}

      <h3>Bordnotities (Markdown, staat in board.md)</h3>
      <textarea className="input" rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== meta.notes && save({ ...meta, notes })} />

      <h3>Gevarenzone</h3>
      <button
        className="btn danger"
        onClick={() => {
          if (confirm(`Bord "${meta.title}" verwijderen? De map gaat naar .trash in je werkmap.`)) {
            setModal(null)
            void deleteBoard(meta.slug)
            toast('Bord verwijderd')
          }
        }}
      >
        🗑 Bord verwijderen
      </button>
    </div>
  )
}

function ColumnsTab(): JSX.Element {
  const [meta, save] = useMeta()
  const setCol = (i: number, p: Partial<Column>): void => save({ ...meta, columns: meta.columns.map((c, j) => (j === i ? { ...c, ...p } : c)) })
  const move = (i: number, d: number): void => {
    const cols = [...meta.columns]
    const [c] = cols.splice(i, 1)
    cols.splice(i + d, 0, c)
    save({ ...meta, columns: cols })
  }
  return (
    <div className="form">
      <p className="muted small">De kolom-id staat in elke kaart (<code>column:</code>) en verandert niet als je de naam wijzigt.</p>
      {meta.columns.map((c, i) => (
        <div key={c.id} className="panel col-edit">
          <div className="row">
            <input className="input" defaultValue={c.name} onBlur={(e) => e.target.value.trim() && setCol(i, { name: e.target.value.trim() })} />
            <code className="muted small">{c.id}</code>
            <span className="spacer" />
            <button className="icon-btn small" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button className="icon-btn small" disabled={i === meta.columns.length - 1} onClick={() => move(i, 1)}>↓</button>
          </div>
          <ColorPicker allowNone value={c.color} onChange={(v) => setCol(i, { color: v || undefined })} />
          <div className="row">
            <label className="inline">
              WIP-limiet
              <input className="input tiny" type="number" min={0} value={c.wipLimit ?? ''} onChange={(e) => setCol(i, { wipLimit: e.target.value === '' ? undefined : Number(e.target.value) })} />
            </label>
            <label className="check-row"><input type="checkbox" checked={!!c.done} onChange={(e) => setCol(i, { done: e.target.checked || undefined })} /> "Klaar"-kolom</label>
            <label className="check-row"><input type="checkbox" checked={!!c.collapsed} onChange={(e) => setCol(i, { collapsed: e.target.checked || undefined })} /> Ingeklapt</label>
          </div>
        </div>
      ))}
      <button className="btn" onClick={() => {
        let id = 'kolom'
        let n = 1
        while (meta.columns.some((c) => c.id === id)) id = `kolom-${++n}`
        save({ ...meta, columns: [...meta.columns, { id, name: 'Nieuwe kolom' }] })
      }}>＋ Kolom toevoegen</button>
    </div>
  )
}

function LabelsTab(): JSX.Element {
  const [meta, save] = useMeta()
  const board = useStore((s) => s.board!)
  const updateCards = useStore((s) => s.updateCards)
  const setLabel = (i: number, p: Partial<Label>): void => save({ ...meta, labels: meta.labels.map((l, j) => (j === i ? { ...l, ...p } : l)) })
  return (
    <div className="form">
      {meta.labels.map((l, i) => {
        const used = board.cards.filter((c) => c.labels.includes(l.id)).length
        return (
          <div key={l.id} className="panel">
            <div className="row">
              <span className="label" style={{ background: l.color, color: textColorFor(l.color) }}>{l.name}</span>
              <input className="input" defaultValue={l.name} onBlur={(e) => e.target.value.trim() && setLabel(i, { name: e.target.value.trim() })} />
              <span className="muted small">{used}×</span>
              <button
                className="btn small danger"
                onClick={() => {
                  if (!confirm(`Label "${l.name}" verwijderen${used ? ` (van ${used} kaarten)` : ''}?`)) return
                  const affected = board.cards.filter((c) => c.labels.includes(l.id))
                  if (affected.length) void updateCards(affected.map((c) => ({ ...c, labels: c.labels.filter((x) => x !== l.id) })), 'label verwijderen')
                  save({ ...meta, labels: meta.labels.filter((_, j) => j !== i) })
                }}
              >
                ✕
              </button>
            </div>
            <ColorPicker value={l.color} onChange={(v) => setLabel(i, { color: v || l.color })} />
          </div>
        )
      })}
      <button className="btn" onClick={() => {
        let id = 'label'
        let n = 1
        while (meta.labels.some((l) => l.id === id)) id = `label-${++n}`
        save({ ...meta, labels: [...meta.labels, { id, name: 'Nieuw label', color: '#5b6cff' }] })
      }}>＋ Label toevoegen</button>
    </div>
  )
}

const FIELD_TYPES: [FieldType, string][] = [
  ['text', 'Tekst'],
  ['number', 'Getal'],
  ['date', 'Datum'],
  ['select', 'Keuzelijst'],
  ['checkbox', 'Vinkje'],
  ['url', 'Link (URL)']
]

function FieldsTab(): JSX.Element {
  const [meta, save] = useMeta()
  const setField = (i: number, p: Partial<FieldDef>): void => save({ ...meta, fields: meta.fields.map((f, j) => (j === i ? { ...f, ...p } : f)) })
  return (
    <div className="form">
      <p className="muted small">Eigen velden verschijnen op elke kaart van dit bord en worden opgeslagen onder <code>fields:</code> in de frontmatter.</p>
      {meta.fields.map((f, i) => (
        <div key={f.id} className="panel">
          <div className="row">
            <input className="input" defaultValue={f.name} onBlur={(e) => e.target.value.trim() && setField(i, { name: e.target.value.trim() })} />
            <select className="select" value={f.type} onChange={(e) => setField(i, { type: e.target.value as FieldType })}>
              {FIELD_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <label className="check-row"><input type="checkbox" checked={!!f.showOnCard} onChange={(e) => setField(i, { showOnCard: e.target.checked || undefined })} /> Op kaart tonen</label>
            <button className="btn small danger" onClick={() => confirm(`Veld "${f.name}" verwijderen? (Waarden in kaarten blijven staan.)`) && save({ ...meta, fields: meta.fields.filter((_, j) => j !== i) })}>✕</button>
          </div>
          {f.type === 'select' && (
            <label>
              Opties (komma-gescheiden)
              <input className="input" defaultValue={(f.options ?? []).join(', ')} onBlur={(e) => setField(i, { options: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />
            </label>
          )}
        </div>
      ))}
      <button className="btn" onClick={() => {
        let id = 'veld'
        let n = 1
        while (meta.fields.some((f) => f.id === id)) id = `veld-${++n}`
        save({ ...meta, fields: [...meta.fields, { id, name: 'Nieuw veld', type: 'text' }] })
      }}>＋ Veld toevoegen</button>
    </div>
  )
}

const DISPLAY: [keyof CardDisplay, string][] = [
  ['cover', 'Cover (kleur/afbeelding)'],
  ['labels', 'Labels'],
  ['description', 'Stukje beschrijving'],
  ['subtasks', 'Subtakenlijst op hoofdtaak'],
  ['priority', 'Prioriteit'],
  ['due', 'Deadline'],
  ['checklist', 'Checklist-voortgang'],
  ['attachments', 'Aantal bijlagen'],
  ['comments', 'Aantal opmerkingen'],
  ['points', 'Story points'],
  ['assignee', 'Toegewezen persoon']
]

function CardsTab(): JSX.Element {
  const [meta, save] = useMeta()
  const st = meta.settings
  return (
    <div className="form">
      <h3>Wat staat er op een kaart?</h3>
      {DISPLAY.map(([k, l]) => (
        <label key={k} className="check-row">
          <input type="checkbox" checked={st.cardDisplay[k]} onChange={(e) => save({ ...meta, settings: { ...st, cardDisplay: { ...st.cardDisplay, [k]: e.target.checked } } })} /> {l}
        </label>
      ))}
      <h3>Swimlanes</h3>
      <select className="select" value={st.swimlanes} onChange={(e) => save({ ...meta, settings: { ...st, swimlanes: e.target.value as typeof st.swimlanes } })}>
        <option value="none">Geen</option>
        <option value="assignee">Per persoon</option>
        <option value="priority">Per prioriteit</option>
        <option value="label">Per label (eerste label)</option>
      </select>
    </div>
  )
}

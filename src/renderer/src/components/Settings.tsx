import { useEffect, useState } from 'react'
import type { AppPrefs, BoardMeta, CardDisplay, Column, Label, ShareCheck, TeamMember, WorkspaceSettings } from '@shared/types'
import { archiveCleanupAfter, autoArchiveAfter, DEFAULT_ARCHIVE_CLEANUP_DAYS, DEFAULT_AUTO_ARCHIVE_DAYS, DEFAULT_SHORTCUTS, SHORTCUT_LABELS } from '@shared/types'
import { cleanMember } from '@shared/util'
import { useStore } from '../store'
import { ask, ColorPicker, deleteConfirmSkipped, Modal, setDeleteConfirmSkipped, Switch, textColorFor } from './ui'
import { BOARD_ICONS } from './BoardMenu'
import { OrgBadge, ORG_ICONS } from './OrgSwitcher'
import { defaultColor, PersonFields } from './PersonFields'
import { eventToShortcut } from '../shortcuts'

const WS_TABS = [
  ['look', '🎨 Uiterlijk'],
  ['shortcuts', '⌨ Sneltoetsen'],
  ['general', '⚙ Algemeen']
] as const
const BOARD_TABS = [
  ['board', '▤ Bord'],
  ['columns', '▥ Kolommen'],
  ['labels', '🏷 Labels'],
  ['cards', '🃏 Kaartweergave']
] as const

export function Settings(): JSX.Element {
  const { settingsTab, setModal, board } = useStore()
  const [tab, setTab] = useState(settingsTab)
  return (
    <Modal onClose={() => setModal(null)} wide title="Instellingen">
      <div className="settings">
        <nav className="settings-nav">
          <div className="sidebar-section">Jij</div>
          <button className={`board-link ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
            👤 Profiel
          </button>
          <div className="sidebar-section">Deze organisatie</div>
          {WS_TABS.map(([id, label]) => (
            <button key={id} className={`board-link ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
          <div className="sidebar-section">Deze pc</div>
          <button className={`board-link ${tab === 'pc' ? 'active' : ''}`} onClick={() => setTab('pc')}>
            💻 Snel vastleggen &amp; opstarten
          </button>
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
          {tab === 'profile' && <ProfileTab />}
          {tab === 'look' && <LookTab />}
          {tab === 'shortcuts' && <ShortcutsTab />}
          {tab === 'general' && <GeneralTab />}
          {tab === 'pc' && <PcTab />}
          {board && tab === 'board' && <BoardTab />}
          {board && tab === 'columns' && <ColumnsTab />}
          {board && tab === 'labels' && <LabelsTab />}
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

function LookTab(): JSX.Element {
  const [s, set] = useWs()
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
      </div>

      <h3>Accentkleur</h3>
      <ColorPicker value={s.accent} onChange={(accent) => set({ accent: accent || '#5b6cff' })} />

      <h3>Lettergrootte: {s.fontSize}px</h3>
      <input type="range" min={11} max={20} value={s.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} />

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

/** Jouw profiel: één keer, voor al je organisaties. Je staat ermee in het team van elk bord. */
function ProfileTab(): JSX.Element {
  const profile = useStore((s) => s.profile)
  const saveProfile = useStore((s) => s.saveProfile)
  const toast = useStore((s) => s.toast)
  const [p, setP] = useState<TeamMember>(profile ?? { name: '' })
  const name = p.name.trim()
  const changed = JSON.stringify(cleanMember(p)) !== JSON.stringify(profile ? cleanMember(profile) : { name: '' })
  const save = async (): Promise<void> => {
    if (!name || !changed) return
    const next = { ...p, color: p.color || defaultColor(name) }
    if (await saveProfile(next)) {
      // opgeslagen foto heeft nu een pad in plaats van een data-URL
      setP({ ...next, photo: useStore.getState().profile?.photo })
      toast('Profiel opgeslagen: bijgewerkt in al je organisaties')
    }
  }
  return (
    <div className="form profile-tab">
      <h3>Je profiel</h3>
      <p className="muted small">
        Eén profiel voor al je organisaties. Je staat ermee in het team van elk bord (bovenaan, en je kunt jezelf er niet uit halen). Je
        naam staat bij je opmerkingen en bepaalt wat "van mij" is in Mijn dag. Je profiel staat op deze pc.
      </p>
      <PersonFields value={p} onChange={setP} onEnter={() => void save()} withColor withPhoto />
      {profile && name && name !== profile.name && (
        <p className="muted small">Je kaarten, afspraken en Mijn dag gaan mee naar de nieuwe naam, in al je organisaties.</p>
      )}
      <div className="row">
        <span className="spacer" />
        <button className="btn primary" disabled={!name || !changed} onClick={() => void save()}>
          {profile ? 'Opslaan' : 'Profiel aanmaken'}
        </button>
      </div>
    </div>
  )
}

/** Schakelaar "Gedeelde organisatie" met uitleg en controles (cloudmap, andere organisaties in dezelfde map). */
function ShareSection(): JSX.Element {
  const [s, set] = useWs()
  const [check, setCheck] = useState<ShareCheck | null>(null)
  useEffect(() => {
    if (!s.shared) return
    void window.api.workspace.shareCheck().then(setCheck, () => setCheck(null))
  }, [s.shared])
  return (
    <div className="share-section">
      <Switch
        on={s.shared}
        onChange={(on) => set({ shared: on })}
        label="Gedeelde organisatie (samen met anderen)"
        title="Zet aan als je deze organisatie via een gedeelde cloudmap met anderen deelt"
      />
      {!s.shared ? (
        <p className="muted small">
          Deel je deze organisatie met anderen via OneDrive, Google Drive of Dropbox? Zet dit dan aan. Iedereen houdt een eigen naam,
          thema en Mijn dag. Je andere organisaties blijven gewoon van jou alleen.
        </p>
      ) : (
        <div className="share-help">
          <strong>Zo deel je deze organisatie</strong>
          <ol>
            <li>Zorg dat deze map in OneDrive (of Google Drive of Dropbox) staat.</li>
            <li>
              Klik in Verkenner met rechts op de map → <b>Delen</b> en nodig de anderen uit met bewerkrechten.
            </li>
            <li>
              De anderen kiezen in OneDrive bij de gedeelde map <b>Snelkoppeling toevoegen aan Mijn bestanden</b>, installeren Kanban MD en
              kiezen linksboven bij de organisaties <b>Organisatie toevoegen…</b> met de gedeelde map
            </li>
          </ol>
          <button className="btn small" onClick={() => void window.api.workspace.reveal()}>
            📂 Map openen in Verkenner
          </button>
          {check && !check.cloud && (
            <p className="share-warn small">⚠ Deze map lijkt niet in OneDrive, Google Drive of Dropbox te staan, dus anderen kunnen hem nog niet zien.</p>
          )}
          {check?.cloud && <p className="muted small">✓ Deze map staat in {check.cloud}.</p>}
          {check?.inside.map((o) => (
            <p key={o.path} className="share-warn small">
              ⚠ Je organisatie "{o.name}" staat binnen deze map en wordt dus ook gedeeld.
            </p>
          ))}
          {check?.around.map((o) => (
            <p key={o.path} className="share-warn small">
              ⚠ Deze map staat binnen je organisatie "{o.name}". Deel alleen deze map, niet "{o.name}".
            </p>
          ))}
          <p className="muted small">Je profiel, thema, sneltoetsen en Mijn dag blijven van jou: die staan op deze pc, niet in de gedeelde map.</p>
        </div>
      )}
    </div>
  )
}

function GeneralTab(): JSX.Element {
  const [s, set] = useWs()
  const ws = useStore((st) => st.ws!)
  const [org, setOrg] = useState(s.orgName)
  const orgFallback = ws.path.split(/[\\/]/).pop() ?? ''
  return (
    <div className="form">
      <h3>Organisatie</h3>
      <p className="muted small">
        Gebruik een aparte organisatie voor bv. Werk, TU/e of Persoonlijk. Wisselen doe je linksboven in de zijbalk of met{' '}
        <kbd>{s.shortcuts.switchOrg}</kbd>.
      </p>
      <div className="row">
        <OrgBadge name={org || orgFallback} color={s.orgColor} icon={s.orgIcon} shared={s.shared} size={40} />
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
      <ShareSection />
      <label className="check-row">
        <input type="checkbox" checked={s.autoAssignMe} onChange={(e) => set({ autoAssignMe: e.target.checked })} />
        Nieuwe kaarten automatisch aan mij toewijzen{s.userName ? ` (${s.userName})` : ' (maak eerst je profiel aan)'}
      </label>
      <p className="muted small">
        Je naam en gegevens staan in je profiel (bovenaan bij <b>👤 Profiel</b>) en gelden voor al je organisaties.
      </p>
      <DeleteConfirmToggle />
      <h3>Focus</h3>
      <label className="check-row"><input type="checkbox" checked={s.pomodoroSound} onChange={(e) => set({ pomodoroSound: e.target.checked })} /> Geluid en melding aan het eind van een focusronde of pauze</label>
      <h3>Map</h3>
      <div className="row">
        <code className="path">{ws.path}</code>
        <button className="btn small" onClick={() => void window.api.workspace.reveal()}>Openen in Verkenner</button>
      </div>
      <h3>Organisatie verwijderen</h3>
      <div className="row">
        <p className="muted small" style={{ flex: 1, margin: 0 }}>
          Haal deze organisatie uit je lijst (de map blijft staan) of gooi de hele map in de Prullenbak.
        </p>
        <button
          className="btn small danger"
          onClick={() => {
            useStore.getState().setModal(null)
            window.dispatchEvent(new Event('kanban:delete-org'))
          }}
        >
          Verwijderen…
        </button>
      </div>
    </div>
  )
}


/** Instellingen van deze pc (gelden voor al je organisaties) + versienummer. */
function PcTab(): JSX.Element {
  const [version, setVersion] = useState('')
  useEffect(() => {
    void window.api.app.version().then(setVersion)
  }, [])
  return (
    <div className="form">
      <p className="muted small">Deze instellingen gelden op deze pc, voor al je organisaties.</p>
      <BackgroundPrefs />
      <p className="muted small app-version">Kanban MD versie {version}</p>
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
          {BOARD_ICONS.map((i) => (
            <button key={i} className={`swatch icon ${meta.icon === i || (!meta.icon && i === '▤') ? 'active' : ''}`} onClick={() => save({ ...meta, icon: i === '▤' ? undefined : i })}>{i}</button>
          ))}
        </div>
      </div>

      <h3>Sprints</h3>
      <label className="check-row">
        <input type="checkbox" checked={st.sprintsEnabled} onChange={(e) => save({ ...meta, settings: { ...st, sprintsEnabled: e.target.checked } })} />
        Sprints gebruiken op dit bord (Sprints-tab om werk in te plannen)
      </label>

      <h3>Archiveren</h3>
      <div className="prop-label">Kaarten in een "klaar"-kolom naar het archief na</div>
      <DayChips
        value={autoArchiveAfter(st)}
        options={ARCHIVE_OPTIONS}
        onChange={(n) => {
          save({ ...meta, settings: { ...st, autoArchiveDays: n === DEFAULT_AUTO_ARCHIVE_DAYS ? undefined : n } })
          void useStore.getState().autoArchive()
        }}
      />
      <div className="prop-label">Gearchiveerde kaarten opruimen na</div>
      <DayChips
        value={archiveCleanupAfter(st)}
        options={CLEANUP_OPTIONS}
        onChange={(n) => {
          save({ ...meta, settings: { ...st, archiveCleanupDays: n === DEFAULT_ARCHIVE_CLEANUP_DAYS ? undefined : n } })
          void useStore.getState().autoArchive()
        }}
      />
      <p className="muted small">
        Zo blijft je Klaar-kolom kort en bewaar je toch je geschiedenis: het archief staat in <code>archive/</code> en is te
        doorzoeken via ⋯ → Archief. Opgeruimde kaarten gaan naar de prullenbak (<code>.trash</code>) en zijn daar nog 30 dagen terug
        te halen.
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

      <h3>Bordnotities (Markdown, staat in board.md)</h3>
      <textarea className="input" rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== meta.notes && save({ ...meta, notes })} />

      <h3>Gevarenzone</h3>
      <button
        className="btn danger"
        onClick={async () => {
          if (await ask(`Bord "${meta.title}" verwijderen?`, { detail: 'Het bord gaat naar de prullenbak (.trash) van deze organisatie.' })) {
            setModal(null)
            void deleteBoard(meta.slug)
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
                onClick={async () => {
                  if (!(await ask(`Label "${l.name}" verwijderen?`, { detail: used ? `Het label verdwijnt van ${used} ${used === 1 ? 'kaart' : 'kaarten'}.` : undefined }))) return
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
    </div>
  )
}

/** Vraag bij kaart verwijderen weer aanzetten (na "Niet meer vragen"). Staat per pc. */
function DeleteConfirmToggle(): JSX.Element {
  const [on, setOn] = useState(() => !deleteConfirmSkipped())
  return (
    <label className="check-row">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          setOn(e.target.checked)
          setDeleteConfirmSkipped(!e.target.checked)
        }}
      />
      Vragen voordat een kaart wordt verwijderd
    </label>
  )
}

export const ARCHIVE_OPTIONS: [number, string][] = [[0, 'Nooit'], [1, '1 dag'], [7, '7 dagen'], [30, '30 dagen']]
export const CLEANUP_OPTIONS: [number, string][] = [[0, 'Nooit'], [182, '6 maanden'], [365, '1 jaar'], [730, '2 jaar']]

/** Keuze uit een paar termijnen (in dagen); een eigen waarde uit het bestand staat er ook bij. */
export function DayChips(props: { value: number; options: [number, string][]; onChange(n: number): void }): JSX.Element {
  const opts = props.options.some(([n]) => n === props.value) ? props.options : [...props.options, [props.value, `${props.value} dagen`] as [number, string]]
  return (
    <div className="menu-chips day-chips">
      {opts.map(([n, label]) => (
        <button key={n} className={`menu-chip chip ${props.value === n ? 'on' : ''}`} onClick={() => props.onChange(n)}>
          {label}
        </button>
      ))}
    </div>
  )
}

import { useState } from 'react'
import { useStore } from '../store'
import { confirmDeleteCard, formatDate, Modal } from './ui'

export function ArchiveModal(): JSX.Element {
  const board = useStore((s) => s.board)!
  const { setModal, restoreCard, deleteCard, openCard } = useStore.getState()
  const [q, setQ] = useState('')
  const list = board.archived
    .filter((c) => c.title.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.updated.localeCompare(a.updated))
  return (
    <Modal onClose={() => setModal(null)} title={`Archief (${board.archived.length})`}>
      <div className="modal-body">
        <input className="input" placeholder="Zoeken in archief…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <p className="muted small">Gearchiveerde kaarten staan in <code>boards/{board.meta.slug}/archive/</code>.</p>
        {list.length === 0 && <p className="muted">Het archief is leeg.</p>}
        {list.map((c) => (
          <div key={c.id} className="list-row">
            <a className="wiki-link" onClick={() => { setModal(null); openCard(c.id) }}>{c.title}</a>
            <span className="muted small">{formatDate(c.updated)}</span>
            <span className="spacer" />
            <button className="btn small" onClick={() => void restoreCard(c.id)}>↺ Herstellen</button>
            <button className="btn small danger" onClick={() => void confirmDeleteCard(c.title).then((ok) => void (ok && deleteCard(c.id)))}>Verwijderen</button>
          </div>
        ))}
      </div>
    </Modal>
  )
}

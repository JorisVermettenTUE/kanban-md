// Een bestand (of link) dat je ergens in het venster loslaat waar geen dropzone is, laat de browser
// standaard naar dat bestand navigeren: dan staat er ineens een vreemde pagina in de app. Dat houden we
// hier tegen. Dropzones (bijlagen, foto, kalender, Mijn dag) handelen het eerst zelf af en blijven werken;
// tekst slepen naar een invoerveld of editor ook.

/** Een invoerveld of editor, waar je tekst mag neerzetten. */
function editable(t: EventTarget | null): boolean {
  if (!t || typeof (t as Element).closest !== 'function') return false
  const el = t as HTMLElement
  return el.isContentEditable || el.closest('input, textarea, [contenteditable=""], [contenteditable="true"]') !== null
}

const hasFiles = (e: DragEvent): boolean => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')

/** Mag de browser hier zelf iets met de sleep doen? Alleen tekst naar een invoerveld. */
const browserMayHandle = (e: DragEvent): boolean => !hasFiles(e) && editable(e.target)

export function installDropGuard(target: Window): void {
  // na de dropzones van React (die luisteren op #root), dus defaultPrevented = al afgehandeld
  target.addEventListener('dragover', (e) => {
    if (e.defaultPrevented || browserMayHandle(e)) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
  })
  target.addEventListener('drop', (e) => {
    if (!e.defaultPrevented && !browserMayHandle(e)) e.preventDefault()
  })
}

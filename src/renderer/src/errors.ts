// Foutmeldingen in gewone taal in plaats van technische tekst als
// "Error invoking remote method 'card:saveMany': Error: EPERM: operation not permitted, rename …".

/** Maakt van een fout een korte, begrijpelijke zin voor in een melding. */
export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e ?? '')
  // de verpakking van Electron eraf halen
  const msg = raw.replace(/^Error invoking remote method '[^']*':\s*/, '').replace(/^(\w*Error):\s*/, '')
  const code = /\b(E[A-Z]{3,})\b/.exec(msg)?.[1]
  switch (code) {
    case 'ENOENT':
      return 'De map of het bestand is niet (meer) te vinden. Staat OneDrive aan en bestaat de map nog?'
    case 'EPERM':
    case 'EACCES':
      return 'Opslaan lukte niet: je hebt geen toegang tot de map, of een ander programma houdt het bestand vast. Probeer het zo nog eens.'
    case 'EBUSY':
      return 'Het bestand is even in gebruik door een ander programma (bijvoorbeeld OneDrive of een virusscanner). Probeer het zo nog eens.'
    case 'ENOSPC':
      return 'De schijf is vol. Maak wat ruimte vrij en probeer het opnieuw.'
    case 'EROFS':
      return 'Deze map is alleen-lezen; hier kan de app niets opslaan.'
    case 'ENOTDIR':
    case 'EISDIR':
      return 'Er staat iets anders op de plek van de map. Kies de map opnieuw.'
    case 'ETIMEDOUT':
    case 'ENOTFOUND':
    case 'ECONNREFUSED':
      return 'Geen verbinding. Controleer je internet en probeer het opnieuw.'
  }
  // eigen Nederlandse meldingen van de app zelf gewoon tonen
  if (msg && !/[A-Z]{3,}:|\bat \w|\\|\/[\w-]+\//.test(msg)) return msg
  return 'Er ging iets mis. Probeer het opnieuw; blijft het gebeuren, herstart dan de app.'
}

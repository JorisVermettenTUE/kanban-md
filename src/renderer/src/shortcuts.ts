// Sneltoetsen in de vorm "Ctrl+Shift+K", "N", "/".

export function eventToShortcut(e: KeyboardEvent): string {
  const parts: string[] = []
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey && e.key.length > 1) parts.push('Shift')
  let key = e.key
  if (key === ' ') key = 'Space'
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return parts.join('+')
  if (key.length === 1) key = key.toUpperCase()
  parts.push(key)
  return parts.join('+')
}

export function matches(e: KeyboardEvent, shortcut: string | undefined): boolean {
  if (!shortcut) return false
  return eventToShortcut(e).toLowerCase() === shortcut.toLowerCase()
}

export function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  if (!t) return false
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || !!t.closest('.cm-editor')
}

import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'archived' }
  | { name: 'backup' }
  | { name: 'book'; bookId: string; entryId?: string; focusEntry?: boolean }

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?')
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  if (parts[0] === 'archived') return { name: 'archived' }
  if (parts[0] === 'backup') return { name: 'backup' }
  if (parts[0] === 'book' && parts[1]) {
    return {
      name: 'book',
      bookId: parts[1],
      entryId: parts[2] === 'entry' ? parts[3] : undefined,
      focusEntry: new URLSearchParams(query).has('add'),
    }
  }
  return { name: 'home' }
}

/** Navigate within the app. In-app pushes can later be undone with goBack(). */
export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const hash = to.startsWith('#') ? to : `#${to}`
  if (opts.replace) history.replaceState(history.state, '', hash)
  else history.pushState({ inApp: true }, '', hash)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

/** Go back if we navigated here in-app, otherwise replace with a fallback. */
export function goBack(fallback: string) {
  if ((history.state as { inApp?: boolean } | null)?.inApp) history.back()
  else navigate(fallback, { replace: true })
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  return parseRoute(hash)
}

export const bookPath = (id: string) => `/book/${encodeURIComponent(id)}`
export const entryPath = (bookId: string, entryId: string) => `${bookPath(bookId)}/entry/${encodeURIComponent(entryId)}`

import { useEffect, useState } from 'react'

export type Route =
  | { name: 'library' }
  | { name: 'add' }
  | { name: 'settings' }
  | { name: 'video'; videoId: string; segmentId?: string }

export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?')
  const parts = path.split('/').filter(Boolean)
  const params = new URLSearchParams(query)
  if (parts[0] === 'add') return { name: 'add' }
  if (parts[0] === 'settings') return { name: 'settings' }
  if (parts[0] === 'video' && parts[1]) return { name: 'video', videoId: parts[1], segmentId: params.get('seg') ?? undefined }
  return { name: 'library' }
}

export function href(route: Route): string {
  switch (route.name) {
    case 'library':
      return '#/'
    case 'add':
      return '#/add'
    case 'settings':
      return '#/settings'
    case 'video':
      return `#/video/${route.videoId}${route.segmentId ? `?seg=${route.segmentId}` : ''}`
  }
}

export function navigate(route: Route, replace = false) {
  if (replace) history.replaceState(null, '', href(route))
  else location.hash = href(route)
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'))
}

/** Back if there is in-app history, otherwise go to the library. */
export function goBack() {
  if (history.length > 1) history.back()
  else navigate({ name: 'library' }, true)
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash))
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

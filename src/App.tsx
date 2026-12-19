import { useEffect } from 'react'
import { AddPage } from './pages/AddPage'
import { LibraryPage } from './pages/LibraryPage'
import { SettingsPage } from './pages/SettingsPage'
import { VideoPage } from './pages/VideoPage'
import { useRoute } from './router'
import { useStore } from './state/store'

export function App() {
  const route = useRoute()
  const { status } = useStore()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route.name])

  if (status === 'loading') {
    return <div className="flex h-full items-center justify-center text-stone-500">Loading…</div>
  }

  switch (route.name) {
    case 'add':
      return <AddPage />
    case 'settings':
      return <SettingsPage />
    case 'video':
      return <VideoPage key={route.videoId} videoId={route.videoId} segmentId={route.segmentId} />
    default:
      return <LibraryPage />
  }
}

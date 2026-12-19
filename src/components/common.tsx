import type { ReactNode } from 'react'
import { formatTime, segmentTitle, tagNames } from '../lib/library'
import { CAT, type Library, type Segment, type Video } from '../lib/types'
import { href } from '../router'
import { useStore } from '../state/store'

export function Header({ title, left, right }: { title: ReactNode; left?: ReactNode; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-stone-800 bg-stone-900/95 px-2 py-2 backdrop-blur">
      {left}
      <h1 className="min-w-0 flex-1 truncate px-2 text-lg font-semibold">{title}</h1>
      {right}
    </header>
  )
}

export function SyncBadge() {
  const { status } = useStore()
  const map: Record<string, [string, string]> = {
    loading: ['…', 'text-stone-400'],
    local: ['On this phone', 'text-stone-400'],
    synced: ['Saved to Drive', 'text-emerald-400'],
    saving: ['Saving…', 'text-amber-300'],
    'needs-auth': ['Not connected', 'text-amber-300'],
    error: ['Sync error', 'text-red-400'],
  }
  const [label, cls] = map[status]
  return <span className={`text-xs ${cls}`}>{label}</span>
}

/** Shown when Drive needs a (re)connection. */
export function ConnectBanner() {
  const { status, error, connect } = useStore()
  if (status !== 'needs-auth' && status !== 'error') return null
  return (
    <div className="m-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      {status === 'needs-auth' ? (
        <p className="mb-2">Connect to Google Drive to save changes and play videos that are not on this phone yet.</p>
      ) : (
        <p className="mb-2">Could not reach Google Drive: {error}</p>
      )}
      {status === 'needs-auth' && error && <p className="mb-2 text-red-300">{error}</p>}
      <button className="btn btn-primary" onClick={() => void connect()}>
        {status === 'needs-auth' ? 'Connect Google Drive' : 'Try again'}
      </button>
    </div>
  )
}

export function SegmentCard({ lib, video, segment }: { lib: Library; video: Video; segment: Segment }) {
  const start = tagNames(lib, segment, CAT.start)[0]
  const end = tagNames(lib, segment, CAT.end)[0]
  const types = tagNames(lib, segment, CAT.type)
  const multi = video.segments.length > 1
  return (
    <a href={href({ name: 'video', videoId: video.id, segmentId: segment.id })} className="flex gap-3 px-3 py-2.5 active:bg-stone-800">
      <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-stone-800">
        {video.thumbnail ? <img src={video.thumbnail} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-2xl">💃</span>}
        {multi && <span className="absolute bottom-0.5 left-0.5 rounded bg-black/70 px-1 text-[10px]">{formatTime(segment.start).replace(/\.\d$/, '')}</span>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{segmentTitle(lib, segment, video)}</div>
        {(start || end) && (
          <div className="truncate text-sm text-stone-400">
            {start ?? '?'} → {end ?? '?'}
          </div>
        )}
        <div className="mt-1 flex flex-wrap gap-1">
          {types.map((t) => (
            <span key={t} className="rounded-full bg-stone-800 px-2 py-0.5 text-xs text-stone-300">
              {t}
            </span>
          ))}
          {!segment.tags[CAT.figure]?.length && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300">not tagged</span>}
        </div>
      </div>
    </a>
  )
}

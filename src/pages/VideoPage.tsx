import { useEffect, useRef, useState } from 'react'
import { ConnectBanner, Header, SegmentCard } from '../components/common'
import { OptionPicker } from '../components/OptionPicker'
import { Player, type PlayerHandle } from '../components/Player'
import {
  addOption,
  addSegment,
  deleteSegment,
  deleteVideo,
  followUps,
  formatTime,
  getCategory,
  newSegment,
  optionName,
  optionsFor,
  segmentTitle,
  setSegmentTags,
  updateSegment,
  updateVideo,
} from '../lib/library'
import { formatBytes } from '../lib/media'
import { CAT, type Option, type Segment, type Video } from '../lib/types'
import { goBack, navigate } from '../router'
import { backend, getVideoBlob, videoCache } from '../storage/backend'
import { AuthRequiredError } from '../storage/google'
import { useStore } from '../state/store'

export function VideoPage({ videoId, segmentId }: { videoId: string; segmentId?: string }) {
  const { lib, update, status } = useStore()
  const video = lib.videos.find((v) => v.id === videoId)
  const player = useRef<PlayerHandle>(null)

  if (!video) {
    return (
      <div>
        <Header title="Not found" left={<BackButton />} />
        <p className="p-6 text-stone-400">This video is no longer in your library.</p>
      </div>
    )
  }

  const segment = video.segments.find((s) => s.id === segmentId) ?? video.segments[0]
  const select = (id: string) => navigate({ name: 'video', videoId, segmentId: id }, true)

  const splitHere = () => {
    const t = Math.round((player.current?.getTime() ?? 0) * 10) / 10
    const containing = video.segments.find((s) => s.start < t && (s.end === null || s.end > t))
    const seg = newSegment(t, containing ? containing.end : null)
    update((l) => {
      let next = l
      if (containing) next = updateSegment(next, videoId, containing.id, { end: t })
      return addSegment(next, videoId, seg)
    })
    select(seg.id)
  }

  return (
    <div className="pb-safe">
      <Header title={segment ? segmentTitle(lib, segment, video) : video.name} left={<BackButton />} />
      <ConnectBanner />
      <VideoLoader video={video} status={status}>
        {(src) => <Player ref={player} src={src} range={segment ? { start: segment.start, end: segment.end } : null} />}
      </VideoLoader>

      <div className="flex items-center gap-2 overflow-x-auto border-b border-stone-800 px-3 py-2">
        {video.segments.map((s, i) => (
          <button key={s.id} className={`chip ${s.id === segment?.id ? 'chip-on' : ''}`} onClick={() => select(s.id)}>
            {i + 1}. {segmentTitle(lib, s, video).slice(0, 18)}
          </button>
        ))}
        <button className="chip border-dashed" onClick={splitHere} title="Start a new move at the current time">
          ✂ New move here
        </button>
      </div>

      {segment && <SegmentEditor key={segment.id} video={video} segment={segment} player={player} />}

      <VideoInfo video={video} />
    </div>
  )
}

function BackButton() {
  return (
    <button className="btn-icon text-xl" onClick={goBack} aria-label="Back">
      ←
    </button>
  )
}

/** Gets the video from the phone's cache or from Drive, then renders the player. */
function VideoLoader({ video, status, children }: { video: Video; status: string; children: (src: string) => React.ReactNode }) {
  const [src, setSrc] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [needsAuth, setNeedsAuth] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // Retry automatically once Drive is connected again.
  useEffect(() => {
    if (needsAuth && status === 'synced') setAttempt((a) => a + 1)
  }, [needsAuth, status])

  useEffect(() => {
    let url: string | null = null
    let cancelled = false
    setError(null)
    setNeedsAuth(false)
    setProgress(0)
    getVideoBlob(video.fileId, (p) => !cancelled && setProgress(p))
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setSrc(url)
      })
      .catch((e) => {
        if (cancelled) return
        if (e instanceof AuthRequiredError) setNeedsAuth(true)
        else setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
      setSrc(null)
    }
  }, [video.fileId, attempt])

  if (src) return <>{children(src)}</>
  return (
    <div className="flex aspect-[4/3] max-h-[50vh] w-full flex-col items-center justify-center gap-3 bg-black px-8 text-center text-sm text-stone-400">
      {error ? (
        <p className="text-red-300">{error}</p>
      ) : needsAuth ? (
        <p>Connect Google Drive (above) to download this video.</p>
      ) : (
        <>
          <p>{progress > 0 ? `Downloading… ${Math.round(progress * 100)}%` : 'Loading video…'}</p>
          <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-stone-800">
            <div className="h-full bg-accent transition-all" style={{ width: `${progress * 100}%` }} />
          </div>
        </>
      )}
    </div>
  )
}

function SegmentEditor({ video, segment, player }: { video: Video; segment: Segment; player: React.RefObject<PlayerHandle | null> }) {
  const { lib, update } = useStore()
  const [picking, setPicking] = useState<string | null>(null)
  const [notes, setNotes] = useState(segment.notes)
  const now = () => Math.round((player.current?.getTime() ?? 0) * 10) / 10
  const patch = (p: Partial<Segment>) => update((l) => updateSegment(l, video.id, segment.id, p))
  const pickingCat = picking ? getCategory(lib, picking) : undefined
  const next = followUps(lib, segment)
  const endName = segment.tags[CAT.end]?.[0] ? optionName(lib, segment.tags[CAT.end][0]) : null

  return (
    <div className="space-y-5 p-4">
      <section className="grid grid-cols-2 gap-2">
        <TimeField label="Starts at" value={formatTime(segment.start)} onNow={() => patch({ start: Math.min(now(), segment.end ?? Infinity) })} onClear={segment.start > 0 ? () => patch({ start: 0 }) : undefined} />
        <TimeField
          label="Ends at"
          value={segment.end === null ? 'end of video' : formatTime(segment.end)}
          onNow={() => patch({ end: Math.max(now(), segment.start + 0.1) })}
          onClear={segment.end !== null ? () => patch({ end: null }) : undefined}
        />
      </section>

      <section className="space-y-3">
        {lib.categories.map((cat) => {
          const ids = segment.tags[cat.id] ?? []
          return (
            <div key={cat.id}>
              <div className="mb-1 text-xs font-medium tracking-wide text-stone-400 uppercase">{cat.name}</div>
              <div className="flex flex-wrap gap-1.5">
                {ids.map((id) => (
                  <button key={id} className="chip chip-on" onClick={() => setPicking(cat.id)}>
                    {optionName(lib, id)}
                  </button>
                ))}
                <button className="chip border-dashed text-stone-400" onClick={() => setPicking(cat.id)}>
                  {ids.length ? (cat.multi ? '+ add' : 'change') : '+ choose'}
                </button>
              </div>
            </div>
          )
        })}
      </section>

      <section>
        <div className="mb-1 text-xs font-medium tracking-wide text-stone-400 uppercase">Notes</div>
        <textarea
          className="input min-h-20"
          placeholder="Counts, lead/follow tips, teacher…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== segment.notes && patch({ notes })}
        />
      </section>

      {endName && (
        <section>
          <div className="mb-1 text-xs font-medium tracking-wide text-stone-400 uppercase">Can follow with (starts in {endName})</div>
          {next.length ? (
            <ul className="-mx-4 divide-y divide-stone-800/70">
              {next.map((r) => (
                <li key={r.segment.id}>
                  <SegmentCard lib={lib} video={r.video} segment={r.segment} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-500">No move in your library starts in {endName} yet.</p>
          )}
        </section>
      )}

      {video.segments.length > 1 && (
        <button
          className="btn w-full text-red-300"
          onClick={() => {
            if (!confirm('Delete this move? (The video is kept.)')) return
            update((l) => deleteSegment(l, video.id, segment.id))
            navigate({ name: 'video', videoId: video.id }, true)
          }}
        >
          Delete this move
        </button>
      )}

      {pickingCat && (
        <OptionPicker
          title={pickingCat.name}
          options={optionsFor(lib, pickingCat.id)}
          selected={segment.tags[pickingCat.id] ?? []}
          multi={pickingCat.multi}
          onChange={(ids) => update((l) => setSegmentTags(l, video.id, segment.id, pickingCat.id, ids))}
          onCreate={(name) => {
            let created: Option | undefined
            update((l) => {
              const [next, opt] = addOption(l, pickingCat.optionSetId, name)
              created = opt
              return next
            })
            return created!
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  )
}

function TimeField({ label, value, onNow, onClear }: { label: string; value: string; onNow: () => void; onClear?: () => void }) {
  return (
    <div className="rounded-xl bg-stone-800 p-2.5">
      <div className="text-xs text-stone-400">{label}</div>
      <div className="mb-2 font-medium tabular-nums">{value}</div>
      <div className="flex gap-1.5">
        <button className="chip flex-1 justify-center text-xs" onClick={onNow}>
          ⏱ Now
        </button>
        {onClear && (
          <button className="chip justify-center text-xs" onClick={onClear} aria-label="Reset">
            ↺
          </button>
        )}
      </div>
    </div>
  )
}

function VideoInfo({ video }: { video: Video }) {
  const { update } = useStore()
  const remove = async () => {
    const trash = backend.kind === 'local' || !video.imported
    const msg = trash
      ? `Delete “${video.name}” and all its moves?${backend.kind === 'drive' ? ' The file will be moved to your Google Drive trash.' : ''}`
      : `Remove “${video.name}” from the app? The file stays in your Google Drive.`
    if (!confirm(msg)) return
    try {
      if (trash) await backend.deleteVideo(video.fileId)
    } catch (e) {
      if (!confirm(`Could not delete the file (${e instanceof Error ? e.message : e}). Remove it from the app anyway?`)) return
    }
    await videoCache.remove(video.fileId).catch(() => {})
    update((l) => deleteVideo(l, video.id))
    navigate({ name: 'library' }, true)
  }
  return (
    <div className="mx-4 mb-6 space-y-2 rounded-xl border border-stone-800 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-stone-300">🎞 {video.name}</span>
        <button
          className="text-stone-400 underline"
          onClick={() => {
            const name = prompt('Video name', video.name)?.trim()
            if (name) update((l) => updateVideo(l, video.id, { name }))
          }}
        >
          Rename
        </button>
      </div>
      <div className="text-stone-500">
        {formatTime(video.duration)} · {formatBytes(video.size)} · added {new Date(video.addedAt).toLocaleDateString()}
        {video.imported && ' · from Drive'}
      </div>
      <button className="text-red-300 underline" onClick={() => void remove()}>
        Delete video
      </button>
    </div>
  )
}

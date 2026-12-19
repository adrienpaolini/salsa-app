import { useRef, useState } from 'react'
import { ConnectBanner, Header } from '../components/common'
import { backend } from '../storage/backend'
import { goBack, href } from '../router'
import { useStore, type Job } from '../state/store'

const stageLabel: Record<Job['stage'], string> = {
  waiting: 'Waiting…',
  reading: 'Reading video…',
  uploading: 'Uploading to Drive',
  downloading: 'Downloading from Drive',
  done: 'Added ✓',
  failed: 'Failed',
}

export function AddPage() {
  const { jobs, uploadFiles, importFromDrive, clearFinishedJobs, status } = useStore()
  const input = useRef<HTMLInputElement>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const drive = backend.kind === 'drive'
  const blocked = drive && status === 'needs-auth'

  const pick = async () => {
    setPickError(null)
    try {
      const files = await backend.pickExisting?.()
      if (files?.length) importFromDrive(files)
    } catch (e) {
      setPickError(e instanceof Error ? e.message : String(e))
    }
  }

  const done = jobs.filter((j) => j.stage === 'done').length

  return (
    <div className="pb-safe">
      <Header
        title="Add videos"
        left={
          <button className="btn-icon text-xl" onClick={goBack} aria-label="Back">
            ←
          </button>
        }
      />
      <ConnectBanner />
      <div className="space-y-3 p-4">
        <input
          ref={input}
          type="file"
          accept="video/*"
          multiple
          hidden
          onChange={(e) => {
            uploadFiles(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
        <button className="btn btn-primary w-full py-4 text-base" disabled={blocked} onClick={() => input.current?.click()}>
          📱 Upload from this phone
        </button>
        {drive && (
          <button className="btn w-full py-4 text-base" disabled={blocked} onClick={() => void pick()}>
            ☁️ Choose videos already in Google Drive
          </button>
        )}
        {pickError && <p className="text-sm text-red-300">{pickError}</p>}
        <p className="text-sm text-stone-400">
          {drive
            ? 'Uploaded videos go to the “Salsa Moves” folder in your Google Drive. Videos chosen from Drive stay where they are.'
            : 'Local mode: videos are stored inside this browser on this device only. Set up Google Drive in the README to keep them in your Drive.'}
        </p>
      </div>

      {jobs.length > 0 && (
        <div className="px-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Progress</h2>
            <button className="text-sm text-stone-400 underline" onClick={clearFinishedJobs}>
              Clear finished
            </button>
          </div>
          <ul className="space-y-2">
            {jobs.map((j) => (
              <li key={j.id} className="rounded-xl bg-stone-800 p-3">
                <div className="flex justify-between gap-2 text-sm">
                  <span className="truncate">{j.name}</span>
                  <span className={j.stage === 'failed' ? 'text-red-300' : j.stage === 'done' ? 'text-emerald-400' : 'text-stone-400'}>
                    {stageLabel[j.stage]}
                    {(j.stage === 'uploading' || j.stage === 'downloading') && ` ${Math.round(j.progress * 100)}%`}
                  </span>
                </div>
                {(j.stage === 'uploading' || j.stage === 'downloading') && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-700">
                    <div className="h-full bg-accent transition-all" style={{ width: `${j.progress * 100}%` }} />
                  </div>
                )}
                {j.error && <p className="mt-1 text-xs text-red-300">{j.error}</p>}
              </li>
            ))}
          </ul>
          {done > 0 && (
            <a href={href({ name: 'library' })} className="btn mt-4 w-full">
              Go to library and tag them →
            </a>
          )}
        </div>
      )}
    </div>
  )
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { addVideo, emptyLibrary, newId, newSegment, normalizeLibrary } from '../lib/library'
import { probeVideo } from '../lib/media'
import type { Library, Video } from '../lib/types'
import { backend, localLibrary, videoCache } from '../storage/backend'
import { AuthRequiredError, hasValidToken, signIn, type PickedFile } from '../storage/google'

export type SyncStatus = 'loading' | 'local' | 'synced' | 'saving' | 'needs-auth' | 'error'

export interface Job {
  id: string
  name: string
  stage: 'waiting' | 'reading' | 'uploading' | 'downloading' | 'done' | 'failed'
  progress: number
  error?: string
}

interface Store {
  lib: Library
  status: SyncStatus
  error: string | null
  update: (fn: (lib: Library) => Library) => void
  replaceLibrary: (lib: Library) => void
  connect: () => Promise<void>
  jobs: Job[]
  uploadFiles: (files: File[]) => void
  importFromDrive: (files: PickedFile[]) => void
  clearFinishedJobs: () => void
}

const Ctx = createContext<Store | null>(null)

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider missing')
  return s
}

const stripExt = (name: string) => name.replace(/\.[^.]+$/, '')

export function StoreProvider({ children }: { children: ReactNode }) {
  const [lib, setLib] = useState<Library>(emptyLibrary)
  const [status, setStatus] = useState<SyncStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const libRef = useRef(lib)
  const dirtyRef = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const loaded = useRef(false)

  const fail = useCallback((e: unknown) => {
    if (e instanceof AuthRequiredError) {
      setStatus('needs-auth')
    } else {
      setStatus('error')
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  const pushRemote = useCallback(async () => {
    if (backend.kind === 'local') return
    if (!hasValidToken()) return setStatus('needs-auth')
    setStatus('saving')
    try {
      const snapshot = libRef.current
      await backend.saveRemoteLibrary(snapshot)
      if (libRef.current === snapshot) {
        dirtyRef.current = false
        await localLibrary.save(snapshot, false)
      }
      setStatus('synced')
      setError(null)
    } catch (e) {
      fail(e)
    }
  }, [fail])

  /** Pull from Drive, unless this device has unsaved changes (then push them). */
  const sync = useCallback(async () => {
    if (backend.kind === 'local') return setStatus('local')
    if (!hasValidToken()) return setStatus('needs-auth')
    if (dirtyRef.current) return pushRemote()
    setStatus('saving')
    try {
      const remote = await backend.loadRemoteLibrary()
      if (remote) {
        const next = normalizeLibrary(remote)
        libRef.current = next
        setLib(next)
        await localLibrary.save(next, false)
        setStatus('synced')
        setError(null)
      } else {
        await pushRemote() // first run: create library.json in Drive
      }
    } catch (e) {
      fail(e)
    }
  }, [fail, pushRemote])

  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    ;(async () => {
      const local = await localLibrary.load()
      if (local) {
        const next = normalizeLibrary(local.lib)
        libRef.current = next
        setLib(next)
        dirtyRef.current = local.dirty
      }
      await sync()
    })().catch(fail)
  }, [sync, fail])

  const commit = useCallback(
    (next: Library) => {
      libRef.current = next
      setLib(next)
      const remote = backend.kind === 'drive'
      dirtyRef.current = remote
      localLibrary.save(next, remote).catch(fail)
      if (remote) {
        clearTimeout(saveTimer.current)
        saveTimer.current = setTimeout(() => void pushRemote(), 1200)
      }
    },
    [fail, pushRemote],
  )

  const update = useCallback((fn: (lib: Library) => Library) => commit(fn(libRef.current)), [commit])
  const replaceLibrary = useCallback((next: Library) => commit(normalizeLibrary(next)), [commit])

  const connect = useCallback(async () => {
    setError(null)
    try {
      await signIn()
      await sync()
    } catch (e) {
      setStatus('needs-auth')
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [sync])

  // ---------- uploads / imports, one at a time ----------
  const queue = useRef<Promise<void>>(Promise.resolve())
  const patchJob = useCallback((id: string, patch: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j))), [])

  const enqueue = useCallback(
    (name: string, work: (jobId: string) => Promise<void>) => {
      const id = newId()
      setJobs((js) => [...js, { id, name, stage: 'waiting', progress: 0 }])
      queue.current = queue.current.then(async () => {
        try {
          await work(id)
          patchJob(id, { stage: 'done', progress: 1 })
        } catch (e) {
          if (e instanceof AuthRequiredError) setStatus('needs-auth')
          patchJob(id, { stage: 'failed', error: e instanceof AuthRequiredError ? 'Reconnect Google Drive, then try again.' : e instanceof Error ? e.message : String(e) })
        }
      })
    },
    [patchJob],
  )

  const uploadFiles = useCallback(
    (files: File[]) => {
      for (const file of files) {
        enqueue(file.name, async (jobId) => {
          patchJob(jobId, { stage: 'reading' })
          const { duration, thumbnail } = await probeVideo(file)
          patchJob(jobId, { stage: 'uploading' })
          const fileId = await backend.uploadVideo(file, file.name, (p) => patchJob(jobId, { progress: p }))
          if (backend.kind === 'drive') await videoCache.put(fileId, file).catch(() => {})
          const video: Video = {
            id: newId(),
            fileId,
            name: stripExt(file.name),
            mimeType: file.type || 'video/mp4',
            size: file.size,
            duration,
            thumbnail,
            addedAt: new Date().toISOString(),
            segments: [newSegment(0, null)],
          }
          update((l) => addVideo(l, video))
        })
      }
    },
    [enqueue, patchJob, update],
  )

  const importFromDrive = useCallback(
    (files: PickedFile[]) => {
      for (const f of files) {
        if (libRef.current.videos.some((v) => v.fileId === f.id)) continue
        enqueue(f.name, async (jobId) => {
          patchJob(jobId, { stage: 'downloading' })
          const blob = await backend.downloadVideo(f.id, (p) => patchJob(jobId, { progress: p }))
          await videoCache.put(f.id, blob).catch(() => {})
          patchJob(jobId, { stage: 'reading' })
          const { duration, thumbnail } = await probeVideo(blob)
          const video: Video = {
            id: newId(),
            fileId: f.id,
            name: stripExt(f.name),
            mimeType: f.mimeType,
            size: f.size || blob.size,
            duration,
            thumbnail,
            addedAt: new Date().toISOString(),
            imported: true,
            segments: [newSegment(0, null)],
          }
          update((l) => addVideo(l, video))
        })
      }
    },
    [enqueue, patchJob, update],
  )

  const clearFinishedJobs = useCallback(() => setJobs((js) => js.filter((j) => j.stage !== 'done' && j.stage !== 'failed')), [])

  const value = useMemo<Store>(
    () => ({ lib, status, error, update, replaceLibrary, connect, jobs, uploadFiles, importFromDrive, clearFinishedJobs }),
    [lib, status, error, update, replaceLibrary, connect, jobs, uploadFiles, importFromDrive, clearFinishedJobs],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

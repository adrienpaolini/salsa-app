import { createStore, del, get, keys, set } from 'idb-keyval'
import { driveConfigured, driveFetch, getToken, pickDriveVideos, type PickedFile } from './google'
import type { Library } from '../lib/types'

export type Progress = (fraction: number) => void

export interface Backend {
  kind: 'local' | 'drive'
  loadRemoteLibrary(): Promise<Library | null>
  saveRemoteLibrary(lib: Library): Promise<void>
  uploadVideo(file: Blob, name: string, onProgress?: Progress): Promise<string>
  downloadVideo(fileId: string, onProgress?: Progress): Promise<Blob>
  /** Removes the stored video file (Drive: moves it to the trash). */
  deleteVideo(fileId: string): Promise<void>
  pickExisting?(): Promise<PickedFile[]>
}

// ---------- local copies on the device ----------

const libraryStore = createStore('salsa-library', 'kv')
const cacheStore = createStore('salsa-video-cache', 'videos')
const localVideoStore = createStore('salsa-local-videos', 'videos')

/** The last library seen on this device, so the app opens instantly. */
export const localLibrary = {
  load: () => get<{ lib: Library; dirty: boolean }>('library', libraryStore),
  save: (lib: Library, dirty: boolean) => set('library', { lib, dirty }, libraryStore),
}

export const videoCache = {
  get: (fileId: string) => get<Blob>(fileId, cacheStore),
  put: (fileId: string, blob: Blob) => set(fileId, blob, cacheStore),
  remove: (fileId: string) => del(fileId, cacheStore),
  async clear() {
    for (const k of await keys(cacheStore)) await del(k, cacheStore)
  },
  async size() {
    let total = 0
    for (const k of await keys(cacheStore)) total += (await get<Blob>(k, cacheStore))?.size ?? 0
    return total
  },
}

// ---------- local mode: everything stays on this device ----------

function localBackend(): Backend {
  return {
    kind: 'local',
    loadRemoteLibrary: async () => null,
    saveRemoteLibrary: async () => {},
    async uploadVideo(file, _name, onProgress) {
      const id = 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
      await set(id, file, localVideoStore)
      onProgress?.(1)
      return id
    },
    async downloadVideo(fileId) {
      const blob = await get<Blob>(fileId, localVideoStore)
      if (!blob) throw new Error('This video is not on this device.')
      return blob
    },
    deleteVideo: (fileId) => del(fileId, localVideoStore),
  }
}

// ---------- Google Drive ----------

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER_NAME = 'Salsa Moves'
const FOLDER_KEY = 'salsa.driveFolderId'
const LIBRARY_FILE = 'library.json'

const q = (s: string) => encodeURIComponent(s)

async function findLibraryFileId(): Promise<string | null> {
  const res = await driveFetch(`${API}/files?spaces=appDataFolder&q=${q(`name='${LIBRARY_FILE}'`)}&fields=files(id)`)
  const { files } = (await res.json()) as { files: { id: string }[] }
  return files[0]?.id ?? null
}

async function folderId(): Promise<string> {
  const cached = localStorage.getItem(FOLDER_KEY)
  if (cached) {
    try {
      const res = await driveFetch(`${API}/files/${cached}?fields=id,trashed`)
      if (!((await res.json()) as { trashed: boolean }).trashed) return cached
    } catch (e) {
      if (!(e instanceof Error) || !e.message.includes('404')) throw e
    }
  }
  const search = await driveFetch(
    `${API}/files?q=${q(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)`,
  )
  let id = ((await search.json()) as { files: { id: string }[] }).files[0]?.id
  if (!id) {
    const res = await driveFetch(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
    })
    id = ((await res.json()) as { id: string }).id
  }
  localStorage.setItem(FOLDER_KEY, id)
  return id
}

function xhrPut(url: string, body: Blob, onProgress?: Progress): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.responseText) : reject(new Error(`Upload failed (${xhr.status})`)))
    xhr.onerror = () => reject(new Error('Upload failed: network error'))
    xhr.send(body)
  })
}

function driveBackend(): Backend {
  let libraryFileId: string | null = null
  return {
    kind: 'drive',

    async loadRemoteLibrary() {
      libraryFileId = await findLibraryFileId()
      if (!libraryFileId) return null
      const res = await driveFetch(`${API}/files/${libraryFileId}?alt=media`)
      return (await res.json()) as Library
    },

    async saveRemoteLibrary(lib) {
      const body = JSON.stringify(lib)
      if (!libraryFileId) libraryFileId = await findLibraryFileId()
      if (libraryFileId) {
        await driveFetch(`${UPLOAD}/files/${libraryFileId}?uploadType=media`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body,
        })
        return
      }
      const boundary = 'salsa' + Math.random().toString(36).slice(2)
      const multipart =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify({ name: LIBRARY_FILE, parents: ['appDataFolder'] }) +
        `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`
      const res = await driveFetch(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: multipart,
      })
      libraryFileId = ((await res.json()) as { id: string }).id
    },

    async uploadVideo(file, name, onProgress) {
      const parent = await folderId()
      const start = await driveFetch(`${UPLOAD}/files?uploadType=resumable&fields=id`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': file.type || 'video/mp4',
          'X-Upload-Content-Length': String(file.size),
        },
        body: JSON.stringify({ name, parents: [parent] }),
      })
      const sessionUrl = start.headers.get('Location')
      if (!sessionUrl) throw new Error('Google Drive did not return an upload address')
      getToken() // fail early if the token expired meanwhile
      const text = await xhrPut(sessionUrl, file, onProgress)
      return (JSON.parse(text) as { id: string }).id
    },

    async downloadVideo(fileId, onProgress) {
      const res = await driveFetch(`${API}/files/${fileId}?alt=media`)
      const total = Number(res.headers.get('Content-Length') ?? 0)
      const type = res.headers.get('Content-Type') ?? 'video/mp4'
      if (!res.body || !total) return res.blob()
      const reader = res.body.getReader()
      const chunks: BlobPart[] = []
      let loaded = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        loaded += value.length
        onProgress?.(loaded / total)
      }
      return new Blob(chunks, { type })
    },

    async deleteVideo(fileId) {
      await driveFetch(`${API}/files/${fileId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      })
    },

    pickExisting: pickDriveVideos,
  }
}

export const backend: Backend = driveConfigured ? driveBackend() : localBackend()

const inFlight = new Map<string, { promise: Promise<Blob>; listeners: Set<Progress> }>()

/** Returns the video's bytes, from the device cache when possible. */
export async function getVideoBlob(fileId: string, onProgress?: Progress): Promise<Blob> {
  if (backend.kind === 'local') return backend.downloadVideo(fileId, onProgress)
  const cached = await videoCache.get(fileId)
  if (cached) return cached
  // Share one download between everyone asking for the same file.
  let entry = inFlight.get(fileId)
  if (!entry) {
    const listeners = new Set<Progress>()
    const promise = backend
      .downloadVideo(fileId, (p) => listeners.forEach((l) => l(p)))
      .then(async (blob) => {
        await videoCache.put(fileId, blob).catch(() => {}) // a full cache must not block playback
        return blob
      })
      .finally(() => inFlight.delete(fileId))
    entry = { promise, listeners }
    inFlight.set(fileId, entry)
  }
  if (onProgress) entry.listeners.add(onProgress)
  try {
    return await entry.promise
  } finally {
    if (onProgress) entry.listeners.delete(onProgress)
  }
}

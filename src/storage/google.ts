/* Google sign-in (Google Identity Services) and Drive REST helpers. */

export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? ''
export const GOOGLE_API_KEY = (import.meta.env.VITE_GOOGLE_API_KEY as string | undefined) ?? ''
export const GOOGLE_APP_ID = (import.meta.env.VITE_GOOGLE_APP_ID as string | undefined) ?? ''

export const driveConfigured = !!GOOGLE_CLIENT_ID

// drive.file: only files this app created or that you picked in the Picker.
// drive.appdata: a hidden folder for the app's own library.json.
const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata'
const TOKEN_KEY = 'salsa.googleToken'
const CONSENTED_KEY = 'salsa.googleConsented'

export class AuthRequiredError extends Error {
  constructor() {
    super('Google sign-in required')
  }
}

const scripts = new Map<string, Promise<void>>()
export function loadScript(src: string): Promise<void> {
  let p = scripts.get(src)
  if (!p) {
    p = new Promise((resolve, reject) => {
      const el = document.createElement('script')
      el.src = src
      el.async = true
      el.onload = () => resolve()
      el.onerror = () => {
        scripts.delete(src)
        reject(new Error(`Could not load ${src}. Are you online?`))
      }
      document.head.appendChild(el)
    })
    scripts.set(src, p)
  }
  return p
}

interface StoredToken {
  token: string
  expiresAt: number
}

function readToken(): StoredToken | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as StoredToken | null
    return t && t.expiresAt > Date.now() + 60_000 ? t : null
  } catch {
    return null
  }
}

export function hasValidToken(): boolean {
  return !!readToken()
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
}

/** Opens Google's sign-in popup. Must be called from a tap/click. */
export async function signIn(): Promise<void> {
  await loadScript('https://accounts.google.com/gsi/client')
  const consented = localStorage.getItem(CONSENTED_KEY) === '1'
  await new Promise<void>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPES,
      callback: (resp: { access_token?: string; expires_in?: number; error?: string; scope?: string }) => {
        if (resp.error || !resp.access_token) return reject(new Error(resp.error ?? 'Sign-in failed'))
        if (!google.accounts.oauth2.hasGrantedAllScopes(resp, ...SCOPES.split(' '))) {
          return reject(new Error('Please allow access to the app\'s Drive files, otherwise the app cannot store your videos.'))
        }
        localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: resp.access_token, expiresAt: Date.now() + (resp.expires_in ?? 3600) * 1000 }))
        localStorage.setItem(CONSENTED_KEY, '1')
        resolve()
      },
      error_callback: (err: { type?: string; message?: string }) =>
        reject(new Error(err.type === 'popup_closed' ? 'Sign-in was cancelled' : (err.message ?? 'Sign-in failed'))),
    })
    client.requestAccessToken({ prompt: consented ? '' : 'consent' })
  })
}

export function getToken(): string {
  const t = readToken()
  if (!t) throw new AuthRequiredError()
  return t.token
}

export async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${getToken()}`)
  const res = await fetch(url, { ...init, headers })
  if (res.status === 401) {
    clearToken()
    throw new AuthRequiredError()
  }
  if (!res.ok) {
    let detail = ''
    try {
      detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? ''
    } catch {
      /* not JSON */
    }
    throw new Error(`Google Drive error ${res.status}${detail ? `: ${detail}` : ''}`)
  }
  return res
}

// ---------- Picker (choose existing videos in Drive) ----------

export interface PickedFile {
  id: string
  name: string
  mimeType: string
  size: number
}

export async function pickDriveVideos(): Promise<PickedFile[]> {
  const token = getToken()
  await loadScript('https://apis.google.com/js/api.js')
  await new Promise<void>((resolve) => gapi.load('picker', () => resolve()))
  return new Promise((resolve) => {
    const view = new google.picker.DocsView(google.picker.ViewId.DOCS_VIDEOS).setIncludeFolders(true).setMode(google.picker.DocsViewMode.LIST)
    const builder = new google.picker.PickerBuilder()
      .addView(view)
      .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(token)
      .setTitle('Choose salsa videos')
      .setCallback((data: { action: string; docs?: Array<{ id: string; name: string; mimeType: string; sizeBytes?: number }> }) => {
        if (data.action === google.picker.Action.PICKED) {
          resolve((data.docs ?? []).map((d) => ({ id: d.id, name: d.name, mimeType: d.mimeType, size: Number(d.sizeBytes ?? 0) })))
        } else if (data.action === google.picker.Action.CANCEL) {
          resolve([])
        }
      })
    if (GOOGLE_API_KEY) builder.setDeveloperKey(GOOGLE_API_KEY)
    if (GOOGLE_APP_ID) builder.setAppId(GOOGLE_APP_ID)
    builder.build().setVisible(true)
  })
}

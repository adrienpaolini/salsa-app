/** Reads a video's duration and grabs a small thumbnail. Never throws. */
export async function probeVideo(blob: Blob): Promise<{ duration: number; thumbnail: string }> {
  const url = URL.createObjectURL(blob)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  const wait = (event: string, ms = 15000) =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), ms)
      video.addEventListener(event, () => (clearTimeout(t), resolve()), { once: true })
      video.addEventListener('error', () => (clearTimeout(t), reject(new Error('decode'))), { once: true })
    })
  let duration = 0
  let thumbnail = ''
  try {
    await wait('loadedmetadata')
    if (!Number.isFinite(video.duration)) {
      video.currentTime = 1e9 // forces the browser to find the real length
      await wait('seeked')
    }
    duration = Number.isFinite(video.duration) ? video.duration : 0
    video.currentTime = Math.min(1, duration / 3)
    await wait('seeked')
    const w = 240
    const h = Math.round((video.videoHeight / video.videoWidth) * w) || 320
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')?.drawImage(video, 0, 0, w, h)
    thumbnail = canvas.toDataURL('image/jpeg', 0.6)
  } catch {
    /* unknown format: keep defaults */
  } finally {
    URL.revokeObjectURL(url)
  }
  return { duration, thumbnail }
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

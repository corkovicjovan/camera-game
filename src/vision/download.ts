/*
 * Downloads of the game's own model files (PRIVACY.md: nothing comes from another site). A
 * file of its own, apart from vision/fileset: the camera code on the main thread downloads
 * models for the worker (vision/CameraVision) without loading the MediaPipe code.
 */

/**
 * Downloads a file of the game and reports the part downloaded so far, 0-1 (0 while the size
 * is not known). `keep` false reads it to the end without keeping it: the caches have it then
 * (the service worker by its URL, see vite.config.ts; the browser cache, see netlify.toml).
 */
async function read(url: string, onProgress: ((fraction: number) => void) | undefined, keep: boolean): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`${url}: HTTP ${response.status}`)
  const total = Number(response.headers.get('content-length')) || 0
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (keep) chunks.push(value)
    loaded += value.length
    // An unknown size (a compressed answer) still shows that the download goes on
    onProgress?.(total > 0 ? Math.min(1, loaded / total) : 0)
  }
  const bytes = new Uint8Array(keep ? loaded : 0)
  let at = 0
  for (const chunk of chunks) {
    bytes.set(chunk, at)
    at += chunk.length
  }
  return bytes
}

/** Downloads a model file into memory, see `read`. */
export function downloadFile(url: string, onProgress?: (fraction: number) => void): Promise<Uint8Array> {
  return read(url, onProgress, true)
}

const warmed = new Map<string, Promise<void>>()

/**
 * Downloads a file once for the caches only, so a model that loads later (in the worker, where
 * a download would hold up the camera frames) reads it from there. A failed download is
 * forgotten, so the next call tries again.
 */
export function warmFile(url: string, onProgress?: (fraction: number) => void): Promise<void> {
  let warm = warmed.get(url)
  if (!warm) {
    warm = read(url, onProgress, false).then(() => undefined, (error: unknown) => {
      warmed.delete(url)
      throw error
    })
    warmed.set(url, warm)
  }
  return warm
}

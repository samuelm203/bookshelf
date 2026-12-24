import type { QueryClient } from '@tanstack/react-query'
import { onSaved, type Read, type Shelf } from '@/lib/api'
import { isConnectionLost, onConnectionChange, receivedAt, setOffline } from '@/lib/connection'
import { sendWaiting } from '@/lib/waiting'

// The service worker keeps every answer that passes through it in here, and deletes it all with the session.
const COPY = 'copy'

/** Kept along with the answers, to tell when they were last complete. No such address exists on the server. */
const COMPLETED = '/api/copy-completed'

/** How old a complete copy may get before the app loads everything again, in ms. */
const MAX_AGE = 10 * 60_000

/** How long to wait after a change, as more may follow, in ms. */
const SETTLING_TIME = 5000

/** How often to look for the connection while it is lost, in ms. */
const PROBE_INTERVAL = 10_000

/** So many requests at once leave the small server and the page on the screen room. */
const PARALLEL = 4

const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)

/** Makes the app on the home screen work without a connection. Does nothing in an ordinary browser. */
export function keepOnDevice(queryClient: QueryClient) {
  if (!import.meta.env.PROD || !isInstalled() || !('serviceWorker' in navigator)) return
  const worker = navigator.serviceWorker
  worker.register('/sw.js').catch(() => {
    // Without it the app still works like the site.
  })
  // Asks the browser not to clear the copy when space gets short.
  void navigator.storage?.persist?.()

  sendWaiting(queryClient)

  const refresh = () => void copyAll(MAX_AGE)
  if (worker.controller) setTimeout(refresh, SETTLING_TIME)
  // The first time, or after an update of the app.
  worker.addEventListener('controllerchange', () => void copyAll(0))

  let timeout: ReturnType<typeof setTimeout>
  onSaved(() => {
    clearTimeout(timeout)
    timeout = setTimeout(() => void copyAll(0), SETTLING_TIME)
  })

  const probe = () => {
    if (isConnectionLost()) void isServerThere().then((isThere) => isThere && setOffline(false))
  }
  setInterval(probe, PROBE_INTERVAL)
  addEventListener('online', probe)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return
    probe()
    refresh()
  })
  onConnectionChange(() => {
    if (isConnectionLost()) return
    void queryClient.invalidateQueries()
    refresh()
  })
}

async function isServerThere(): Promise<boolean> {
  try {
    const response = await fetch('/api/session')
    return response.ok && receivedAt(response) === null
  } catch {
    return false
  }
}

let isCopying = false
let isOutdated = false

/** Loads everything the Owner may want to look up, unless that was done within the given time. */
async function copyAll(maxAge: number) {
  if (isCopying) {
    // Something has changed since, so once more afterwards.
    if (maxAge === 0) isOutdated = true
    return
  }
  isCopying = true
  try {
    if (navigator.serviceWorker.controller && !(await isFresh(maxAge))) await loadAll()
  } catch {
    // The connection or the session is gone. What was loaded so far stays, and the next occasion completes it.
  } finally {
    isCopying = false
  }
  if (isOutdated) {
    isOutdated = false
    await copyAll(0)
  }
}

async function isFresh(maxAge: number): Promise<boolean> {
  if (maxAge === 0) return false
  const completed = await caches.match(COMPLETED)
  return completed !== undefined && Date.now() - Number(await completed.text()) < maxAge
}

async function loadAll() {
  const { owner } = (await load<{ owner: boolean }>('/session'))!
  // A Visitor sees only the shelf, which is kept as it is loaded.
  if (!owner) return

  const { books } = (await load<Shelf>('/shelf'))!
  const readIds = new Set<number>()
  const tasks = ['/shelf/quotes', '/notes-and-quotes', '/statistics', '/goals', '/timer'].map((path) => () => load(path))
  for (const { id, hasCover } of books) {
    for (const path of ['', '/notes', '/quotes']) tasks.push(() => load(`/books/${id}${path}`))
    if (hasCover) tasks.push(() => fetchNow(`/books/${id}/cover`).then((response) => response.blob()))
    tasks.push(async () => {
      const reads = (await load<{ reads: Read[] }>(`/books/${id}/reads`))?.reads ?? []
      for (const read of reads) {
        readIds.add(read.id)
        await load(`/reads/${read.id}/reading-sessions`)
      }
    })
  }
  const next = async () => {
    for (let task = tasks.shift(); task; task = tasks.shift()) await task()
  }
  await Promise.all(Array.from({ length: PARALLEL }, next))

  if (!(await caches.has(COPY))) return
  const copy = await caches.open(COPY)
  const bookIds = new Set(books.map(({ id }) => id))
  for (const request of await copy.keys()) {
    const [, kind, id] = /^\/api\/(books|reads)\/(\d+)/.exec(new URL(request.url).pathname) ?? []
    // Removed since, perhaps on another device.
    if (kind && !(kind === 'books' ? bookIds : readIds).has(Number(id))) await copy.delete(request)
  }
  await copy.put(COMPLETED, new Response(String(Date.now())))
}

/** Loads an answer through the service worker, which keeps it. Returns null if it no longer exists. */
async function load<Answer>(path: string): Promise<Answer | null> {
  const response = await fetchNow(path)
  return response.status === 404 ? null : response.json()
}

async function fetchNow(path: string): Promise<Response> {
  const response = await fetch(`/api${path}`)
  if (receivedAt(response) !== null) throw new Error('The connection is lost.')
  if (!response.ok && response.status !== 404) throw new Error(`Request failed with status ${response.status}`)
  return response
}

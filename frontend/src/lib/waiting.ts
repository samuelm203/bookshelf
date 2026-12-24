import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { ApiError, addEntry, type FieldErrors, type NewEntry } from '@/lib/api'
import { isConnectionLost, onConnectionChange } from '@/lib/connection'
import { formatDate, today } from '@/lib/format'
import { allTextsQuery, goalsQuery, sessionQuery, shelfQuery, statisticsQuery } from '@/lib/queries'

/** What was recorded without a connection and waits on this device until the server has saved it. */
export type WaitingEntry = {
  /** By this the server knows an entry that it has saved already. */
  key: string
  entry: NewEntry
  title: string
  limits: Limits
  /** Why the server refused it. It is not sent again until it was changed. */
  problem: string | null
  /** Whether it was sent without an answer, so that the server may have saved it. */
  isUnsure: boolean
}

/** What the server checks a Reading Session against. */
export type Limits = { startedOn: string | null; pageCount: number | null }

const KEY = 'waiting'

/** How often to try again what could not be sent, in ms. */
const RETRY_INTERVAL = 10_000

function stored(): WaitingEntry[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(entries) ? entries : []
  } catch {
    return []
  }
}

let waiting = stored()
const listeners = new Set<() => void>()

function show() {
  waiting = stored()
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Another window of the app has changed them.
addEventListener('storage', show)

/** Fails if this device cannot keep the entries, so that nobody relies on it. */
function store(entries: WaitingEntry[]) {
  localStorage.setItem(KEY, JSON.stringify(entries))
  show()
}

const change = (key: string, changes: Partial<WaitingEntry>) =>
  store(stored().map((one) => (one.key === key ? { ...one, ...changes } : one)))

export const discardWaiting = (key: string) => store(stored().filter((one) => one.key !== key))

export const discardAllWaiting = () => store([])

/** In the order in which they were recorded. */
export const useWaiting = () => useSyncExternalStore(subscribe, () => waiting)

/** Entries that were opened for a change, which must not be sent as they were before. */
const held = new Set<string>()

/** Keeps an entry from being sent. Returns how to let go of it. */
export function hold(key: string): () => void {
  held.add(key)
  return () => {
    held.delete(key)
  }
}

/** Saves a new entry, or keeps it on the device if the installed app cannot reach the server. */
export async function saveOrKeep(entry: NewEntry, title: string, limits: Limits): Promise<void> {
  // Only the installed app has a service worker. An ordinary browser keeps nothing.
  if (!navigator.serviceWorker?.controller) return addEntry(entry)
  const key = crypto.randomUUID()
  let isUnsure = false
  if (!isConnectionLost()) {
    try {
      return await addEntry(entry, key)
    } catch (error) {
      if (!isUnanswered(error)) throw error
      isUnsure = true
    }
  }
  check(entry, limits)
  store([...stored(), { key, entry, title, limits, problem: null, isUnsure }])
}

/** Changes what is waiting, and lets it be sent again if it was refused. */
export async function changeWaiting({ key, limits }: WaitingEntry, entry: NewEntry): Promise<void> {
  check(entry, limits)
  change(key, { entry, problem: null })
}

/** Whether the server was not reached, or only what stands in front of it. */
const isUnanswered = (error: unknown) => !(error instanceof ApiError) || [502, 503, 504].includes(error.status)

/** Refuses what the server would refuse as well, while the Owner still has the Book at hand. */
function check({ kind, details }: NewEntry, { startedOn, pageCount }: Limits) {
  const errors: FieldErrors = {}
  const isWhole = (value: number, from: number, to: number) => Number.isInteger(value) && value >= from && value <= to
  if (!details.date) errors.date = 'Enter a valid date.'
  else if (details.date > today()) errors.date = 'This date is in the future.'

  if (kind === 'session') {
    const { date, page, percentage, minutes } = details
    if (startedOn && date && date < startedOn) errors.date = 'This is before the read was started.'
    if (page === null && percentage === null) errors.page = 'Enter a page or a percentage.'
    if (page !== null && !isWhole(page, 0, 100_000)) errors.page = 'Enter a whole page number from 0 to 100000.'
    else if (page !== null && pageCount !== null && page > pageCount) errors.page = `This book has ${pageCount} pages.`
    if (percentage !== null && !isWhole(percentage, 0, 100)) errors.percentage = 'Enter a whole number from 0 to 100.'
    if (minutes !== null && !isWhole(minutes, 1, 24 * 60)) {
      errors.minutes = 'Enter whole minutes from 1 to 1440, or leave this empty.'
    }
  } else {
    const { length } = details.text.trim()
    if (length === 0) errors.text = 'Enter a text.'
    if (length > 10_000) errors.text = `Use at most 10000 characters. These are ${length}.`
    if (details.page !== null && !isWhole(details.page, 1, 2 ** 31 - 1)) errors.page = 'Enter a page number of 1 or more.'
  }
  if (Object.keys(errors).length > 0) throw new ApiError(new Response(null, { status: 400 }), { errors })
}

/** Sends what is waiting whenever the app is open, the Owner is logged in and the server can be reached. */
export function sendWaiting(queryClient: QueryClient) {
  const send = () => {
    if (document.hidden || isConnectionLost() || !queryClient.getQueryData(sessionQuery.queryKey)?.owner) return
    void sendAll(queryClient)
  }
  setInterval(send, RETRY_INTERVAL)
  onConnectionChange(send)
  document.addEventListener('visibilitychange', send)
  // Also once an entry was changed.
  subscribe(() => setTimeout(send))
  // Usually the app opens with entries from before, and learns only now that it is the Owner's.
  let wasOwner = false
  queryClient.getQueryCache().subscribe(() => {
    const isOwner = queryClient.getQueryData(sessionQuery.queryKey)?.owner ?? false
    if (isOwner !== wasOwner) setTimeout(send)
    wasOwner = isOwner
  })
}

let isSending = false

async function sendAll(queryClient: QueryClient) {
  if (isSending) return
  isSending = true
  try {
    for (const { key } of stored()) {
      const one = stored().find((candidate) => candidate.key === key)
      if (!one || one.problem !== null || held.has(key)) continue
      change(key, { isUnsure: true })
      try {
        await addEntry(one.entry, key)
      } catch (error) {
        if (isUnanswered(error)) return
        const { status, fieldErrors } = error as ApiError
        // It goes on after the next login. Whether an earlier attempt was saved is as open as before.
        if (status === 401) {
          queryClient.setQueryData(sessionQuery.queryKey, { owner: false })
          change(key, { isUnsure: one.isUnsure })
          // Asking for it deletes the copy on the device as well.
          void queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey })
          return
        }
        if (status < 500) change(key, { isUnsure: false, problem: refusal(one.entry, status, fieldErrors) })
        continue
      }
      // Shown as saved before it stops waiting, so that it does not seem lost in between.
      await refresh(queryClient)
      discardWaiting(key)
    }
  } finally {
    isSending = false
  }
}

const refresh = (queryClient: QueryClient) =>
  Promise.all(
    [['book'], shelfQuery.queryKey, statisticsQuery.queryKey, goalsQuery.queryKey, allTextsQuery.queryKey].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  )

function refusal({ kind }: NewEntry, status: number, errors: FieldErrors): string {
  if (status === 400 && Object.keys(errors).length > 0) return Object.values(errors).join(' ')
  if (status === 404) return kind === 'session' ? 'This read is no longer on the shelf.' : 'This book is no longer on the shelf.'
  if (status === 409) return 'This read is finished, so no session can be added to it.'
  return 'The server did not accept this.'
}

/** An entry in words, for its place in a list. */
export function describe({ kind, details }: NewEntry): { text: string; origin: string } {
  const date = formatDate(details.date)
  if (kind !== 'session') return { text: details.text, origin: details.page === null ? date : `Page ${details.page} · ${date}` }
  const reached = details.page === null ? `${details.percentage}%` : `Page ${details.page}`
  return { text: details.minutes === null ? reached : `${reached} · ${details.minutes} min`, origin: date }
}

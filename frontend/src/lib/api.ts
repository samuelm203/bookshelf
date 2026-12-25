import { receivedAt, setOffline } from '@/lib/connection'

/** Status of a Read. */
export type ReadStatus = 'reading' | 'paused' | 'finished'

/** Status of a Book. */
export type Status = 'want-to-read' | ReadStatus

/** A Book as the shelf shows it. Only the Owner is told its status and rating. */
export type ShelfBook = { id: number; title: string; authors: string[]; status?: Status; hasCover: boolean; rating?: number }

/** What everyone sees. The ids of the Books being read are in the order of the shelf. */
export type Shelf = { books: ShelfBook[]; reading: number[] }

/** A public Quote as the shelf shows it. */
export type ShelfQuote = { bookId: number; text: string }

export type BookDetails = {
  title: string
  authors: string[]
  isbn: string | null
  firstPublished: number | null
  publisher: string | null
  language: string | null
  pageCount: number | null
}

export type Book = BookDetails & { id: number; status: Status; hasCover: boolean; rating?: number }

/** A Book as a catalogue describes it. The cover is a name the server knows, not an address. */
export type CatalogueBook = { details: BookDetails; cover: string | null }

export type CatalogueResults = {
  results: CatalogueBook[]
  /** Names of the catalogues the results are from. */
  source: string | null
  /** Whether a catalogue failed, so that there may be more to find. */
  incomplete: boolean
}

/** One pass through a Book. Dates are ISO dates. Of a past Read the start may be unknown, and the finish only a year. */
export type Read = {
  id: number
  status: ReadStatus
  startedOn: string | null
  finishedOn: string | null
  /** 1 to 5 stars; absent while the Read is unrated. */
  rating?: number
}

export type ReadDates = { startedOn: string | null; finishedOn: string | null }

export type Duplicate = { id: number; title: string; authors: string[] }

/** What a Note and a Quote consist of. The date is an ISO local date. */
export type BookTextDetails = { text: string; date: string; page: number | null }

/** A Note or a Quote. Only a Quote can be public. */
export type BookText = BookTextDetails & { id: number; isPublic?: boolean }

/** Which of the two a text is, as in the API's paths. */
export type BookTextKind = 'notes' | 'quotes'

/** A Note or a Quote together with the Book it belongs to. */
export type TextOfBook = BookText & { kind: BookTextKind; bookId: number; title: string; authors: string[] }

export type FieldErrors = Partial<Record<keyof BookDetails | keyof ReadDates | keyof BookTextDetails | keyof ReadingSessionDetails | 'rating' | 'books' | 'q', string>>

export class ApiError extends Error {
  readonly status: number
  /** Seconds to wait before trying again, if the server asked for that. */
  readonly retryAfter: number | null
  /** What is wrong with the entered details, by field. */
  readonly fieldErrors: FieldErrors
  /** Books on the shelf that are probably the same as the entered one. */
  readonly duplicates: Duplicate[]

  constructor(response: Response, body: { errors?: FieldErrors; duplicates?: Duplicate[] }) {
    super(`Request failed with status ${response.status}`)
    this.status = response.status
    this.retryAfter = Number(response.headers.get('Retry-After')) || null
    this.fieldErrors = body.errors ?? {}
    this.duplicates = body.duplicates ?? []
  }
}

const saveListeners = new Set<() => void>()

/** Calls the listener after every change that the server has saved. */
export const onSaved = (listener: () => void) => saveListeners.add(listener)

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init).catch((error: unknown) => {
    // Only the installed app has a service worker. Elsewhere there is nothing to show without a connection.
    if (!(error instanceof DOMException && error.name === 'AbortError') && navigator.serviceWorker?.controller) setOffline(true)
    throw error
  })
  if (receivedAt(response) !== null) setOffline(true)
  if (!response.ok) throw new ApiError(response, await response.json().catch(() => ({})))
  // Looking for duplicates sends the details, but changes nothing.
  if (init?.method && path !== '/books/duplicates') for (const listener of saveListeners) listener()
  return response
}

function withJson(method: string, body: unknown) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

/** Lets a request be sent again without saving anything twice. */
const withKey = (init: ReturnType<typeof withJson>, key: string) => ({ ...init, headers: { ...init.headers, 'Entry-Key': key } })

export const getShelf = async (): Promise<Shelf> => (await request('/shelf')).json()

/** A few public Quotes, others each time. */
export async function getShelfQuotes(): Promise<ShelfQuote[]> {
  const body: { quotes: ShelfQuote[] } = await (await request('/shelf/quotes')).json()
  return body.quotes
}

export const getSession = async (): Promise<{ owner: boolean }> => (await request('/session')).json()

/** Only the Owner may ask for it. */
export const getBook = async (id: string): Promise<Book> => (await request(`/books/${encodeURIComponent(id)}`)).json()

type SaveOptions = {
  allowDuplicate: boolean
  /** Cover from a catalogue for a new Book. */
  cover: string | null
}

/** Adds a Book, or replaces the details of the one with the given id. */
export async function saveBook(id: number | null, details: BookDetails, { allowDuplicate, cover }: SaveOptions): Promise<Book> {
  const query = new URLSearchParams()
  if (allowDuplicate) query.set('allowDuplicate', 'true')
  if (cover) query.set('cover', cover)
  const response =
    id === null
      ? await request(`/books?${query}`, withJson('POST', details))
      : await request(`/books/${id}?${query}`, withJson('PUT', details))
  return response.json()
}

/** One of many Books added in a row: a new Book, or another Read of the one with the given id. */
export type EntryDetails = {
  bookId: number | null
  details: BookDetails
  cover: string | null
  /** An ISO date, or only a year. Without it, a new Book becomes Want to Read. */
  finishedOn: string | null
  rating: number | null
}

/** With the same key it may be sent again, and is still saved only once. */
export const saveEntry = async (entry: EntryDetails, key: string): Promise<{ hasCover: boolean }> =>
  (await request('/entries', withKey(withJson('POST', entry), key))).json()

/** The Books on the shelf that are probably the same as the given one. */
export async function findDuplicates(details: BookDetails): Promise<Duplicate[]> {
  const body: { duplicates: Duplicate[] } = await (await request('/books/duplicates', withJson('POST', details))).json()
  return body.duplicates
}

export async function searchCatalogues(text: string, signal: AbortSignal): Promise<CatalogueResults> {
  return (await request(`/catalogue/search?${new URLSearchParams({ q: text })}`, { signal })).json()
}

export const catalogueCoverUrl = (cover: string) => `/api/catalogue/covers/${encodeURIComponent(cover)}`

export const coverUrl = (bookId: number) => `/api/books/${bookId}/cover`

export async function removeCover(bookId: number): Promise<void> {
  try {
    await request(`/books/${bookId}/cover`, { method: 'DELETE' })
  } catch (error) {
    // It was already removed elsewhere, which is what we want.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

/** Refused while a Timer runs for the Book, unless it may be lost. */
export async function removeBook(id: number, discardTimer: boolean): Promise<void> {
  try {
    await request(`/books/${id}?discardTimer=${discardTimer}`, { method: 'DELETE' })
  } catch (error) {
    // It was already removed elsewhere, which is what we want.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

/** Only the Owner may ask for them. */
export const getReads = async (bookId: string): Promise<{ reads: Read[] }> =>
  (await request(`/books/${encodeURIComponent(bookId)}/reads`)).json()

export async function startRead(bookId: number, startedOn: string): Promise<void> {
  await request(`/books/${bookId}/reads`, withJson('POST', { startedOn }))
}

/** Records a finished Read from before; its start may be unknown. */
export async function recordPastRead(bookId: number, dates: ReadDates): Promise<void> {
  await request(`/books/${bookId}/past-reads`, withJson('POST', dates))
}

export async function pauseRead(id: number): Promise<void> {
  await request(`/reads/${id}/pause`, { method: 'POST' })
}

export type Statistics = {
  /** Newest first. */
  years: { year: number; books: number; pages: number; minutes: number }[]
  currentStreak: number
  longestStreak: number
  /** Pages per day with a reading session, or null while there is none to go by. */
  pace: number | null
  /** From sessions of which both duration and pages are known, or null while there are none. */
  pagesPerHour: number | null
}

export async function getStatistics(): Promise<Statistics> {
  return (await request('/statistics')).json()
}

export async function reopenRead(id: number): Promise<void> {
  await request(`/reads/${id}/reopen`, { method: 'POST' })
}

export async function resumeRead(id: number): Promise<void> {
  await request(`/reads/${id}/resume`, { method: 'POST' })
}

export async function finishRead(id: number, finishedOn: string): Promise<void> {
  await request(`/reads/${id}/finish`, withJson('POST', { finishedOn }))
}

export async function correctRead(id: number, dates: ReadDates): Promise<void> {
  await request(`/reads/${id}`, withJson('PUT', dates))
}

/** Gives a finished Read a Rating of 1 to 5 stars, or removes it. */
export async function rateRead(id: number, rating: number | null): Promise<void> {
  const path = `/reads/${id}/rating`
  if (rating !== null) {
    await request(path, withJson('PUT', { rating }))
    return
  }
  try {
    await request(path, { method: 'DELETE' })
  } catch (error) {
    // The whole Read is gone, and its Rating with it.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

/** Deletes a Read; one that is already gone counts as deleted. */
/** Refused while a Timer runs for the Read, unless it may be lost. */
export async function deleteRead(id: number, discardTimer: boolean): Promise<void> {
  try {
    await request(`/reads/${id}?discardTimer=${discardTimer}`, { method: 'DELETE' })
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

/** The Notes or Quotes of a Book, newest first. Only the Owner may ask for them. */
export async function getBookTexts(kind: BookTextKind, bookId: number): Promise<BookText[]> {
  const body: Record<BookTextKind, BookText[]> = await (await request(`/books/${bookId}/${kind}`)).json()
  return body[kind]
}

/** The Notes and Quotes of all Books, newest first. Only the Owner may ask for them. */
export async function getAllTexts(): Promise<TextOfBook[]> {
  const body: { texts: TextOfBook[] } = await (await request('/notes-and-quotes')).json()
  return body.texts
}

export async function editBookText(kind: BookTextKind, bookId: number, id: number, details: BookTextDetails): Promise<void> {
  await request(`/books/${bookId}/${kind}/${id}`, withJson('PUT', details))
}

/** Lets everyone see a Quote, or only the Owner. */
export async function setQuotePublic(bookId: number, id: number, isPublic: boolean): Promise<void> {
  await request(`/books/${bookId}/quotes/${id}/public`, { method: isPublic ? 'PUT' : 'DELETE' })
}

export async function removeBookText(kind: BookTextKind, bookId: number, id: number): Promise<void> {
  try {
    await request(`/books/${bookId}/${kind}/${id}`, { method: 'DELETE' })
  } catch (error) {
    // Already gone, which is what we want.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

export async function login(password: string): Promise<void> {
  await request('/login', withJson('POST', { password }))
}

export async function logout(): Promise<void> {
  await request('/logout', { method: 'POST' })
}

/** What the Owner enters about a sitting: how far they got, as a page or a percentage. */
export type ReadingSessionDetails = {
  date: string
  page: number | null
  percentage: number | null
  /** How long it lasted, if that is known. */
  minutes: number | null
}

/**
 * A Reading Session. Its page or percentage is what was entered; atPage and atPercentage add what is converted from it,
 * if the Book has a page count. pagesRead counts from the previous session, if that can be told.
 */
export type ReadingSession = ReadingSessionDetails & {
  id: number
  atPage: number | null
  atPercentage: number | null
  pagesRead: number | null
}

/** The sessions of a Read, latest first, and the time it probably still takes, if that can be told. */
export type ReadingProgress = { sessions: ReadingSession[]; minutesLeft: number | null }

/** Only the Owner may ask for it. */
export async function getReadingProgress(readId: number): Promise<ReadingProgress> {
  return (await request(`/reads/${readId}/reading-sessions`)).json()
}

export async function editReadingSession(readId: number, id: number, details: ReadingSessionDetails): Promise<void> {
  await request(`/reads/${readId}/reading-sessions/${id}`, withJson('PUT', details))
}

/** A new Reading Session, Note or Quote. */
export type NewEntry =
  | { kind: 'session'; bookId: number; readId: number; details: ReadingSessionDetails }
  | { kind: BookTextKind; bookId: number; details: BookTextDetails }

/** How long the installed app waits before it keeps an entry on the device instead, in ms. */
const PATIENCE = 15_000

/** Adds an entry. One with a key may be sent again until there is an answer, and is still saved only once. */
export async function addEntry(entry: NewEntry, key?: string): Promise<void> {
  const path = entry.kind === 'session' ? `/reads/${entry.readId}/reading-sessions` : `/books/${entry.bookId}/${entry.kind}`
  const init = withJson('POST', entry.details)
  if (key === undefined) await request(path, init)
  else await request(path, { ...withKey(init, key), signal: AbortSignal.timeout(PATIENCE) })
}

export async function removeReadingSession(readId: number, id: number): Promise<void> {
  try {
    await request(`/reads/${readId}/reading-sessions/${id}`, { method: 'DELETE' })
  } catch (error) {
    // Already gone, which is what we want.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

/** The clock that runs while the Owner reads. */
export type Timer = {
  id: number
  bookId: number
  readId: number
  title: string
  /** The day it was started, as an ISO date. */
  date: string
  /** Up to the moment of the answer. */
  elapsedSeconds: number
  pageCount: number | null
  /** How far the Read had got before, if that is known. */
  page: number | null
  percentage: number | null
}

/** The running Timer, of which there is at most one. Only the Owner may ask for it. */
export async function getTimer(): Promise<Timer | null> {
  const response = await request('/timer')
  const { timer }: { timer: Timer | null } = await response.json()
  const received = receivedAt(response)
  if (!timer || received === null) return timer
  // It has kept running since the device last heard of it.
  return { ...timer, elapsedSeconds: timer.elapsedSeconds + Math.max(0, Math.floor((Date.now() - received) / 1000)) }
}

/** Starts a Timer, and with it a Read of the Book unless one is open. Refused while another one runs. */
export async function startTimer(bookId: number, date: string): Promise<void> {
  await request(`/books/${bookId}/timer`, withJson('POST', { date }))
}

/** What becomes of a Read when its Timer is stopped, apart from getting a Reading Session. */
export type Outcome = 'finish' | 'pause' | null

export async function stopTimer(
  id: number,
  details: { session: ReadingSessionDetails; outcome: Outcome; rating: number | null },
): Promise<void> {
  await request(`/timer/${id}/stop`, withJson('POST', details))
}

export async function discardTimer(id: number): Promise<void> {
  try {
    await request(`/timer/${id}`, { method: 'DELETE' })
  } catch (error) {
    // Already gone, which is what we want.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

/** A Yearly Goal with what became of it. */
export type Goal = {
  year: number
  /** How many Reads the Owner wants to finish. */
  books: number
  finished: number
  /** Ahead of an even pace, or behind it if negative. Null for any year but the current one. */
  ahead: number | null
}

/** Newest first. Only the Owner may ask for them. */
export async function getGoals(): Promise<Goal[]> {
  const body: { goals: Goal[] } = await (await request('/goals')).json()
  return body.goals
}

export async function setGoal(year: number, books: number | null): Promise<void> {
  await request(`/goals/${year}`, withJson('PUT', { books }))
}

export async function removeGoal(year: number): Promise<void> {
  try {
    await request(`/goals/${year}`, { method: 'DELETE' })
  } catch (error) {
    // Already gone, which is what we want.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

/** Status of a Read. */
export type ReadStatus = 'reading' | 'paused' | 'finished'

/** Status of a Book. */
export type Status = 'want-to-read' | ReadStatus

export type ShelfBook = { id: number; title: string; authors: string[]; status: Status }

export type BookDetails = {
  title: string
  authors: string[]
  isbn: string | null
  firstPublished: number | null
  publisher: string | null
  language: string | null
  pageCount: number | null
}

export type Book = BookDetails & { id: number; status: Status }

/** One pass through a Book. Dates are ISO dates; the start of a past Read may be unknown. */
export type Read = { id: number; status: ReadStatus; startedOn: string | null; finishedOn: string | null }

export type ReadDates = { startedOn: string | null; finishedOn: string | null }

export type Duplicate = { id: number; title: string; authors: string[] }

export type FieldErrors = Partial<Record<keyof BookDetails | keyof ReadDates, string>>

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

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok) throw new ApiError(response, await response.json().catch(() => ({})))
  return response
}

function withJson(method: string, body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

export const getShelf = async (): Promise<{ books: ShelfBook[] }> => (await request('/shelf')).json()

export const getSession = async (): Promise<{ owner: boolean }> => (await request('/session')).json()

export const getBook = async (id: string): Promise<Book> => (await request(`/books/${encodeURIComponent(id)}`)).json()

/** Adds a Book, or replaces the details of the one with the given id. */
export async function saveBook(id: number | null, details: BookDetails, allowDuplicate: boolean): Promise<Book> {
  const query = allowDuplicate ? '?allowDuplicate=true' : ''
  const response =
    id === null
      ? await request(`/books${query}`, withJson('POST', details))
      : await request(`/books/${id}${query}`, withJson('PUT', details))
  return response.json()
}

export async function removeBook(id: number): Promise<void> {
  try {
    await request(`/books/${id}`, { method: 'DELETE' })
  } catch (error) {
    // It was already removed elsewhere, which is what we want.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

export const getReads = async (bookId: string): Promise<{ reads: Read[] }> =>
  (await request(`/books/${encodeURIComponent(bookId)}/reads`)).json()

export async function startRead(bookId: number, startedOn: string): Promise<void> {
  await request(`/books/${bookId}/reads`, withJson('POST', { startedOn }))
}

export async function pauseRead(id: number): Promise<void> {
  await request(`/reads/${id}/pause`, { method: 'POST' })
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

/** Deletes a Read; one that is already gone counts as deleted. */
export async function deleteRead(id: number): Promise<void> {
  try {
    await request(`/reads/${id}`, { method: 'DELETE' })
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

export async function login(password: string): Promise<void> {
  await request('/login', withJson('POST', { password }))
}

export async function logout(): Promise<void> {
  await request('/logout', { method: 'POST' })
}

export type Status = 'want-to-read'

export type ShelfBook = { id: number; title: string; authors: string[]; status: Status; hasCover: boolean }

export type BookDetails = {
  title: string
  authors: string[]
  isbn: string | null
  firstPublished: number | null
  publisher: string | null
  language: string | null
  pageCount: number | null
}

export type Book = BookDetails & { id: number; status: Status; hasCover: boolean }

/** A Book as a catalogue describes it. The cover is a name the server knows, not an address. */
export type CatalogueBook = { details: BookDetails; cover: string | null }

export type CatalogueResults = {
  results: CatalogueBook[]
  /** Name of the catalogue the results are from. */
  source: string | null
  /** Whether a catalogue failed, so that there may be more to find. */
  incomplete: boolean
}

export type Duplicate = { id: number; title: string; authors: string[] }

/** What a Note and a Quote consist of. The date is an ISO local date. */
export type BookTextDetails = { text: string; date: string; page: number | null }

/** A Note or a Quote. */
export type BookText = BookTextDetails & { id: number }

/** Which of the two a text is, as in the API's paths. */
export type BookTextKind = 'notes' | 'quotes'

export type FieldErrors = Partial<Record<keyof BookDetails | keyof BookTextDetails, string>>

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

export async function removeBook(id: number): Promise<void> {
  try {
    await request(`/books/${id}`, { method: 'DELETE' })
  } catch (error) {
    // It was already removed elsewhere, which is what we want.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

/** The Notes or Quotes of a Book, newest first. Only the Owner may ask for them. */
export async function getBookTexts(kind: BookTextKind, bookId: number): Promise<BookText[]> {
  const body: Record<BookTextKind, BookText[]> = await (await request(`/books/${bookId}/${kind}`)).json()
  return body[kind]
}

/** Adds a Note or Quote, or replaces the one with the given id. */
export async function saveBookText(kind: BookTextKind, bookId: number, id: number | null, details: BookTextDetails): Promise<void> {
  const path = `/books/${bookId}/${kind}`
  await (id === null ? request(path, withJson('POST', details)) : request(`${path}/${id}`, withJson('PUT', details)))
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

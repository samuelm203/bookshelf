export type Status = 'want-to-read'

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

export type Duplicate = { id: number; title: string; authors: string[] }

export type FieldErrors = Partial<Record<keyof BookDetails, string>>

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

export async function login(password: string): Promise<void> {
  await request('/login', withJson('POST', { password }))
}

export async function logout(): Promise<void> {
  await request('/logout', { method: 'POST' })
}

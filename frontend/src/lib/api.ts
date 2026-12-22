export type Book = { id: number; title: string }
export type Shelf = { books: Book[] }
export type Session = { owner: boolean }

export class ApiError extends Error {
  readonly status: number
  /** Seconds to wait before trying again, if the server asked for that. */
  readonly retryAfter: number | null

  constructor(response: Response) {
    super(`Request failed with status ${response.status}`)
    this.status = response.status
    this.retryAfter = Number(response.headers.get('Retry-After')) || null
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok) throw new ApiError(response)
  return response
}

export const getShelf = async (): Promise<Shelf> => (await request('/shelf')).json()

export const getSession = async (): Promise<Session> => (await request('/session')).json()

export async function login(password: string): Promise<void> {
  await request('/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
}

export async function logout(): Promise<void> {
  await request('/logout', { method: 'POST' })
}

import { queryOptions, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  ApiError,
  getAllTexts,
  getBook,
  getBookTexts,
  getGoals,
  getReadingProgress,
  getReads,
  getSession,
  getShelf,
  getShelfQuotes,
  getStatistics,
  getTimer,
  searchCatalogues,
  type BookTextKind,
} from '@/lib/api'

/** Tries once more, unless the server has understood the request and refused it. */
const retry = (failures: number, error: Error) => failures < 1 && !(error instanceof ApiError && error.status < 500)

export const shelfQuery = queryOptions({ queryKey: ['shelf'], queryFn: getShelf })

/** The Quotes on the shelf, each with its place as a share of the stretch of Books it falls into. */
export const shelfQuotesQuery = queryOptions({
  // Not below the shelf's key: refreshing the shelf must not swap the Quotes someone is reading.
  queryKey: ['shelf-quotes'],
  queryFn: async () => (await getShelfQuotes()).map((quote) => ({ ...quote, place: Math.random() })),
  staleTime: Infinity,
  // The shelf waits for them, and does without if they fail.
  retry: false,
})

export const sessionQuery = queryOptions({ queryKey: ['session'], queryFn: getSession })

export const bookQuery = (id: string) =>
  queryOptions({
    queryKey: ['book', id],
    queryFn: () => getBook(id),
    retry,
  })

export const bookTextsQuery = (kind: BookTextKind, bookId: number) =>
  queryOptions({
    queryKey: ['book', String(bookId), kind],
    queryFn: () => getBookTexts(kind, bookId),
    // Editing starts from what is listed, so never list an old copy when coming back to the page.
    gcTime: 0,
    retry,
  })

export const allTextsQuery = queryOptions({
  queryKey: ['all-texts'],
  queryFn: getAllTexts,
  // They are edited on other pages, so they are loaded anew each time.
  gcTime: 0,
  retry,
})

export async function refreshTexts(queryClient: QueryClient, kind: BookTextKind, bookId: number) {
  // The shelf chooses anew, as it may show a Quote that has changed.
  if (kind === 'quotes') queryClient.removeQueries({ queryKey: shelfQuotesQuery.queryKey })
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: bookTextsQuery(kind, bookId).queryKey }),
    queryClient.invalidateQueries({ queryKey: allTextsQuery.queryKey }),
  ])
}

/** The Notes or Quotes of a Book, for use in what only the Owner sees. */
export function useBookTexts(kind: BookTextKind, bookId: number) {
  const queryClient = useQueryClient()
  const isOwner = useIsOwner()
  return useQuery({
    ...bookTextsQuery(kind, bookId),
    // Logging out refetches what is on screen before it renders again, so the cached session is checked as well.
    enabled: () => isOwner && (queryClient.getQueryData(sessionQuery.queryKey)?.owner ?? false),
  })
}

/** The Book as a form starts from it: loaded anew for each form, and left alone while the form is open. */
export const editedBookQuery = (id: string) =>
  queryOptions({ ...bookQuery(id), queryKey: ['edited-book', id], staleTime: Infinity, gcTime: 0 })

/** What the catalogues know about a title or an ISBN. */
export const catalogueQuery = (text: string) =>
  queryOptions({
    queryKey: ['catalogue', text],
    queryFn: ({ signal }) => searchCatalogues(text, signal),
    enabled: text !== '',
    // The server has already tried every catalogue.
    retry: false,
    staleTime: Infinity,
  })

/** Its key lies below the Book's, so whatever refreshes or drops the Book does the same to its Reads. */
export const readsQuery = (bookId: string) =>
  queryOptions({
    queryKey: [...bookQuery(bookId).queryKey, 'reads'],
    queryFn: () => getReads(bookId),
    retry,
  })

/** Below the Read's Book, so whatever refreshes the Book does the same to the sessions. Only the Owner may ask. */
export const readingSessionsQuery = (bookId: number, readId: number) =>
  queryOptions({
    queryKey: [...readsQuery(String(bookId)).queryKey, readId, 'sessions'],
    queryFn: () => getReadingProgress(readId),
    // They are converted with the page count, which may be edited elsewhere, and editing starts from what is listed.
    gcTime: 0,
    retry,
  })

export const timerQuery = queryOptions({
  queryKey: ['timer'],
  queryFn: getTimer,
  // It may be started or stopped on another device.
  refetchInterval: 60_000,
  retry,
})

/** The running Timer, for use in what only the Owner sees. */
export function useTimer() {
  const queryClient = useQueryClient()
  const isOwner = useIsOwner()
  return useQuery({
    ...timerQuery,
    // As above, logging out must not ask for it again.
    enabled: () => isOwner && (queryClient.getQueryData(sessionQuery.queryKey)?.owner ?? false),
  })
}

export const goalsQuery = queryOptions({ queryKey: ['goals'], queryFn: getGoals, retry })

/** The Yearly Goals, for use in what only the Owner sees. */
export function useGoals() {
  const queryClient = useQueryClient()
  const isOwner = useIsOwner()
  return useQuery({
    ...goalsQuery,
    // As above, logging out must not ask for them again.
    enabled: () => isOwner && (queryClient.getQueryData(sessionQuery.queryKey)?.owner ?? false),
  })
}

export const statisticsQuery = queryOptions({
  queryKey: ['statistics'],
  queryFn: getStatistics,
  // Follows from reads and sessions, so it is loaded anew each time.
  gcTime: 0,
  retry,
})

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401

export const useIsOwner = () => useQuery(sessionQuery).data?.owner ?? false

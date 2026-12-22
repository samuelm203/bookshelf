import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  getBook,
  getBookTexts,
  getReadingSessions,
  getReads,
  getSession,
  getShelf,
  getStatistics,
  searchCatalogues,
  type BookTextKind,
} from '@/lib/api'

export const shelfQuery = queryOptions({ queryKey: ['shelf'], queryFn: getShelf })

export const sessionQuery = queryOptions({ queryKey: ['session'], queryFn: getSession })

export const bookQuery = (id: string) =>
  queryOptions({
    queryKey: ['book', id],
    queryFn: () => getBook(id),
    retry: (failures, error) => failures < 1 && !isNotFound(error),
  })

export const bookTextsQuery = (kind: BookTextKind, bookId: number) =>
  queryOptions({
    queryKey: ['book', String(bookId), kind],
    queryFn: () => getBookTexts(kind, bookId),
    // Editing starts from what is listed, so never list an old copy when coming back to the page.
    gcTime: 0,
    retry: (failures, error) => failures < 1 && !(error instanceof ApiError && error.status < 500),
  })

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
    retry: (failures, error) => failures < 1 && !isNotFound(error),
  })

/** Below the Read's Book, so whatever refreshes the Book does the same to the sessions. Only the Owner may ask. */
export const readingSessionsQuery = (bookId: number, readId: number) =>
  queryOptions({
    queryKey: [...readsQuery(String(bookId)).queryKey, readId, 'sessions'],
    queryFn: () => getReadingSessions(readId),
    // They are converted with the page count, which may be edited elsewhere, and editing starts from what is listed.
    gcTime: 0,
    retry: (failures, error) => failures < 1 && !(error instanceof ApiError && error.status < 500),
  })

export const statisticsQuery = queryOptions({
  queryKey: ['statistics'],
  queryFn: getStatistics,
  // Follows from reads and sessions, so it is loaded anew each time.
  gcTime: 0,
  retry: (failures, error) => failures < 1 && !(error instanceof ApiError && error.status < 500),
})

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404

export const useIsOwner = () => useQuery(sessionQuery).data?.owner ?? false

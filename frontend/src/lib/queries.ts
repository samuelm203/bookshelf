import { queryOptions, useQuery } from '@tanstack/react-query'
import { ApiError, getBook, getReads, getSession, getShelf } from '@/lib/api'

export const shelfQuery = queryOptions({ queryKey: ['shelf'], queryFn: getShelf })

export const sessionQuery = queryOptions({ queryKey: ['session'], queryFn: getSession })

export const bookQuery = (id: string) =>
  queryOptions({
    queryKey: ['book', id],
    queryFn: () => getBook(id),
    retry: (failures, error) => failures < 1 && !isNotFound(error),
  })

/** The Book as a form starts from it: loaded anew for each form, and left alone while the form is open. */
export const editedBookQuery = (id: string) =>
  queryOptions({ ...bookQuery(id), queryKey: ['edited-book', id], staleTime: Infinity, gcTime: 0 })

/** Its key lies below the Book's, so whatever refreshes or drops the Book does the same to its Reads. */
export const readsQuery = (bookId: string) =>
  queryOptions({
    queryKey: [...bookQuery(bookId).queryKey, 'reads'],
    queryFn: () => getReads(bookId),
    retry: (failures, error) => failures < 1 && !isNotFound(error),
  })

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404

export const useIsOwner = () => useQuery(sessionQuery).data?.owner ?? false

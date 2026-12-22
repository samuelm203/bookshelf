import { queryOptions, useQuery } from '@tanstack/react-query'
import { ApiError, getBook, getSession, getShelf } from '@/lib/api'

export const shelfQuery = queryOptions({ queryKey: ['shelf'], queryFn: getShelf })

export const sessionQuery = queryOptions({ queryKey: ['session'], queryFn: getSession })

export const bookQuery = (id: string) =>
  queryOptions({
    queryKey: ['book', id],
    queryFn: () => getBook(id),
    retry: (failures, error) => failures < 1 && !isNotFound(error),
  })

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404

export const useIsOwner = () => useQuery(sessionQuery).data?.owner ?? false

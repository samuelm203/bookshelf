import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ApiError, getSession, getShelf, logout, type Book } from '@/lib/api'

export function ShelfPage() {
  const shelf = useQuery({ queryKey: ['shelf'], queryFn: getShelf })
  const session = useQuery({ queryKey: ['session'], queryFn: getSession })

  return (
    <div className="mx-auto flex min-h-svh max-w-5xl flex-col px-6 sm:px-10">
      <header className="flex min-h-24 items-center justify-between gap-4">
        <h1 className="font-heading text-3xl">Bookshelf</h1>
        {session.data?.owner && <LogoutButton />}
      </header>
      <main className="flex flex-1 flex-col pb-24">
        {shelf.isError ? (
          <div className="m-auto text-center">
            <p role="alert">The shelf could not be loaded.</p>
            <Button variant="outline" className="mt-4" onClick={() => shelf.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          shelf.data && <Books books={shelf.data.books} />
        )}
      </main>
    </div>
  )
}

function Books({ books }: { books: Book[] }) {
  if (books.length === 0) return <EmptyShelf />
  return (
    <ul className="divide-y">
      {books.map((book) => (
        <li key={book.id} className="font-heading py-4 text-xl">
          {book.title}
        </li>
      ))}
    </ul>
  )
}

function EmptyShelf() {
  return (
    <div className="m-auto w-full max-w-md text-center">
      <div aria-hidden className="mx-auto h-28 w-56 border-x border-b-4 border-foreground/25" />
      <p className="font-heading mt-8 text-2xl">The shelf is still empty</p>
      <p className="text-muted-foreground mt-2 text-balance">Books will appear here once the first one is added.</p>
    </div>
  )
}

function LogoutButton() {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async () => {
      try {
        await logout()
      } catch (error) {
        // The session had already ended, which is what we want.
        if (!(error instanceof ApiError && error.status === 401)) throw error
      }
    },
    // Drop everything loaded as the Owner, so nothing private stays on a shared device.
    onSuccess: () => queryClient.resetQueries(),
  })

  return (
    <div className="flex items-center gap-3">
      {mutation.isError && (
        <p role="alert" className="text-destructive text-sm">
          Logging out failed.
        </p>
      )}
      <Button variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
        Log out
      </Button>
    </div>
  )
}

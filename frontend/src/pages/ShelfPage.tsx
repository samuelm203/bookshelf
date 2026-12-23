import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Cover } from '@/components/Cover'
import { Notice, Page } from '@/components/Page'
import { Stars } from '@/components/Rating'
import { StatusLabel } from '@/components/StatusLabel'
import { Button } from '@/components/ui/button'
import type { ShelfBook } from '@/lib/api'
import { shelfQuery } from '@/lib/queries'

export function ShelfPage() {
  const shelf = useQuery(shelfQuery)
  const addBook = (
    <Button asChild>
      <Link to="/books/new">Add book</Link>
    </Button>
  )

  return (
    <Page isHome actions={addBook}>
      {shelf.data ? (
        <Books books={shelf.data.books} />
      ) : (
        shelf.isError && (
          <Notice title="The shelf could not be loaded">
            <Button variant="outline" onClick={() => shelf.refetch()}>
              Try again
            </Button>
          </Notice>
        )
      )}
    </Page>
  )
}

function Books({ books }: { books: ShelfBook[] }) {
  if (books.length === 0) return <EmptyShelf />
  return (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-10 pt-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {books.map((book) => (
        <li key={book.id}>
          {/* Only the Owner is told the status, and only the Owner can open a Book. */}
          {book.status ? (
            <Link to={`/books/${book.id}`} className="group block rounded-sm outline-offset-8">
              <Tile book={book} />
              <StatusLabel status={book.status} />
              {book.rating && <Stars rating={book.rating} />}
            </Link>
          ) : (
            <Tile book={book} />
          )}
        </li>
      ))}
    </ul>
  )
}

/** What everyone sees of a Book. */
function Tile({ book }: { book: ShelfBook }) {
  return (
    <>
      <Cover {...book} className="transition-transform group-hover:-translate-y-1 motion-reduce:transform-none" />
      <p className="font-heading mt-4 line-clamp-2 text-lg leading-snug wrap-anywhere">{book.title}</p>
      <p className="line-clamp-2 text-sm wrap-anywhere">{book.authors.join(', ')}</p>
    </>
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

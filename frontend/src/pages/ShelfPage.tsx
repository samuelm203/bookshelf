import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Cover } from '@/components/Cover'
import { ShelfGoal } from '@/components/Goal'
import { Notice, Page } from '@/components/Page'
import { Stars } from '@/components/Rating'
import { StatusLabel } from '@/components/StatusLabel'
import { Button } from '@/components/ui/button'
import type { ShelfBook } from '@/lib/api'
import { shelfQuery } from '@/lib/queries'

export function ShelfPage() {
  const shelf = useQuery(shelfQuery)
  return (
    <Page isHome>
      <ShelfGoal />
      {shelf.data ? (
        <Books books={shelf.data.books} />
      ) : (
        shelf.isError && (
          <Notice title="The shelf could not be loaded">
            <Button onClick={() => shelf.refetch()}>Try again</Button>
          </Notice>
        )
      )}
    </Page>
  )
}

function Books({ books }: { books: ShelfBook[] }) {
  if (books.length === 0) return <EmptyShelf />
  return (
    <ul className="mt-[clamp(3rem,6vw,5.5rem)] grid grid-cols-2 gap-x-[clamp(1.75rem,6.5vw,7rem)] gap-y-[clamp(3rem,6vw,6rem)] min-[560px]:grid-cols-3 min-[1000px]:grid-cols-4 min-[1600px]:grid-cols-5 min-[2100px]:grid-cols-6">
      {books.map((book) => (
        <li key={book.id} data-pond="name" className="min-w-0 even:translate-y-[clamp(1.25rem,3vw,2.75rem)]">
          {/* Only the Owner is told the status, and only the Owner can open a Book. */}
          {book.status ? (
            <Link to={`/books/${book.id}`} className="group block outline-offset-8">
              <Tile book={book} />
            </Link>
          ) : (
            <Tile book={book} />
          )}
        </li>
      ))}
    </ul>
  )
}

function Tile({ book }: { book: ShelfBook }) {
  return (
    <>
      <Cover {...book} className="transition-transform duration-300 group-hover:-translate-y-1.5 motion-reduce:transition-none" />
      {/* Koi swim below this as well, so it covers the water. */}
      <div className="surface-deep mt-5 -ml-2 grid w-fit max-w-[calc(100%+0.5rem)] gap-1.5 px-2 py-1.5">
        <h2 className="line-clamp-3 text-[clamp(1.75rem,2.4vw,2.4rem)] leading-[0.95] wrap-anywhere group-hover:underline">
          {book.title}
        </h2>
        {book.authors.length > 0 && <p className="line-clamp-2 text-sm wrap-anywhere">{book.authors.join(', ')}</p>}
        {book.status && <StatusLabel status={book.status} />}
        {book.rating && <Stars rating={book.rating} />}
      </div>
    </>
  )
}

function EmptyShelf() {
  return (
    <div data-pond="calm" className="on-water mt-20 w-max max-w-full">
      <p className="font-heading text-5xl leading-[0.9] font-bold">The shelf is still empty</p>
      <p className="mt-4">Books will appear here once the first one is added.</p>
    </div>
  )
}

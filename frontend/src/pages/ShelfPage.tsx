import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { Link } from 'react-router'
import { Cover } from '@/components/Cover'
import { ShelfGoal } from '@/components/Goal'
import { Notice, Page } from '@/components/Page'
import { Stars } from '@/components/Rating'
import { StatusLabel } from '@/components/StatusLabel'
import { Button } from '@/components/ui/button'
import type { ShelfBook } from '@/lib/api'
import { useCoverArrival, useOpenBook } from '@/lib/cover-transition'
import { shelfQuery } from '@/lib/queries'
import { spreadOut } from '@/lib/shelf-layout'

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

const narrow = matchMedia('(max-width: 759px)')

function watchWidth(callback: () => void) {
  narrow.addEventListener('change', callback)
  return () => narrow.removeEventListener('change', callback)
}

function Books({ books }: { books: ShelfBook[] }) {
  const openBook = useOpenBook()
  useCoverArrival()
  const isNarrow = useSyncExternalStore(watchWidth, () => narrow.matches)
  if (books.length === 0) return <EmptyShelf />
  return (
    <ul
      className={cn(
        'mt-[clamp(3.5rem,7vw,7rem)] grid items-start gap-x-[clamp(0.75rem,2vw,2.5rem)] gap-y-[clamp(3.5rem,7vw,8rem)]',
        isNarrow ? 'grid-cols-6' : 'grid-cols-12',
      )}
    >
      {spreadOut(books, isNarrow).map(({ book, row, from, span, down }) => (
        <li
          key={book.id}
          data-pond="name"
          className="min-w-0"
          style={{ gridRow: row, gridColumn: `${from} / span ${span}`, marginTop: `${down}vw` }}
        >
          {/* Only the Owner is told the status, and only the Owner can open a Book. */}
          {book.status ? (
            <Link to={`/books/${book.id}`} onClick={(event) => openBook(event, book.id)} className="group block outline-offset-8">
              <Tile book={book} isLarge={span > 2} />
            </Link>
          ) : (
            <Tile book={book} isLarge={span > 2} />
          )}
        </li>
      ))}
    </ul>
  )
}

function Tile({ book, isLarge }: { book: ShelfBook; isLarge: boolean }) {
  return (
    <>
      <Cover {...book} className="transition-transform duration-300 group-hover:-translate-y-1.5 motion-reduce:transition-none" />
      {/* Koi swim below this as well, so it covers the water. */}
      <div className="surface-deep mt-5 -ml-2 grid w-fit max-w-[calc(100%+0.5rem)] gap-1.5 px-2 py-1.5">
        <h2
          className={cn(
            'line-clamp-4 wrap-anywhere group-hover:underline',
            isLarge ? 'text-[clamp(1.7rem,2.6vw,2.8rem)]' : 'text-[clamp(1.35rem,1.9vw,2rem)]',
            'leading-[0.95]',
          )}
        >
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

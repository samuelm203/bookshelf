import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Cover } from '@/components/Cover'
import { ShelfGoal } from '@/components/Goal'
import { Loading, Notice, Page } from '@/components/Page'
import { Stars } from '@/components/Rating'
import { ShelfQuote } from '@/components/ShelfQuote'
import { StatusLabel } from '@/components/StatusLabel'
import { Button } from '@/components/ui/button'
import type { ShelfBook } from '@/lib/api'
import { shelfQuery, shelfQuotesQuery } from '@/lib/queries'

export function ShelfPage() {
  const shelf = useQuery(shelfQuery)
  const quotes = useQuery(shelfQuotesQuery)
  return (
    <Page isHome aside={<ShelfGoal />}>
      {shelf.isError && !shelf.data ? (
        <Notice title="The shelf could not be loaded">
          <Button onClick={() => shelf.refetch()}>Try again</Button>
        </Notice>
      ) : shelf.data && !quotes.isPending ? (
        <div data-block className="surface-pale block-space">
          <Books books={shelf.data.books} quotes={quotes.data ?? []} />
        </div>
      ) : (
        // Quotes that came later would push the Books around.
        <Loading />
      )}
    </Page>
  )
}

type PlacedQuote = { bookId: number; text: string; place: number }

function Books({ books, quotes }: { books: ShelfBook[]; quotes: PlacedQuote[] }) {
  if (books.length === 0) return <EmptyShelf />

  // Each Quote gets a stretch of the shelf of its own, so they are spread out.
  const stretch = books.length / quotes.length
  const quoteBefore = new Map(quotes.map((quote, index) => [Math.floor((index + quote.place) * stretch), quote]))
  return (
    <ul className="grid grid-cols-2 max-[11rem]:grid-cols-1 gap-x-[max(1.1rem,2.6vw)] gap-y-[max(2rem,3.4vw)] min-[560px]:grid-cols-3 min-[1000px]:grid-cols-4 min-[1600px]:grid-cols-5 min-[2100px]:grid-cols-6">
      {books.flatMap((book, index) => {
        const quote = quoteBefore.get(index)
        // The Book may have been removed since.
        const quoted = quote && books.find(({ id }) => id === quote.bookId)
        return [
          quoted && (
            <li key={`quote-${index}`} className="min-w-0">
              <ShelfQuote text={quote.text} book={quoted} />
            </li>
          ),
          <li key={book.id} className="min-w-0">
            {/* Only the Owner is told the status, and only the Owner can open a Book. */}
            {book.status ? (
              <Link to={`/books/${book.id}`} className="group block outline-offset-8">
                <Tile book={book} />
              </Link>
            ) : (
              <Tile book={book} />
            )}
          </li>,
        ]
      })}
    </ul>
  )
}

function Tile({ book }: { book: ShelfBook }) {
  return (
    <>
      <Cover {...book} />
      <div className="mt-3.5 grid gap-1">
        <h2 className="line-clamp-3 text-[max(1.05rem,min(1.5vw,1.75rem))] leading-[1.1] wrap-anywhere group-hover:underline">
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
    <div>
      <p className="lead-text">The shelf is still empty</p>
      <p className="mt-4">Books will appear here once the first one is added.</p>
    </div>
  )
}

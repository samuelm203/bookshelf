import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Back } from '@/components/Back'
import { Cover } from '@/components/Cover'
import { NotesAndQuotes, NotesAndQuotesLoss } from '@/components/NotesAndQuotes'
import { RemoveCoverButton } from '@/components/RemoveCoverButton'
import { OwnerPage } from '@/components/OwnerPage'
import { Notice } from '@/components/Page'
import { Stars } from '@/components/Rating'
import { Reads } from '@/components/Reads'
import { StatusLabel } from '@/components/StatusLabel'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { OnlineButton } from '@/components/OnlineButton'
import { ApiError, removeBook, type Book } from '@/lib/api'
import { useIsOffline } from '@/lib/connection'
import { formatYear } from '@/lib/format'
import { useHeading } from '@/lib/heading'
import { languageName } from '@/lib/languages'
import { bookQuery, isNotFound, isUnauthorized, shelfQuery, timerQuery, useIsOwner, useTimer } from '@/lib/queries'

export function BookPage() {
  const { id = '' } = useParams()
  return (
    <OwnerPage>
      <LoadedBook id={id} />
    </OwnerPage>
  )
}

function LoadedBook({ id }: { id: string }) {
  const book = useQuery(bookQuery(id))
  // A book removed elsewhere may still be cached.
  if (book.data && !isNotFound(book.error)) return <BookView key={book.data.id} book={book.data} />
  return book.isError && <BookNotice error={book.error} retry={() => book.refetch()} />
}

export function BookNotice({ error, retry }: { error: Error; retry: () => void }) {
  if (isNotFound(error)) {
    return (
      <Notice title="This book is not on the shelf">
        <p>Maybe it was born to die.</p>
        <Button variant="outline" asChild>
          <Link to="/">Back to the shelf</Link>
        </Button>
      </Notice>
    )
  }
  if (isUnauthorized(error)) {
    return (
      <Notice title="Your session has ended">
        <Button variant="outline" asChild>
          <Link to="/login">Log in</Link>
        </Button>
      </Notice>
    )
  }
  return (
    <Notice title="The book could not be loaded">
      <Button variant="outline" onClick={retry}>
        Try again
      </Button>
    </Notice>
  )
}

function BookView({ book }: { book: Book }) {
  const heading = useHeading(book.title)
  const isOwner = useIsOwner()
  const isOffline = useIsOffline()
  const { state } = useLocation()
  const details: [string, string | number | null][] = [
    ['First published', book.firstPublished && formatYear(book.firstPublished)],
    ['Publisher', book.publisher],
    ['Language', book.language && languageName(book.language)],
    ['Pages', book.pageCount],
    ['ISBN', book.isbn],
  ]
  const known = details.filter(([, value]) => value !== null)

  // Its size depends on the longest word, which has to fit.
  const longestWord = Math.max(...book.title.split(/[\s-]+/).map((word) => word.length))

  return (
    <article>
      <div className="grid min-[20rem]:grid-cols-[42fr_58fr] sm:grid-cols-[34fr_42fr_24fr]">
        <div data-block className="surface-deep block-space flex flex-col justify-center sm:row-span-2">
          <Cover key={book.id} {...book} className="max-w-[28rem]" />
        </div>
        <div data-block className="surface-soft block-space flex min-w-0 flex-col justify-between gap-6 sm:col-span-2">
          <div className="@container">
            <h1
              ref={heading}
              tabIndex={-1}
              style={{ fontSize: `clamp(1.25rem, ${140 / Math.max(longestWord, 8)}cqi, 4.5rem)` }}
              className="leading-none font-extrabold tracking-[-0.09em] text-balance wrap-anywhere outline-none [font-stretch:112%]"
            >
              {book.title}
            </h1>
          </div>
          <div className="grid gap-2">
            {book.authors.length > 0 && <p className="strong-text text-lg leading-tight wrap-anywhere">{book.authors.join(', ')}</p>}
            <StatusLabel status={book.status} />
            {book.rating && <Stars rating={book.rating} />}
          </div>
          {isOwner && (
            <div className="flex flex-wrap gap-2.5">
              {isOffline ? (
                <Button disabled>Edit</Button>
              ) : (
                <Button asChild>
                  <Link to={`/books/${book.id}/edit`}>Edit</Link>
                </Button>
              )}
              {book.hasCover && <RemoveCoverButton bookId={book.id} />}
              <RemoveButton book={book} />
            </div>
          )}
          {/* The form for adding the Book says so when it opens this page. */}
          {isOwner && !book.hasCover && state?.coverFailed && (
            <p role="alert">The book was added, but its cover could not be fetched.</p>
          )}
        </div>
        {known.length > 0 && (
          <section aria-label="Details" data-block className="surface-pale block-space min-w-0">
            <dl className="grid content-start gap-3.5 text-sm">
              {known.map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd className="font-bold wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <div className={`grid ${known.length > 0 ? '' : 'min-[20rem]:col-span-2'}`}>
          <Back label="Back to the shelf" />
        </div>
      </div>
      <Reads key={book.id} bookId={book.id} title={book.title} />
      <div className="grid lg:grid-cols-2">
        <NotesAndQuotes book={book} />
      </div>
    </article>
  )
}

function RemoveButton({ book }: { book: Book }) {
  const belongings = new Intl.ListFormat('en-GB').format([
    'The book',
    'its details',
    ...(book.hasCover ? ['its cover'] : []),
    ...(book.status === 'want-to-read' ? [] : ['all its reads with their reading sessions']),
  ])
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const hasTimer = useTimer().data?.bookId === book.id
  const mutation = useMutation({
    mutationFn: () => removeBook(book.id, hasTimer),
    // A Timer may have been started elsewhere, which this dialog then has to say.
    onError: () => queryClient.invalidateQueries({ queryKey: timerQuery.queryKey }),
    onSuccess: async () => {
      void queryClient.invalidateQueries({ queryKey: timerQuery.queryKey })
      await queryClient.invalidateQueries({ queryKey: shelfQuery.queryKey })
      await navigate('/', { replace: true })
      queryClient.removeQueries({ queryKey: bookQuery(String(book.id)).queryKey })
    },
  })

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        mutation.reset()
      }}
    >
      <AlertDialogTrigger asChild>
        <OnlineButton variant="outline">Remove</OnlineButton>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Remove “{book.title}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {belongings} are deleted for good.
            <NotesAndQuotesLoss bookId={book.id} />
            {hasTimer && ' Its timer is running, and that time is lost as well.'}
          </AlertDialogDescription>
          {mutation.isError && (
            <p role="alert" className="problem">
              {mutation.error instanceof ApiError && mutation.error.status === 401
                ? 'Your session has ended. Log in again to remove the book.'
                : 'Removing the book failed. Try again.'}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep book</AlertDialogCancel>
          <Button busy={mutation.isPending} onClick={() => mutation.mutate()}>
            Remove book
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

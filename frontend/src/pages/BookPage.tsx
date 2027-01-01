import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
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

  return (
    <article>
      <div className="mt-8 grid grid-cols-1 items-end gap-x-[clamp(1.5rem,5vw,5rem)] gap-y-8 sm:grid-cols-[minmax(8rem,17.5rem)_1fr]">
        <div data-pond="name" className="w-40 sm:w-full">
          <Cover key={book.id} {...book} />
        </div>
        <div data-pond="calm" className="on-water min-w-0">
          <h1
            ref={heading}
            tabIndex={-1}
            className="text-[clamp(3rem,15vw,4.5rem)] leading-[0.84] text-balance wrap-anywhere outline-none sm:text-[clamp(3.5rem,8.4vw,8rem)]"
          >
            {book.title}
          </h1>
          {book.authors.length > 0 && <p className="mt-5 text-lg wrap-anywhere">{book.authors.join(', ')}</p>}
          <div className="mt-3 grid gap-2">
            <StatusLabel status={book.status} />
            {book.rating && <Stars rating={book.rating} />}
          </div>
          {isOwner && (
            <div className="mt-6 flex flex-wrap gap-3">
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
            <p role="alert" className="mt-5">
              The book was added, but its cover could not be fetched.
            </p>
          )}
        </div>
      </div>
      <div className="mt-14 grid items-start gap-x-[clamp(1.75rem,8vw,8rem)] gap-y-10 lg:grid-cols-2">
        <div className="min-w-0 lg:col-span-2">
          <Reads key={book.id} bookId={book.id} title={book.title} />
        </div>
        {known.length > 0 && (
          <section data-pond="calm" className="surface-pale p-5 sm:p-7 lg:col-span-2 lg:max-w-1/2">
            <h2 className="text-[clamp(2.5rem,4.4vw,4.25rem)]">Details</h2>
            <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
              {known.map(([name, value]) => (
                <div key={name} className="contents">
                  <dt>{name}</dt>
                  <dd className="wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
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

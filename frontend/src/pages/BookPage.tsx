import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { BookTabs } from '@/components/BookTabs'
import { Cover } from '@/components/Cover'
import { NotesAndQuotesLoss } from '@/components/NotesAndQuotes'
import { RemoveCoverButton } from '@/components/RemoveCoverButton'
import { OwnerPage } from '@/components/OwnerPage'
import { Notice } from '@/components/Page'
import { Stars } from '@/components/Rating'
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
import { ApiError, removeBook, type Book } from '@/lib/api'
import { useCoverArrival } from '@/lib/cover-transition'
import { formatYear } from '@/lib/format'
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
  const isOwner = useIsOwner()
  const { state } = useLocation()
  useCoverArrival()
  const details: [string, string | number | null][] = [
    ['First published', book.firstPublished && formatYear(book.firstPublished)],
    ['Publisher', book.publisher],
    ['Language', book.language && languageName(book.language)],
    ['Pages', book.pageCount],
    ['ISBN', book.isbn],
  ]
  const known = details.filter(([, value]) => value !== null)

  return (
    <article
      data-pond="calm"
      className="surface-pale outline-vivid mx-auto mt-8 grid max-w-[1240px] shadow-[0.75rem_1.1rem_0_0.75rem_rgb(0_0_0/0.4)] outline-8 sm:outline-12 min-[760px]:min-h-[42rem] min-[760px]:grid-cols-2"
    >
      {/* The Book lies open: each page gets darker towards the fold. */}
      <div className="min-w-0 p-5 sm:p-8 lg:p-12 min-[760px]:shadow-[inset_-2.5rem_0_2rem_-1.5rem_rgb(0_0_0/0.28)]">
        <div className="flex items-end gap-5 min-[760px]:block">
          <div className="w-32 shrink-0 min-[760px]:w-[min(15rem,70%)]">
            <Cover key={book.id} {...book} isStill className="shadow-[0.35rem_0.5rem_0_rgb(0_0_0/0.3)]" />
          </div>
          <div className="min-w-0 min-[760px]:mt-8">
            <h1 className="text-[clamp(2.2rem,4.6vw,4.6rem)] leading-[0.86] text-balance wrap-anywhere">{book.title}</h1>
            {book.authors.length > 0 && <p className="mt-3 wrap-anywhere">{book.authors.join(', ')}</p>}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
          <StatusLabel status={book.status} />
          {book.rating && <Stars rating={book.rating} />}
        </div>
        {known.length > 0 && (
          <dl aria-label="Details" className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
            {known.map(([name, value]) => (
              <div key={name} className="contents">
                <dt>{name}</dt>
                <dd className="wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {isOwner && (
          <div className="mt-8 flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link to={`/books/${book.id}/edit`}>Edit</Link>
            </Button>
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
      <div className="min-w-0 border-t-4 border-dashed px-5 pb-8 sm:px-8 lg:px-12 lg:pb-12 min-[760px]:border-0 min-[760px]:shadow-[inset_2.5rem_0_2rem_-1.5rem_rgb(0_0_0/0.28)]">
        <BookTabs bookId={book.id} title={book.title} />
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
        <Button size="sm" variant="outline">
          Remove
        </Button>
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
          <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            Remove book
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

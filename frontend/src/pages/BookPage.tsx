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
import { ApiError, removeBook, type Book } from '@/lib/api'
import { formatYear } from '@/lib/format'
import { languageName } from '@/lib/languages'
import { bookQuery, isNotFound, isUnauthorized, shelfQuery, useIsOwner } from '@/lib/queries'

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
  const details: [string, string | number | null][] = [
    ['First published', book.firstPublished && formatYear(book.firstPublished)],
    ['Publisher', book.publisher],
    ['Language', book.language && languageName(book.language)],
    ['Pages', book.pageCount],
    ['ISBN', book.isbn],
  ]
  const known = details.filter(([, value]) => value !== null)

  return (
    <article className="grid gap-8 pt-4 sm:grid-cols-[14rem_1fr] sm:gap-12">
      <div className="w-40 sm:w-full">
        <Cover key={book.id} {...book} />
        {/* The form for adding the Book says so when it opens this page. */}
        {isOwner && !book.hasCover && state?.coverFailed && (
          <p role="alert" className="mt-3 text-sm">
            The book was added, but its cover could not be fetched.
          </p>
        )}
        {isOwner && book.hasCover && <RemoveCoverButton bookId={book.id} />}
      </div>
      <div className="min-w-0">
        <h1 className="font-heading text-4xl leading-tight text-balance wrap-anywhere">{book.title}</h1>
        {book.authors.length > 0 && <p className="mt-2 text-lg wrap-anywhere">{book.authors.join(', ')}</p>}
        <div className="mt-2">
          <StatusLabel status={book.status} />
          {book.rating && <Stars rating={book.rating} />}
        </div>
        {known.length > 0 && (
          <dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 border-t pt-6">
            {known.map(([name, value]) => (
              <div key={name} className="contents">
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {isOwner && (
          <div className="mt-8 flex gap-2">
            <Button variant="outline" asChild>
              <Link to={`/books/${book.id}/edit`}>Edit</Link>
            </Button>
            <RemoveButton book={book} />
          </div>
        )}
        <Reads key={book.id} bookId={book.id} />
        <NotesAndQuotes bookId={book.id} />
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
  const mutation = useMutation({
    mutationFn: () => removeBook(book.id),
    onSuccess: async () => {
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
        <Button variant="destructive">Remove</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Remove “{book.title}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {belongings} are deleted for good.
            <NotesAndQuotesLoss bookId={book.id} />
          </AlertDialogDescription>
          {mutation.isError && (
            <p role="alert" className="text-destructive text-sm">
              {mutation.error instanceof ApiError && mutation.error.status === 401
                ? 'Your session has ended. Log in again to remove the book.'
                : 'Removing the book failed. Try again.'}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep book</AlertDialogCancel>
          <Button variant="destructive" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            Remove book
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

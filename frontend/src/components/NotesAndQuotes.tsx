import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
import { TextForm, type SetOpenForms } from '@/components/TextForm'
import { WaitingEntries } from '@/components/WaitingEntries'
import { ApiError, editBookText, removeBookText, setQuotePublic, type Book, type BookText, type BookTextKind } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { refreshTexts, sessionQuery, useBookTexts } from '@/lib/queries'
import { saveOrKeep, useWaiting } from '@/lib/waiting'

const wording = {
  notes: { title: 'Notes', one: 'note', empty: 'No notes on this book yet.' },
  quotes: { title: 'Quotes', one: 'quote', empty: 'No quotes from this book yet.' },
}

/** The Notes and Quotes on a Book, which only the Owner sees. */
export function NotesAndQuotes({ book }: { book: Book }) {
  const session = useQuery(sessionQuery).data
  // Logging out clears the session data, and with it any open form.
  if (!session) return null
  return (
    <>
      <Section kind="notes" book={book} isOwner={session.owner} />
      <Section kind="quotes" book={book} isOwner={session.owner} />
    </>
  )
}

/** Names the Notes and Quotes that are deleted along with a Book, if it has any. */
export function NotesAndQuotesLoss({ bookId }: { bookId: number }) {
  const notes = useBookTexts('notes', bookId).data
  const quotes = useBookTexts('quotes', bookId).data
  if (!notes || !quotes) return ' So are any notes and quotes.'
  const lost = [notes.length > 0 && 'notes', quotes.length > 0 && 'quotes'].filter(Boolean)
  return lost.length > 0 && ` So are its ${lost.join(' and ')}.`
}

type SectionProps = { kind: BookTextKind; book: Book; isOwner: boolean }

/** When the session has ended, only open forms are left of a section, so nothing typed is lost and nothing else is shown. */
function Section({ kind, book, isOwner }: SectionProps) {
  const bookId = book.id
  const { title, one, empty } = wording[kind]
  const texts = useBookTexts(kind, bookId)
  const waiting = useWaiting().filter(({ entry }) => entry.kind === kind && entry.bookId === bookId)
  const [form, setForm] = useState<FormState>('initial')
  const [openForms, setOpenForms] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)

  if (!isOwner && openForms === 0) return null
  return (
    <section aria-labelledby={kind} data-pond="calm" className="on-water max-w-prose">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id={kind} ref={heading} tabIndex={-1} className="text-[clamp(2.5rem,4.4vw,4.25rem)] outline-none">
          {title}
        </h2>
        {isOwner && form !== 'open' && (
          <Button variant="outline" autoFocus={form === 'closed'} onClick={() => setForm('open')}>
            Add {one}
          </Button>
        )}
      </div>
      {form === 'open' && (
        <TextForm
          kind={kind}
          bookId={bookId}
          text={null}
          save={(details) =>
            saveOrKeep({ kind, bookId, details }, book.title, { startedOn: null, pageCount: book.pageCount })
          }
          setOpenForms={setOpenForms}
          close={() => setForm('closed')}
        />
      )}
      <WaitingEntries entries={waiting} isOwner={isOwner} setOpenForms={setOpenForms} className="mt-6" />
      {isOwner && texts.isError && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="problem">
            {isUnauthorized(texts.error)
              ? `Your session has ended. Log in again to see your ${kind}.`
              : `The ${kind} could not be loaded.`}
          </p>
          <Button variant="outline" size="sm" onClick={() => texts.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {isOwner && texts.data?.length === 0 && waiting.length === 0 && form !== 'open' && <p className="mt-2">{empty}</p>}
      {texts.data && texts.data.length > 0 && (
        <ul className="mt-6 grid gap-8">
          {texts.data.map((text) => (
            <Item
              key={text.id}
              kind={kind}
              bookId={bookId}
              text={text}
              isOwner={isOwner}
              setOpenForms={setOpenForms}
              onRemoved={() => heading.current?.focus()}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/** Once a form was closed, focus goes back to the button that opened it. */
type FormState = 'initial' | 'open' | 'closed'

type ItemProps = { kind: BookTextKind; bookId: number; isOwner: boolean; setOpenForms: SetOpenForms; text: BookText; onRemoved: () => void }

function Item({ kind, bookId, text, isOwner, setOpenForms, onRemoved }: ItemProps) {
  const [form, setForm] = useState<FormState>('initial')
  if (form === 'open') {
    return (
      <li>
        <TextForm
          kind={kind}
          bookId={bookId}
          text={text}
          save={(details) => editBookText(kind, bookId, text.id, details)}
          setOpenForms={setOpenForms}
          close={() => setForm('closed')}
        />
      </li>
    )
  }

  if (!isOwner) return null

  const date = formatDate(text.date)
  const origin = (
    <>
      {text.page !== null && `Page ${text.page} · `}
      <time dateTime={text.date}>{date}</time>
      {text.isPublic !== undefined && (text.isPublic ? ' · Public' : ' · Private')}
    </>
  )
  return (
    <li>
      {kind === 'quotes' ? (
        <figure>
          <blockquote className="text-[1.0625rem] wrap-anywhere whitespace-pre-wrap before:content-['“'] after:content-['”']">
            {text.text}
          </blockquote>
          <figcaption className="mt-2 text-sm">{origin}</figcaption>
        </figure>
      ) : (
        <>
          <p className="text-[1.0625rem] wrap-anywhere whitespace-pre-wrap">{text.text}</p>
          <p className="mt-2 text-sm">{origin}</p>
        </>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <OnlineButton
          variant="outline"
          size="sm"
          autoFocus={form === 'closed'}
          aria-label={`Edit ${wording[kind].one} from ${date}`}
          onClick={() => setForm('open')}
        >
          Edit
        </OnlineButton>
        <DeleteButton kind={kind} bookId={bookId} text={text} onRemoved={onRemoved} />
        {text.isPublic !== undefined && <PublicButton bookId={bookId} quote={text} />}
      </div>
    </li>
  )
}

/** Shows a Quote to everyone on the shelf, or takes it back. */
export function PublicButton({ bookId, quote }: { bookId: number; quote: BookText }) {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: () => setQuotePublic(bookId, quote.id, !quote.isPublic),
    onSuccess: () => refreshTexts(queryClient, 'quotes', bookId),
  })
  const action = quote.isPublic ? 'Make private' : 'Make public'
  return (
    <>
      <OnlineButton
        variant="outline"
        size="sm"
        aria-label={`${action}: quote from ${formatDate(quote.date)}`}
        // Disabling it would take the focus away.
        aria-disabled={mutation.isPending}
        onClick={() => mutation.isPending || mutation.mutate()}
      >
        {action}
      </OnlineButton>
      {mutation.isError && (
        <p role="alert" className="problem basis-full">
          {isUnauthorized(mutation.error)
            ? 'Your session has ended. Log in again to change who sees the quote.'
            : `The quote is still ${quote.isPublic ? 'public' : 'private'}. Try again.`}
        </p>
      )}
    </>
  )
}

function DeleteButton({ kind, bookId, text, onRemoved }: Omit<ItemProps, 'isOwner' | 'setOpenForms'>) {
  const { one } = wording[kind]
  const [open, setOpen] = useState(false)
  const removed = useRef(false)
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: () => removeBookText(kind, bookId, text.id),
    onSuccess: async () => {
      removed.current = true
      await refreshTexts(queryClient, kind, bookId)
      setOpen(false)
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
        <OnlineButton variant="outline" size="sm" aria-label={`Delete ${one} from ${formatDate(text.date)}`}>
          Delete
        </OnlineButton>
      </AlertDialogTrigger>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          if (!removed.current) return
          // The button that would get the focus is gone.
          event.preventDefault()
          onRemoved()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this {one}?</AlertDialogTitle>
          <AlertDialogDescription className="line-clamp-3 wrap-anywhere">“{text.text}”</AlertDialogDescription>
          {mutation.isError && (
            <p role="alert" className="problem">
              {isUnauthorized(mutation.error)
                ? `Your session has ended. Log in again to delete the ${one}.`
                : `Deleting the ${one} failed. Try again.`}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep {one}</AlertDialogCancel>
          <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            Delete {one}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const isUnauthorized = (error: Error) => error instanceof ApiError && error.status === 401

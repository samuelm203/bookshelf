import { useEffect, useId, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ApiError, removeBookText, saveBookText, setQuotePublic, type BookText, type BookTextDetails, type BookTextKind } from '@/lib/api'
import { formatDate, today } from '@/lib/format'
import { allTextsQuery, bookTextsQuery, sessionQuery, shelfQuotesQuery, useBookTexts } from '@/lib/queries'

const wording = {
  notes: { title: 'Notes', one: 'note', empty: 'No notes on this book yet.' },
  quotes: { title: 'Quotes', one: 'quote', empty: 'No quotes from this book yet.' },
}

/** The Notes and Quotes on a Book, which only the Owner sees. */
export function NotesAndQuotes({ bookId }: { bookId: number }) {
  const session = useQuery(sessionQuery).data
  // Logging out clears the session data, and with it any open form.
  if (!session) return null
  return (
    <>
      <Section kind="notes" bookId={bookId} isOwner={session.owner} />
      <Section kind="quotes" bookId={bookId} isOwner={session.owner} />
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

type SectionProps = { kind: BookTextKind; bookId: number; isOwner: boolean }

/** When the session has ended, only open forms are left of a section, so nothing typed is lost and nothing else is shown. */
function Section({ kind, bookId, isOwner }: SectionProps) {
  const { title, one, empty } = wording[kind]
  const texts = useBookTexts(kind, bookId)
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
          <OnlineButton variant="outline" autoFocus={form === 'closed'} onClick={() => setForm('open')}>
            Add {one}
          </OnlineButton>
        )}
      </div>
      {form === 'open' && (
        <TextForm kind={kind} bookId={bookId} text={null} setOpenForms={setOpenForms} close={() => setForm('closed')} />
      )}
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
      {isOwner && texts.data?.length === 0 && form !== 'open' && <p className="mt-2">{empty}</p>}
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

type ItemProps = SectionProps & { setOpenForms: SetOpenForms; text: BookText; onRemoved: () => void }

function Item({ kind, bookId, text, isOwner, setOpenForms, onRemoved }: ItemProps) {
  const [form, setForm] = useState<FormState>('initial')
  if (form === 'open') {
    return (
      <li>
        <TextForm kind={kind} bookId={bookId} text={text} setOpenForms={setOpenForms} close={() => setForm('closed')} />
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

/** Counts the forms that are open in a section. */
type SetOpenForms = Dispatch<SetStateAction<number>>

type TextFormProps = { kind: BookTextKind; bookId: number; text: BookText | null; setOpenForms: SetOpenForms; close: () => void }

function TextForm({ kind, bookId, text, setOpenForms, close }: TextFormProps) {
  const { one } = wording[kind]
  const [entries, setEntries] = useState(() => ({
    text: text?.text ?? '',
    date: text?.date ?? today(),
    page: text?.page?.toString() ?? '',
  }))
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: (details: BookTextDetails) => saveBookText(kind, bookId, text?.id ?? null, details),
    onSuccess: async () => {
      await refreshTexts(queryClient, kind, bookId)
      close()
    },
  })
  const fieldErrors = mutation.error instanceof ApiError ? mutation.error.fieldErrors : {}

  useEffect(() => {
    setOpenForms((count) => count + 1)
    return () => setOpenForms((count) => count - 1)
  }, [setOpenForms])

  useEffect(() => {
    if (mutation.error) form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
  }, [mutation.error])

  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate({ ...entries, page: entries.page ? Number(entries.page) : null })
  }

  const field = (name: keyof typeof entries) => ({
    id: `${id}-${name}`,
    value: entries[name],
    // What is typed while saving would be lost when the form closes.
    readOnly: mutation.isPending,
    'aria-invalid': !!fieldErrors[name],
    'aria-describedby': fieldErrors[name] ? `${id}-${name}-error` : undefined,
    onChange: (event: { target: { value: string } }) => {
      setEntries({ ...entries, [name]: event.target.value })
      // An earlier error may not apply to the new entries.
      if (!mutation.isPending) mutation.reset()
    },
  })

  return (
    <form
      ref={form}
      onSubmit={submit}
      aria-label={text ? `Edit ${one}` : `Add ${one}`}
      className="surface-pale mt-4 grid gap-4 p-5 [text-shadow:none]"
    >
      <Field id={`${id}-text`} label={kind === 'quotes' ? 'Quote' : 'Note'} error={fieldErrors.text}>
        <Textarea required autoFocus className="max-h-[60svh] min-h-28" {...field('text')} />
      </Field>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field id={`${id}-date`} label="Date" error={fieldErrors.date}>
          <Input type="date" required {...field('date')} />
        </Field>
        <Field id={`${id}-page`} label="Page (optional)" error={fieldErrors.page}>
          {/* The largest number the API can read. */}
          <Input type="number" min={1} max={2147483647} step={1} {...field('page')} />
        </Field>
      </div>
      {mutation.isError && (
        <p role="alert" className="problem">
          {saveErrorMessage(mutation.error, one, text !== null)}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {text ? 'Save changes' : `Save ${one}`}
        </Button>
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="problem">
          {error}
        </p>
      )}
    </div>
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

async function refreshTexts(queryClient: QueryClient, kind: BookTextKind, bookId: number) {
  // The shelf chooses anew, as it may show a Quote that has changed.
  if (kind === 'quotes') queryClient.removeQueries({ queryKey: shelfQuotesQuery.queryKey })
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: bookTextsQuery(kind, bookId).queryKey }),
    queryClient.invalidateQueries({ queryKey: allTextsQuery.queryKey }),
  ])
}

const isUnauthorized = (error: Error) => error instanceof ApiError && error.status === 401

function saveErrorMessage(error: Error, one: string, isEdit: boolean): string {
  const status = error instanceof ApiError ? error.status : null
  if (status === 400) return 'Some details need another look.'
  if (status === 401) return 'Your session has ended. Log in again in another tab, then save.'
  if (status === 404) return isEdit ? `This ${one} no longer exists.` : 'This book is no longer on the shelf.'
  return 'Saving failed. Check your connection and try again.'
}

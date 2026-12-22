import { useEffect, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { CatalogueSearch } from '@/components/CatalogueSearch'
import { Notice, Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select'
import { ApiError, catalogueCoverUrl, saveBook, type Book, type BookDetails, type CatalogueBook, type Duplicate } from '@/lib/api'
import { commonLanguages, otherLanguages } from '@/lib/languages'
import { bookQuery, editedBookQuery, sessionQuery, shelfQuery } from '@/lib/queries'
import { BookNotice } from '@/pages/BookPage'

/** Announced books may appear next year. */
const latestYear = new Date().getFullYear() + 1

export function AddBookPage() {
  return (
    <OwnerPage>
      <AddBook />
    </OwnerPage>
  )
}

function AddBook() {
  // Each choice starts the form anew.
  const [choice, setChoice] = useState<{ number: number; book: CatalogueBook | null }>({ number: 0, book: null })
  const [isEdited, setIsEdited] = useState(false)

  function choose(book: CatalogueBook) {
    setChoice({ number: choice.number + 1, book })
    setIsEdited(false)
  }

  return (
    <div className="w-full max-w-xl">
      <h1 className="font-heading text-4xl">Add a book</h1>
      <CatalogueSearch asksFirst={isEdited} onChoose={choose} />
      <h2 className="font-heading mt-10 border-t pt-8 text-2xl">Details</h2>
      <p className="text-muted-foreground mt-1">
        {choice.book ? 'Check them against your copy, above all the pages.' : 'Fill them in by searching above, or by hand.'}
      </p>
      <BookForm key={choice.number} book={null} found={choice.book} onEdit={() => setIsEdited(true)} />
    </div>
  )
}

export function EditBookPage() {
  const { id = '' } = useParams()
  const book = useQuery(editedBookQuery(id))
  return (
    <OwnerPage>
      {book.data ? (
        <div className="w-full max-w-xl">
          <h1 className="font-heading text-4xl">Edit book</h1>
          <BookForm key={book.data.id} book={book.data} />
        </div>
      ) : (
        book.isError && <BookNotice error={book.error} retry={() => book.refetch()} />
      )}
    </OwnerPage>
  )
}

/** Sends Visitors to the shelf. The API would reject their changes anyway. */
function OwnerPage({ children }: { children: ReactNode }) {
  const session = useQuery(sessionQuery)
  // Once open, the page stays when the session ends by itself, so nothing typed is lost. Logging out clears the data.
  const [isOpen, setIsOpen] = useState(false)
  if (session.data?.owner && !isOpen) setIsOpen(true)
  if (!session.data && isOpen) setIsOpen(false)

  if (session.data && !session.data.owner && !isOpen) return <Navigate to="/" replace />
  return (
    <Page>
      {session.data
        ? children
        : session.isError && (
            <Notice title="The page could not be loaded">
              <Button variant="outline" onClick={() => session.refetch()}>
                Try again
              </Button>
            </Notice>
          )}
    </Page>
  )
}

/** What is typed into the form, before numbers are read and empty fields dropped. */
type Entries = Record<Exclude<keyof BookDetails, 'authors'>, string> & { authors: string[] }

const toEntries = (book: BookDetails | null | undefined): Entries => ({
  title: book?.title ?? '',
  authors: book?.authors.length ? book.authors : [''],
  isbn: book?.isbn ?? '',
  firstPublished: book?.firstPublished?.toString() ?? '',
  publisher: book?.publisher ?? '',
  language: book?.language ?? '',
  pageCount: book?.pageCount?.toString() ?? '',
})

const toDetails = (entries: Entries): BookDetails => ({
  ...entries,
  firstPublished: entries.firstPublished ? Number(entries.firstPublished) : null,
  pageCount: entries.pageCount ? Number(entries.pageCount) : null,
})

/** Edits a Book, or adds one, starting from what was found in a catalogue if anything was. */
function BookForm({ book, found, onEdit }: { book: Book | null; found?: CatalogueBook | null; onEdit?: () => void }) {
  const [entries, setEntries] = useState(() => toEntries(book ?? found?.details))
  const [cover, setCover] = useState(found?.cover ?? null)
  const [previewFailed, setPreviewFailed] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: (allowDuplicate: boolean) => saveBook(book?.id ?? null, toDetails(entries), { allowDuplicate, cover }),
    onSuccess: async (saved) => {
      queryClient.setQueryData(bookQuery(String(saved.id)).queryKey, saved)
      await queryClient.invalidateQueries({ queryKey: shelfQuery.queryKey })
      await navigate(`/books/${saved.id}`, { replace: true, state: { coverFailed: cover !== null && !saved.hasCover } })
    },
  })
  const error = mutation.error instanceof ApiError ? mutation.error : null
  const fieldErrors = error?.fieldErrors ?? {}
  const duplicates = error?.duplicates ?? []

  useEffect(() => {
    if (mutation.error) form.current?.querySelector<HTMLElement>('[aria-invalid=true], [data-warning]')?.focus()
  }, [mutation.error])

  function change(changes: Partial<Entries>) {
    setEntries({ ...entries, ...changes })
    onEdit?.()
    // An earlier warning or error may not apply to the new entries.
    if (!mutation.isPending) mutation.reset()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate(false)
  }

  const field = (name: keyof Omit<Entries, 'authors'>) => ({
    id: name,
    value: entries[name],
    error: fieldErrors[name],
    onChange: (event: { target: { value: string } }) => change({ [name]: event.target.value }),
  })

  return (
    <form ref={form} onSubmit={submit} className="mt-8">
      <div className="grid gap-6">
        {cover && (
          <FoundCover
            cover={cover}
            onRemove={() => setCover(null)}
            onError={() => {
              // The Owner should not save a cover unseen.
              setCover(null)
              setPreviewFailed(true)
            }}
          />
        )}
        {previewFailed && (
          <p role="alert" className="text-muted-foreground text-sm">
            The cover could not be loaded, so the book will be added without it.
          </p>
        )}
        <TextField label="Title" required autoFocus={!!found} {...field('title')} />
        <Authors authors={entries.authors} error={fieldErrors.authors} onChange={(authors) => change({ authors })} />
        <div className="grid items-start gap-6 sm:grid-cols-2">
          <TextField
            label="First published"
            hint="Negative for years BC"
            type="number"
            min={-5000}
            max={latestYear}
            step={1}
            {...field('firstPublished')}
          />
          <TextField label="Pages" type="number" min={1} max={100000} step={1} {...field('pageCount')} />
          <Field id="language" label="Language" error={fieldErrors.language}>
            <NativeSelect
              id="language"
              className="w-full"
              value={entries.language}
              onChange={(event) => change({ language: event.target.value })}
              {...describe('language', fieldErrors.language)}
            >
              <NativeSelectOption value="">Not specified</NativeSelectOption>
              <NativeSelectOptGroup label="Common">
                {commonLanguages.map(({ code, name }) => (
                  <NativeSelectOption key={code} value={code}>
                    {name}
                  </NativeSelectOption>
                ))}
              </NativeSelectOptGroup>
              <NativeSelectOptGroup label="Other">
                {otherLanguages(entries.language).map(({ code, name }) => (
                  <NativeSelectOption key={code} value={code}>
                    {name}
                  </NativeSelectOption>
                ))}
              </NativeSelectOptGroup>
            </NativeSelect>
          </Field>
          <TextField label="ISBN" {...field('isbn')} />
        </div>
        <TextField label="Publisher" {...field('publisher')} />
      </div>
      <div className="mt-8 grid gap-4">
        {duplicates.length > 0 ? (
          <DuplicateWarning duplicates={duplicates} />
        ) : (
          mutation.isError && (
            <p role="alert" className="text-destructive text-sm">
              {errorMessage(error)}
            </p>
          )
        )}
        <div className="flex gap-2">
          {duplicates.length > 0 ? (
            <Button key="anyway" type="button" onClick={() => mutation.mutate(true)}>
              {book ? 'Save anyway' : 'Add anyway'}
            </Button>
          ) : (
            <Button key="save" type="submit" disabled={mutation.isPending}>
              {book ? 'Save changes' : 'Add book'}
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to={book ? `/books/${book.id}` : '/'}>Cancel</Link>
          </Button>
        </div>
      </div>
    </form>
  )
}

/** The cover that will be saved with the Book, unless the Owner decides against it. */
function FoundCover({ cover, onRemove, onError }: { cover: string; onRemove: () => void; onError: () => void }) {
  return (
    <div className="flex items-end gap-4">
      <img
        src={catalogueCoverUrl(cover)}
        alt="Cover found for this book"
        onError={onError}
        className="bg-muted aspect-2/3 w-24 rounded-r-sm rounded-l-[2px] object-cover shadow-md shadow-foreground/20"
      />
      <Button type="button" variant="outline" onClick={onRemove}>
        Leave out cover
      </Button>
    </div>
  )
}

function DuplicateWarning({ duplicates }: { duplicates: Duplicate[] }) {
  return (
    <div role="alert" data-warning tabIndex={-1} className="bg-muted rounded-lg border p-4">
      <p className="font-medium">This book seems to be on the shelf already:</p>
      <ul className="mt-1">
        {duplicates.map(({ id, title, authors }) => (
          <li key={id} className="wrap-anywhere">
            <a href={`/books/${id}`} target="_blank" className="underline underline-offset-4">
              {title}
            </a>
            {authors.length > 0 && ` by ${authors.join(', ')}`}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Authors({ authors, error, onChange }: { authors: string[]; error?: string; onChange: (authors: string[]) => void }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm leading-none font-medium">Authors</legend>
      {authors.map((author, index) => (
        <div key={index} className="flex gap-2">
          <Input
            aria-label={`Author ${index + 1}`}
            value={author}
            onChange={(event) => onChange(authors.with(index, event.target.value))}
            {...describe('authors', error)}
          />
          {authors.length > 1 && (
            <Button
              type="button"
              variant="outline"
              aria-label={`Remove author ${index + 1}`}
              onClick={() => onChange(authors.toSpliced(index, 1))}
            >
              Remove
            </Button>
          )}
        </div>
      ))}
      <FieldError id="authors" error={error} />
      <Button type="button" variant="outline" className="justify-self-start" onClick={() => onChange([...authors, ''])}>
        Add another author
      </Button>
    </fieldset>
  )
}

type TextFieldProps = ComponentProps<typeof Input> & { id: string; label: string; hint?: string; error?: string }

function TextField({ id, label, hint, error, ...input }: TextFieldProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <Input id={id} {...input} {...describe(id, error, hint)} />
    </Field>
  )
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      )}
      <FieldError id={id} error={error} />
    </div>
  )
}

function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null
  return (
    <p id={`${id}-error`} className="text-destructive text-sm">
      {error}
    </p>
  )
}

/** Connects a field to its error or hint for screen readers. */
function describe(id: string, error?: string, hint?: string) {
  return { 'aria-invalid': !!error, 'aria-describedby': error ? `${id}-error` : hint ? `${id}-hint` : undefined }
}

function errorMessage(error: ApiError | null): string {
  if (error?.status === 400) return 'Some details need another look.'
  if (error?.status === 401) return 'Your session has ended. Log in again in another tab, then save.'
  if (error?.status === 404) return 'This book is no longer on the shelf.'
  return 'Saving failed. Check your connection and try again.'
}

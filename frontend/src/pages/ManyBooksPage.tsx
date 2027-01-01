import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { CatalogueSearch, Thumbnail } from '@/components/CatalogueSearch'
import { FinishedOnField } from '@/components/FinishedOnField'
import { OwnerPage } from '@/components/OwnerPage'
import { PageHeading } from '@/components/Page'
import { RatingInput } from '@/components/Rating'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, findDuplicates, saveEntry, type BookDetails, type CatalogueBook } from '@/lib/api'
import { addEntry, changeEntry, isSameBook, removeEntry, toEntry, useEntries, type Entry } from '@/lib/entries'
import { byHand } from '@/lib/isbn'
import { catalogueQuery, shelfQuery } from '@/lib/queries'

/** Collects one Book after another and adds them all at once. */
export function ManyBooksPage() {
  return (
    <OwnerPage>
      <ManyBooks />
    </OwnerPage>
  )
}

function ManyBooks() {
  const entries = useEntries()
  const queryClient = useQueryClient()
  const [message, setMessage] = useState('')
  const list = useRef<HTMLFormElement>(null)
  const outcome = useRef<HTMLDivElement>(null)
  const { save, saving, problem } = useSaveEntries(setMessage)
  const isEmpty = entries.length === 0

  // The list took the focus away with it.
  useEffect(() => {
    if (isEmpty && document.activeElement === document.body) outcome.current?.focus()
  }, [isEmpty])

  const focusSave = () => list.current?.querySelector<HTMLElement>('[type=submit]')?.focus()

  function choose(book: CatalogueBook) {
    const title = nameOf(book.details)
    if (entries.some((entry) => isSameBook(entry.details, book.details))) {
      setMessage(`“${title}” is on your list already.`)
      return
    }
    const entry = toEntry(book)
    addEntry(entry)
    setMessage(`“${title}” is on your list.`)
    pointOut(entry.key, book.details)
  }

  function pointOut(key: string, details: BookDetails) {
    findDuplicates(details).then(
      ([onShelf]) => onShelf && changeEntry(key, { onShelf }),
      // Saving checks it again.
      () => {},
    )
  }

  function collect(isbn: string) {
    if (entries.some(({ details }) => details.isbn === isbn)) {
      setMessage(`${isbn} is on your list already.`)
      return
    }
    const entry = toEntry(byHand(isbn))
    addEntry(entry)
    setMessage(`${isbn} is on your list.`)
    void lookUp(entry.key, isbn)
  }

  /** Fills in what the catalogues know. The ISBN stays that of the Owner's copy. */
  async function lookUp(key: string, isbn: string) {
    changeEntry(key, { lookup: 'searching' })
    try {
      const { results, incomplete } = await queryClient.fetchQuery(catalogueQuery(isbn))
      const found = results.at(0)
      if (!found) return changeEntry(key, { lookup: incomplete ? 'failed' : 'unknown' })
      const details = { ...found.details, isbn }
      changeEntry(key, { details, cover: found.cover, lookup: null })
      setMessage(`“${details.title}” is on your list.`)
      pointOut(key, details)
    } catch {
      changeEntry(key, { lookup: 'failed' })
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    // A half-typed date looks empty, which would silently turn a finished Book into Want to Read.
    const incomplete = entries.filter(({ key }) => {
      const input = list.current?.elements.namedItem(finishedId(key))
      return input instanceof HTMLInputElement && input.validity.badInput
    })
    for (const { key } of incomplete) changeEntry(key, { errors: { finishedOn: 'Enter a complete date, or leave it empty.' } })
    if (incomplete.length > 0) return
    // The fields are disabled while saving, so the focus must not stay in one.
    focusSave()
    save(entries)
  }

  return (
    <>
      <PageHeading>Add many books</PageHeading>
      <div className="max-w-3xl">
        <CatalogueSearch asksFirst={false} isRepeated onChoose={choose} onScan={collect} />
        <div ref={outcome} tabIndex={-1} data-pond="calm" className="on-water mt-7 w-max max-w-full outline-none">
          <p role="status" className="wrap-anywhere">
            {message || (isEmpty && 'Scan or search for books, and they are collected here until you save them.')}
          </p>
          {isEmpty && message && (
            <p className="mt-2">
              <Link to="/" className="inline-flex min-h-11 items-center underline decoration-2 underline-offset-4">
                Look at the shelf
              </Link>
            </p>
          )}
        </div>
        {!isEmpty && (
          <form ref={list} onSubmit={submit} noValidate data-pond="calm" className="surface-pale mt-7 p-5 sm:p-7">
            <h2 className="text-5xl">Your list</h2>
            <p className="mt-3">Books without a date or year become want to read.</p>
            <ul className="mt-4 divide-y-2 divide-current/35">
              {entries.map((entry) => (
                <EntryRow
                  key={entry.key}
                  entry={entry}
                  disabled={saving !== null}
                  onChange={(changes) => changeEntry(entry.key, { ...changes, problem: null, errors: {} })}
                  onLookUp={() => entry.details.isbn && lookUp(entry.key, entry.details.isbn)}
                  onRemove={() => {
                    removeEntry(entry.key)
                    setMessage(`“${nameOf(entry.details)}” is off your list.`)
                    focusSave()
                  }}
                />
              ))}
            </ul>
            <div className="mt-5 grid justify-items-start gap-4">
              {problem && (
                <p role="alert" className="problem">
                  {problem}
                </p>
              )}
              <Button type="submit" busy={saving !== null || entries.some(({ lookup }) => lookup === 'searching')}>
                {saving ?? (entries.length === 1 ? 'Save 1 book' : `Save ${entries.length} books`)}
              </Button>
            </div>
          </form>
        )}
      </div>
    </>
  )
}

const finishedId = (key: string) => `finished-${key}`

/** What to call a Book whose title may still be missing. */
const nameOf = ({ title, isbn }: BookDetails) => title || isbn || 'This book'

type EntryRowProps = {
  entry: Entry
  disabled: boolean
  onChange: (changes: Partial<Entry>) => void
  onLookUp: () => void
  onRemove: () => void
}

function EntryRow({ entry, disabled, onChange, onLookUp, onRemove }: EntryRowProps) {
  const { key, details, cover, finishedOn, rating, onShelf, lookup, problem, errors } = entry
  return (
    <li className="flex gap-4 py-5">
      <Thumbnail key={cover} cover={cover} />
      <div className="grid min-w-0 flex-1 gap-3">
        <div className="wrap-anywhere">
          <h3 className="text-3xl">{nameOf(details)}</h3>
          {!lookup && details.authors.length > 0 && <p className="text-sm">{details.authors.join(', ')}</p>}
          {lookup === 'searching' && <p className="text-sm">Looking it up…</p>}
        </div>
        {lookup === 'failed' && (
          <div className="grid justify-items-start gap-3">
            <p className="problem">The catalogues could not be reached.</p>
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onLookUp}>
              Look it up again
            </Button>
          </div>
        )}
        {(lookup === 'failed' || lookup === 'unknown') && (
          <ByHand entry={entry} disabled={disabled} onChange={(changes) => onChange({ details: { ...details, ...changes } })} />
        )}
        {onShelf && (
          <p className="border-l-[12px] pl-3 text-sm">
            <Link to={`/books/${onShelf.id}`} target="_blank" className="underline underline-offset-4">
              On the shelf already
            </Link>
            . {finishedOn.text ? 'This adds only another read.' : 'Nothing is saved without a date or year.'}
          </p>
        )}
        <FinishedOnField
          id={finishedId(key)}
          value={finishedOn}
          optional
          mayBeYear
          disabled={disabled}
          error={errors.finishedOn}
          onChange={(value) => onChange({ finishedOn: value })}
        />
        {finishedOn.text && (
          <RatingInput
            name={`rating-${key}`}
            context={`of ${nameOf(details)}`}
            rating={rating}
            disabled={disabled}
            onChange={(value) => onChange({ rating: value })}
          />
        )}
        {problem && (
          <p role="alert" className="problem">
            {problem}
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="justify-self-start"
          disabled={disabled}
          aria-label={`Remove ${nameOf(details)} from the list`}
          onClick={onRemove}
        >
          Remove
        </Button>
      </div>
    </li>
  )
}

type ByHandProps = { entry: Entry; disabled: boolean; onChange: (changes: Partial<BookDetails>) => void }

/** Title and author of a Book that no catalogue knows. */
function ByHand({ entry: { key, details, lookup, errors }, disabled, onChange }: ByHandProps) {
  return (
    <>
      {lookup === 'unknown' && <p className="text-sm">No catalogue knows this ISBN, so enter the book by hand.</p>}
      <div className="grid gap-2">
        <Label htmlFor={`title-${key}`}>Title</Label>
        <Input
          id={`title-${key}`}
          required
          value={details.title}
          disabled={disabled}
          onChange={(event) => onChange({ title: event.target.value })}
          aria-invalid={!!errors.title}
          aria-describedby={errors.title ? `title-${key}-error` : undefined}
        />
        {errors.title && (
          <p id={`title-${key}-error`} role="alert" className="problem">
            {errors.title}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`author-${key}`}>Author (optional)</Label>
        <Input
          id={`author-${key}`}
          value={details.authors[0] ?? ''}
          disabled={disabled}
          onChange={(event) => onChange({ authors: [event.target.value] })}
        />
      </div>
    </>
  )
}

/** Saves entries one after another. What was saved leaves the list, and the rest stays with what went wrong. */
function useSaveEntries(report: (message: string) => void) {
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: async (entries: Entry[]) => {
      let done = 0
      let saved = 0
      let withoutCover = 0
      report('')
      try {
        for (const [index, entry] of entries.entries()) {
          setSaving(`Saving ${index + 1} of ${entries.length}`)
          try {
            const { hasCover } = await saveOne(entry)
            if (entry.cover && !hasCover && !entry.onShelf) withoutCover++
            if (!entry.onShelf || entry.finishedOn.text) saved++
            done++
            removeEntry(entry.key)
          } catch (error) {
            // Without a session or a connection, the others would fail as well.
            if (!(error instanceof ApiError) || error.status === 401) throw error
            changeEntry(entry.key, whatWentWrong(error))
          }
        }
      } finally {
        setSaving(null)
        if (done > 0) {
          report(savedMessage(saved, withoutCover))
          void queryClient.invalidateQueries({ queryKey: shelfQuery.queryKey })
          void queryClient.invalidateQueries({ queryKey: ['book'] })
        }
      }
      if (done < entries.length) throw new Error('Some entries are left.')
    },
  })
  return {
    save: (entries: Entry[]) => !mutation.isPending && mutation.mutate(entries),
    /** What to say while it is saving. */
    saving,
    problem: mutation.isError ? generalProblem(mutation.error) : null,
  }
}

const saveOne = ({ key, details, cover, finishedOn: { text }, rating, onShelf }: Entry) =>
  saveEntry({ bookId: onShelf?.id ?? null, details, cover, finishedOn: text || null, rating: text ? rating : null }, key)

function savedMessage(saved: number, withoutCover: number): string {
  if (saved === 0) return 'There was nothing new to save.'
  const books = saved === 1 ? '1 book is saved.' : `${saved} books are saved.`
  if (withoutCover === 0) return books
  return `${books} ${withoutCover === 1 ? '1 cover' : `${withoutCover} covers`} could not be fetched.`
}

function whatWentWrong(error: ApiError): Partial<Entry> {
  const { status, fieldErrors, duplicates } = error
  if (status === 409) return { onShelf: duplicates[0], problem: 'This is on the shelf already. Save again to add only the read.' }
  if (status === 404) return { onShelf: null, problem: 'This is no longer on the shelf. Save again to add it anew.' }
  if (status === 400) {
    const { finishedOn, title, ...others } = fieldErrors
    return { errors: { finishedOn, title }, problem: Object.values(others)[0] ?? null }
  }
  return { problem: 'Saving failed. Try again.' }
}

function generalProblem(error: Error): string {
  if (error instanceof ApiError) return 'Your session has ended. Log in again in another tab, then save.'
  if (error instanceof TypeError) return 'Saving failed. Check your connection and try again.'
  return 'Some books could not be saved. They are still on your list.'
}

import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { CatalogueSearch, Thumbnail } from '@/components/CatalogueSearch'
import { FinishedOnField } from '@/components/FinishedOnField'
import { OwnerPage } from '@/components/OwnerPage'
import { PageHeading } from '@/components/Page'
import { RatingInput } from '@/components/Rating'
import { Button } from '@/components/ui/button'
import { ApiError, findDuplicates, saveEntry, type CatalogueBook } from '@/lib/api'
import { isSameBook, toEntry, useEntries, type Entry } from '@/lib/entries'
import { shelfQuery } from '@/lib/queries'

/** Collects one Book after another and adds them all at once. */
export function ManyBooksPage() {
  return (
    <OwnerPage>
      <ManyBooks />
    </OwnerPage>
  )
}

function ManyBooks() {
  const { entries, add, change, remove } = useEntries()
  const [message, setMessage] = useState('')
  const list = useRef<HTMLFormElement>(null)
  const { save, saving, problem } = useSaveEntries(change, remove, setMessage)

  function choose(book: CatalogueBook) {
    const { title } = book.details
    if (entries.some((entry) => isSameBook(entry.details, book.details))) {
      setMessage(`“${title}” is on your list already.`)
      return
    }
    const entry = toEntry(book)
    add(entry)
    setMessage(`“${title}” is on your list.`)
    findDuplicates(book.details).then(
      ([onShelf]) => onShelf && change(entry.key, { onShelf }),
      // Saving checks it again.
      () => {},
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    // A half-typed date looks empty, which would silently turn a finished Book into Want to Read.
    const incomplete = entries.filter(({ key }) => {
      const input = list.current?.elements.namedItem(finishedId(key))
      return input instanceof HTMLInputElement && input.validity.badInput
    })
    for (const { key } of incomplete) change(key, { errors: { finishedOn: 'Enter a complete date, or leave it empty.' } })
    if (incomplete.length === 0) save(entries)
  }

  return (
    <>
      <PageHeading>Add many books</PageHeading>
      <div className="max-w-3xl">
        <CatalogueSearch asksFirst={false} isRepeated onChoose={choose} />
        <div data-pond="calm" className="on-water mt-7 w-max max-w-full">
          <p role="status" className="wrap-anywhere">
            {message || (entries.length === 0 && 'Search for books, and they are collected here until you save them.')}
          </p>
          {entries.length === 0 && message && (
            <p className="mt-2">
              <Link to="/" className="inline-flex min-h-11 items-center underline decoration-2 underline-offset-4">
                Look at the shelf
              </Link>
            </p>
          )}
        </div>
        {entries.length > 0 && (
          <form ref={list} onSubmit={submit} noValidate data-pond="calm" className="surface-pale mt-7 p-5 sm:p-7">
            <h2 className="text-5xl">Your list</h2>
            <p className="mt-3">Books without a date or year become want to read.</p>
            <ul className="mt-4 divide-y-2 divide-current/35">
              {entries.map((entry) => (
                <EntryRow
                  key={entry.key}
                  entry={entry}
                  disabled={saving !== null}
                  onChange={(changes) => change(entry.key, { ...changes, problem: null, errors: {} })}
                  onRemove={() => {
                    remove(entry.key)
                    setMessage(`“${entry.details.title}” is off your list.`)
                    list.current?.querySelector<HTMLElement>('[type=submit]')?.focus()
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
              <Button type="submit" disabled={saving !== null}>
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

type EntryRowProps = { entry: Entry; disabled: boolean; onChange: (changes: Partial<Entry>) => void; onRemove: () => void }

function EntryRow({ entry, disabled, onChange, onRemove }: EntryRowProps) {
  const { key, details, cover, finishedOn, rating, onShelf, problem, errors } = entry
  return (
    <li className="flex gap-4 py-5">
      <Thumbnail key={cover} cover={cover} />
      <div className="grid min-w-0 flex-1 gap-3">
        <div className="wrap-anywhere">
          <h3 className="text-3xl">{details.title}</h3>
          {details.authors.length > 0 && <p className="text-sm">{details.authors.join(', ')}</p>}
        </div>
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
            context={`of ${details.title}`}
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
          aria-label={`Remove ${details.title} from the list`}
          onClick={onRemove}
        >
          Remove
        </Button>
      </div>
    </li>
  )
}

/** Saves entries one after another. What was saved leaves the list, and the rest stays with what went wrong. */
function useSaveEntries(
  change: (key: string, changes: Partial<Entry>) => void,
  remove: (key: string) => void,
  report: (message: string) => void,
) {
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
            remove(entry.key)
          } catch (error) {
            // Without a session or a connection, the others would fail as well.
            if (!(error instanceof ApiError) || error.status === 401) throw error
            change(entry.key, whatWentWrong(error))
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

const saveOne = ({ details, cover, finishedOn: { text }, rating, onShelf }: Entry) =>
  saveEntry({ bookId: onShelf?.id ?? null, details, cover, finishedOn: text || null, rating: text ? rating : null })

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
    const { finishedOn, ...others } = fieldErrors
    return { errors: { finishedOn }, problem: Object.values(others)[0] ?? null }
  }
  return { problem: 'Saving failed. Try again.' }
}

function generalProblem(error: Error): string {
  if (error instanceof ApiError) return 'Your session has ended. Log in again in another tab, then save.'
  if (error instanceof TypeError) return 'Saving failed. Check your connection and try again.'
  return 'Some books could not be saved. They are still on your list.'
}

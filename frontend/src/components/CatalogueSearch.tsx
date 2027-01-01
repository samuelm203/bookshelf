import { useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Scanner } from '@/components/Scanner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, catalogueCoverUrl, type CatalogueBook, type CatalogueResults } from '@/lib/api'
import { formatYear } from '@/lib/format'
import { byHand, looksLikeIsbn } from '@/lib/isbn'
import { languageName } from '@/lib/languages'
import { catalogueQuery } from '@/lib/queries'

/** How many results are shown at once. */
const PAGE = 10

type SearchProps = {
  /** Whether choosing a Book would replace something the Owner has entered. */
  asksFirst: boolean
  onChoose: (book: CatalogueBook) => void
  /** Whether the Owner goes on to search for the next Book after choosing one. */
  isRepeated?: boolean
  /** Takes the ISBN of each Book that is scanned while the camera stays open. Otherwise the first one is searched for. */
  onScan?: (isbn: string) => void
}

/** Finds Books in the catalogues by title, author or ISBN, so that the Owner need not type their details. */
export function CatalogueSearch({ asksFirst, onChoose, isRepeated = false, onScan }: SearchProps) {
  const [text, setText] = useState('')
  const [searched, setSearched] = useState('')
  const search = useQuery(catalogueQuery(searched))
  const [shown, setShown] = useState(PAGE)
  const list = useRef<HTMLUListElement>(null)
  const [isScanning, setIsScanning] = useState(false)
  const scanButton = useRef<HTMLButtonElement>(null)
  // The Book waiting for the Owner's consent stays while the dialog fades out.
  const [wanted, setWanted] = useState<CatalogueBook | null>(null)
  const [isAsking, setIsAsking] = useState(false)
  const chosenResult = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    const next = text.trim()
    if (next === searched && search.isError) search.refetch()
    setSearched(next)
    setShown(PAGE)
  }

  function searchFor(isbn: string) {
    setIsScanning(false)
    scanButton.current?.focus()
    setText(isbn)
    setSearched(isbn)
    setShown(PAGE)
  }

  function showMore() {
    // The button may be gone afterwards, so the focus moves on to the first new result.
    flushSync(() => setShown(shown + PAGE))
    list.current?.children[shown]?.querySelector('button')?.focus()
  }

  function choose(book: CatalogueBook, result: HTMLElement) {
    if (!asksFirst) return take(book)
    chosenResult.current = result
    setWanted(book)
    setIsAsking(true)
  }

  function take(book: CatalogueBook) {
    setIsAsking(false)
    setSearched('')
    if (isRepeated) {
      setText('')
      input.current?.focus()
    }
    onChoose(book)
  }

  return (
    <section aria-label="Search the catalogues" data-pond="calm" className="surface-soft mt-10 p-5 sm:p-7">
      <form role="search" onSubmit={submit} className="grid grid-cols-1 gap-2">
        <Label htmlFor="catalogue-search">Title, author or ISBN</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            ref={input}
            id="catalogue-search"
            type="search"
            required
            autoFocus
            maxLength={200}
            className="w-auto flex-[1_1_7rem]"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" busy={search.isFetching}>
            Search
          </Button>
        </div>
        <Button
          ref={scanButton}
          type="button"
          variant="outline"
          className="mt-2 justify-self-start"
          aria-expanded={isScanning}
          onClick={() => setIsScanning(!isScanning)}
        >
          {onScan ? 'Scan barcodes' : 'Scan barcode'}
        </Button>
      </form>
      {isScanning && (
        <Scanner
          onScan={onScan ?? searchFor}
          onClose={() => {
            setIsScanning(false)
            scanButton.current?.focus()
          }}
          onType={() => {
            setIsScanning(false)
            input.current?.focus()
          }}
        />
      )}
      <div role="status" className="mt-4 empty:hidden">
        {search.isFetching && <p>Searching…</p>}
        {!search.isFetching && search.data && <Outcome results={search.data} isRepeated={isRepeated} />}
        {!search.isFetching && search.error && <p className="problem">{searchErrorMessage(search.error)}</p>}
      </div>
      {!search.isFetching && search.data && search.data.results.length > 0 && (
        <ul ref={list} className="mt-2 divide-y-2 divide-current/35">
          {search.data.results.slice(0, shown).map((book, index) => (
            <li key={index}>
              <Result book={book} onChoose={(result) => choose(book, result)} />
            </li>
          ))}
        </ul>
      )}
      {!search.isFetching && search.data && search.data.results.length > shown && (
        <Button type="button" variant="outline" className="mt-4" onClick={showMore}>
          Show more
        </Button>
      )}
      {!search.isFetching && search.data?.results.length === 0 && looksLikeIsbn(searched) && (
        <Button
          type="button"
          variant="outline"
          className="mt-4"
          onClick={(event) => choose(byHand(searched), event.currentTarget)}
        >
          Enter it by hand with this ISBN
        </Button>
      )}
      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The results are gone once one was taken.
            const result = chosenResult.current
            const next = result?.isConnected ? result : document.getElementById('title')
            next?.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Replace what you entered?</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              {wanted?.details.title ? `The details of “${wanted.details.title}” take` : 'The ISBN takes'} the place of everything
              in the form.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my entries</AlertDialogCancel>
            <Button onClick={() => wanted && take(wanted)}>Replace</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

function Outcome({ results: { results, source, incomplete }, isRepeated }: { results: CatalogueResults; isRepeated: boolean }) {
  if (results.length > 0) {
    return (
      <p>
        From {source}. {isRepeated ? 'Choose a book to put it on your list.' : 'Choose a book to fill in its details.'}
        {incomplete && ' One of the catalogues could not be reached, so there may be more.'}
      </p>
    )
  }
  if (isRepeated) {
    return (
      <p>
        {incomplete ? 'Nothing found, but one of the catalogues could not be reached.' : 'Nothing found.'} Try other words, or{' '}
        <Link to="/books/new" className="underline underline-offset-4">
          add the book by hand
        </Link>
        .
      </p>
    )
  }
  if (incomplete)
    return <p>Nothing found, but one of the catalogues could not be reached. Try again later, or enter the details below.</p>
  return <p>Nothing found. Try other words, or enter the details below.</p>
}

function searchErrorMessage(error: Error): string {
  const status = error instanceof ApiError ? error.status : null
  if (error instanceof ApiError && error.fieldErrors.q) return error.fieldErrors.q
  if (status === 401) return 'Your session has ended. Log in again in another tab, then search.'
  if (status === 503) return 'The catalogues cannot be reached right now. You can still enter a book by hand.'
  return 'Searching failed. Check your connection and try again, or enter the book by hand.'
}

function Result({ book: { details, cover }, onChoose }: { book: CatalogueBook; onChoose: (result: HTMLElement) => void }) {
  const facts = [
    details.firstPublished && `First published ${formatYear(details.firstPublished)}`,
    details.publisher,
    details.language && languageName(details.language),
    details.pageCount && `${details.pageCount} pages`,
  ].filter(Boolean)
  return (
    <button type="button" onClick={(event) => onChoose(event.currentTarget)} className="group flex w-full gap-4 py-3 text-left">
      <Thumbnail key={cover} cover={cover} />
      <span className="min-w-0 wrap-anywhere">
        <span className="font-heading block text-2xl leading-none font-bold group-hover:underline">{details.title}</span>
        {details.authors.length > 0 && <span className="block text-sm">{details.authors.join(', ')}</span>}
        {facts.length > 0 && <span className="block text-sm">{facts.join(' · ')}</span>}
      </span>
    </button>
  )
}

export function Thumbnail({ cover }: { cover: string | null }) {
  const [isBroken, setIsBroken] = useState(false)
  const className = 'bg-current/20 aspect-2/3 w-14 shrink-0 self-start'
  if (!cover || isBroken) return <span aria-hidden className={className} />
  return (
    <img
      src={catalogueCoverUrl(cover)}
      alt=""
      loading="lazy"
      onError={() => setIsBroken(true)}
      className={`${className} object-cover`}
    />
  )
}

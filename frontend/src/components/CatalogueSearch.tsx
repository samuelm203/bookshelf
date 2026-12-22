import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, catalogueCoverUrl, type CatalogueBook, type CatalogueResults } from '@/lib/api'
import { formatYear } from '@/lib/format'
import { languageName } from '@/lib/languages'
import { catalogueQuery } from '@/lib/queries'

/** Finds Books in the catalogues by title or ISBN, so that the Owner need not type their details. */
export function CatalogueSearch({ onChoose }: { onChoose: (book: CatalogueBook) => void }) {
  const [text, setText] = useState('')
  const [searched, setSearched] = useState('')
  const search = useQuery(catalogueQuery(searched))

  function submit(event: FormEvent) {
    event.preventDefault()
    const wanted = text.trim()
    if (wanted === searched && search.isError) search.refetch()
    setSearched(wanted)
  }

  function choose(book: CatalogueBook) {
    setSearched('')
    onChoose(book)
  }

  return (
    <section aria-label="Search the catalogues" className="mt-8">
      <form role="search" onSubmit={submit} className="grid gap-2">
        <Label htmlFor="catalogue-search">Title or ISBN</Label>
        <div className="flex gap-2">
          <Input
            id="catalogue-search"
            type="search"
            required
            autoFocus
            maxLength={200}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" disabled={search.isFetching}>
            Search
          </Button>
        </div>
      </form>
      <div role="status" className="text-muted-foreground mt-4 empty:hidden">
        {search.isFetching && <p>Searching…</p>}
        {!search.isFetching && search.data && <Outcome results={search.data} />}
        {!search.isFetching && search.error && <p className="text-destructive">{searchErrorMessage(search.error)}</p>}
      </div>
      {!search.isFetching && search.data && search.data.results.length > 0 && (
        <ul className="mt-2 divide-y border-y">
          {search.data.results.map((book, index) => (
            <li key={index}>
              <Result book={book} onChoose={() => choose(book)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Outcome({ results: { results, source, incomplete } }: { results: CatalogueResults }) {
  if (results.length > 0) return <p>From {source}. Choose a book to fill in its details.</p>
  if (incomplete) return <p>Nothing found, but one of the catalogues could not be reached. Try again later, or enter the details below.</p>
  return <p>Nothing found. Try other words, or enter the details below.</p>
}

function searchErrorMessage(error: Error): string {
  const status = error instanceof ApiError ? error.status : null
  if (status === 401) return 'Your session has ended. Log in again in another tab, then search.'
  if (status === 503) return 'The catalogues cannot be reached right now. You can still enter the details below.'
  return 'Searching failed. Check your connection and try again, or enter the details below.'
}

function Result({ book: { details, cover }, onChoose }: { book: CatalogueBook; onChoose: () => void }) {
  const facts = [
    details.firstPublished && `First published ${formatYear(details.firstPublished)}`,
    details.publisher,
    details.language && languageName(details.language),
    details.pageCount && `${details.pageCount} pages`,
  ].filter(Boolean)
  return (
    <button type="button" onClick={onChoose} className="hover:bg-muted flex w-full gap-4 px-2 py-3 text-left">
      <Thumbnail cover={cover} />
      <span className="min-w-0 wrap-anywhere">
        <span className="font-heading block text-lg leading-snug">{details.title}</span>
        {details.authors.length > 0 && <span className="block text-sm">{details.authors.join(', ')}</span>}
        {facts.length > 0 && <span className="text-muted-foreground block text-sm">{facts.join(' · ')}</span>}
      </span>
    </button>
  )
}

function Thumbnail({ cover }: { cover: string | null }) {
  const [isBroken, setIsBroken] = useState(false)
  const className = 'bg-muted aspect-2/3 w-12 shrink-0 self-start rounded-[2px]'
  if (!cover || isBroken) return <span aria-hidden className={className} />
  return <img src={catalogueCoverUrl(cover)} alt="" loading="lazy" onError={() => setIsBroken(true)} className={`${className} object-cover`} />
}

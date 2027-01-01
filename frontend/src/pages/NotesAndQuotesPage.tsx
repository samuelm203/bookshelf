import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { LongText } from '@/components/LongText'
import { PublicButton } from '@/components/NotesAndQuotes'
import { Notice, Page, PageHeading } from '@/components/Page'
import { Button } from '@/components/ui/button'
import type { TextOfBook } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { allTextsQuery, isUnauthorized, sessionQuery } from '@/lib/queries'

export function NotesAndQuotesPage() {
  const session = useQuery(sessionQuery)
  const isOwner = session.data?.owner ?? false
  const texts = useQuery({ ...allTextsQuery, enabled: isOwner })
  const loggedOut = session.data?.owner === false || isUnauthorized(texts.error)

  return (
    <Page>
      {loggedOut ? (
        <Notice title="Only the owner sees notes and quotes">
          <Button asChild variant="outline">
            <Link to="/login">Log in</Link>
          </Button>
        </Notice>
      ) : texts.data ? (
        <Texts texts={texts.data} />
      ) : texts.isError || session.isError ? (
        <Notice title="The notes and quotes could not be loaded">
          <Button variant="outline" onClick={() => (session.isError ? session.refetch() : texts.refetch())}>
            Try again
          </Button>
        </Notice>
      ) : null}
    </Page>
  )
}

function Texts({ texts }: { texts: TextOfBook[] }) {
  const quotes = texts.filter(({ kind }) => kind === 'quotes')
  return (
    <>
      <PageHeading title="Notes & quotes" />
      {texts.length === 0 ? (
        <div data-block className="surface-pale block-space">
          <p>Nothing yet. Notes and quotes are added on the page of their book.</p>
        </div>
      ) : (
        <>
          {quotes.length > 0 && <RandomQuote quotes={quotes} />}
          <section aria-label="All notes and quotes" data-block className="surface-pale block-space">
            <ul className="grid max-w-prose gap-12">
              {texts.map((text) => (
                <Item key={`${text.kind}-${text.id}`} text={text} />
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  )
}

const oneOf = (quotes: TextOfBook[]) => quotes[Math.floor(Math.random() * quotes.length)]

function RandomQuote({ quotes }: { quotes: TextOfBook[] }) {
  const [chosenId, setChosenId] = useState(() => oneOf(quotes).id)
  // The chosen one may have been deleted since.
  const quote = quotes.find(({ id }) => id === chosenId) ?? quotes[0]
  const others = quotes.filter(({ id }) => id !== quote.id)
  return (
    <section
      aria-label="A quote at random"
      data-block
      className="surface-soft block-space grid justify-items-start gap-6"
    >
      <figure aria-live="polite" className="grid max-w-4xl justify-items-start gap-4">
        {/* The key closes a long Quote again when the next one comes. */}
        <LongText
          key={quote.id}
          text={quote.text}
          isQuote
          className="lead-text"
        />
        <figcaption className="wrap-anywhere">
          <BookLink text={quote} />
          {quote.authors.length > 0 && <span className="mt-1 block text-sm">{quote.authors.join(', ')}</span>}
        </figcaption>
      </figure>
      {others.length > 0 && (
        <Button variant="outline" onClick={() => setChosenId(oneOf(others).id)}>
          Another one
        </Button>
      )}
    </section>
  )
}

function Item({ text }: { text: TextOfBook }) {
  const isQuote = text.kind === 'quotes'
  const Frame = isQuote ? 'figure' : 'div'
  const Origin = isQuote ? 'figcaption' : 'p'
  return (
    <li>
      <Frame className="grid justify-items-start gap-2">
        <LongText text={text.text} isQuote={isQuote} className="text-[1.0625rem]" />
        <Origin className="text-sm wrap-anywhere">
          <BookLink text={text} />
          {text.page !== null && ` · Page ${text.page}`}
          {' · '}
          <time dateTime={text.date}>{formatDate(text.date)}</time>
          {text.isPublic !== undefined && (text.isPublic ? ' · Public' : ' · Private')}
        </Origin>
      </Frame>
      {isQuote && (
        <div className="mt-3 flex flex-wrap gap-2">
          <PublicButton bookId={text.bookId} quote={text} />
        </div>
      )}
    </li>
  )
}

const BookLink = ({ text }: { text: TextOfBook }) => (
  <Link to={`/books/${text.bookId}`} className="underline decoration-2 underline-offset-4 hover:decoration-4">
    {text.title}
  </Link>
)

import { useSyncExternalStore } from 'react'
import { cn } from 'cn'
import { Pond } from '@/components/Pond'
import type { Draft, Quote } from './data'
import { CoverArt, Opener, QuoteText, Reading, Title, type ShelfProps } from './shared'

/** First column, columns wide, and how far down it starts in percent of the page's width. */
type Place = [from: number, span: number, down: number]

/** The sizes of the collage, but with water around them. Of twelve columns, or six on phones. */
const WIDE: Place[][] = [
  [[1, 4, 0], [6, 2, 9], [10, 3, 3]],
  [[2, 2, 4], [5, 3, 0], [10, 2, 8]],
  [[1, 3, 6], [6, 4, 0], [11, 2, 5]],
  [[2, 3, 0], [7, 2, 7], [9, 4, 2]],
]
const NARROW: Place[][] = [
  [[1, 3, 0], [5, 2, 22]],
  [[1, 2, 12], [3, 4, 0]],
  [[1, 4, 0], [5, 2, 30]],
  [[2, 2, 0], [4, 3, 14]],
]
type Item = { place: Place; book?: Draft; quote?: Quote }

function arrange(books: Draft[], quotes: Quote[], isNarrow: boolean): Item[][] {
  const patterns = isNarrow ? NARROW : WIDE
  const every = Math.ceil(books.length / (quotes.length + 1))
  const waiting = [...books]
  const rows: Item[][] = []
  let placed = 0
  let nextQuote = 0
  while (waiting.length) {
    if (nextQuote < quotes.length && placed >= every * (nextQuote + 1)) {
      const quote = quotes[nextQuote]
      const isLeft = nextQuote++ % 2 === 0
      if (isNarrow) rows.push([{ quote, place: [1, 6, 0] }])
      else {
        rows.push([
          { quote, place: isLeft ? [1, 7, 5] : [6, 7, 5] },
          { book: waiting.shift(), place: isLeft ? [9, 3, 0] : [2, 3, 0] },
        ])
        placed++
      }
      continue
    }
    const pattern = patterns[rows.length % patterns.length]
    const group = waiting.splice(0, pattern.length)
    placed += group.length
    // What is being read takes the largest place of its row.
    const largest = pattern.reduce((most, [, span], at) => (span > pattern[most][1] ? at : most), 0)
    const at = group.findIndex(({ status }) => status === 'reading')
    if (at >= 0 && largest < group.length) [group[at], group[largest]] = [group[largest], group[at]]
    rows.push(group.map((book, index) => ({ book, place: pattern[index] })))
  }
  return rows
}

const narrow = matchMedia('(max-width: 759px)')
const watch = (callback: () => void) => {
  narrow.addEventListener('change', callback)
  return () => narrow.removeEventListener('change', callback)
}

export function Scattered({ books, quotes, isOwner, moving, open }: ShelfProps) {
  const isNarrow = useSyncExternalStore(watch, () => narrow.matches)
  return (
    <Pond>
      <Title isOwner={isOwner} />
      <div className="mt-[clamp(3.5rem,7vw,7rem)] grid gap-y-[clamp(3.5rem,7vw,8rem)]">
        {arrange(books, quotes, isNarrow).map((row, index) => (
          <div key={index} className={cn('grid items-start gap-x-[clamp(0.75rem,2vw,2.5rem)]', isNarrow ? 'grid-cols-6' : 'grid-cols-12')}>
            {row.map(({ book, quote, place: [from, span, down] }) => (
              <div key={book?.id ?? 'quote'} className="min-w-0" style={{ gridColumn: `${from} / span ${span}`, gridRow: 1, marginTop: `${down}vw` }}>
                {quote && (
                  <div data-pond="calm" className="on-water w-fit max-w-full">
                    <QuoteText quote={quote} className="text-[clamp(2.3rem,4.6vw,5.5rem)]" />
                  </div>
                )}
                {book && (
                  <div data-pond="name">
                    <Opener book={book} isOwner={isOwner} open={open} className="w-full">
                      <div data-pond="raft" className="will-change-transform">
                        <CoverArt book={book} moving={moving === book.id} />
                      </div>
                      <div className="surface-deep mt-5 -ml-2 w-fit max-w-[calc(100%+0.5rem)] px-2 py-1.5">
                        {book.status === 'reading' && <Reading className="mb-2" />}
                        <h2 className={cn('leading-[0.95] wrap-anywhere', span > 2 ? 'text-[clamp(1.7rem,2.6vw,2.8rem)]' : 'text-[clamp(1.35rem,1.9vw,2rem)]')}>{book.title}</h2>
                        <p className="mt-1 text-xs">{book.author}</p>
                      </div>
                    </Opener>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </Pond>
  )
}

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Pond } from '@/components/Pond'
import type { Draft, Quote } from './data'
import { CoverArt, Opener, QuoteText, Reading, Title, middleOf, type ShelfProps } from './shared'

type Item = { width: number; book?: Draft; quote?: Quote }
const thickness = (book: Draft) => Math.round(Math.min(68, Math.max(34, 26 + book.pages / 13)))
const tallness = (book: Draft) => 208 + ((book.id * 37) % 58)
const FACE = 164

function fill(books: Draft[], quotes: Quote[], width: number): Item[][] {
  const every = Math.ceil(books.length / (quotes.length + 1))
  const items: Item[] = books.flatMap((book, at) => {
    const quote = (at + 1) % every === 0 ? quotes[(at + 1) / every - 1] : undefined
    return [{ book, width: book.status === 'reading' ? FACE + 20 : thickness(book) + 3 }, ...(quote ? [{ quote, width: Math.min(width, 268) }] : [])]
  })
  const rows: Item[][] = [[]]
  let left = width
  for (const item of items) {
    if (item.width > left && rows.at(-1)!.length) {
      rows.push([])
      left = width
    }
    rows.at(-1)!.push(item)
    left -= item.width
  }
  return rows
}

export function Spines({ books, quotes, isOwner, moving, last, open }: ShelfProps) {
  const area = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [pulled, setPulled] = useState(last)
  useLayoutEffect(() => {
    const size = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    size.observe(area.current!)
    return () => size.disconnect()
  }, [])
  const inner = width - 32
  const rows = useMemo(() => (width ? fill(books, quotes, inner) : []), [books, quotes, width, inner])

  return (
    <Pond>
      <Title isOwner={isOwner} />
      <div ref={area} className="mx-auto mt-20 grid max-w-[1240px] gap-20" onKeyDown={(event) => event.key === 'Escape' && setPulled(undefined)}>
        {rows.map((row, index) => {
          let x = 0
          return (
            <div key={index} data-pond="name" className="relative">
              <div className="flex h-[17rem] items-end gap-[3px] px-4">
                {row.map(({ book, quote, width: wide }) => {
                  const from = x
                  x += wide
                  if (quote)
                    return (
                      <div key="quote" className="surface-pale mx-3 mb-0 max-h-[17rem] -rotate-1 overflow-auto p-4 shadow-[0.4rem_0.4rem_0_rgb(0_0_0/0.35)]" style={{ width: wide - 28 }}>
                        <QuoteText quote={quote} className="text-[1.5rem]" />
                      </div>
                    )
                  if (!book) return null
                  if (book.status === 'reading')
                    return (
                      <div key={book.id} className="relative mx-2 shrink-0" style={{ width: FACE }}>
                        <Reading className="absolute -top-9 left-0 whitespace-nowrap" />
                        <Opener book={book} isOwner={isOwner} open={open} className="w-full">
                          <CoverArt book={book} moving={moving === book.id} className="shadow-[0.4rem_0_0_rgb(0_0_0/0.35)]" />
                        </Opener>
                      </div>
                    )
                  const isPulled = pulled === book.id
                  return (
                    <div key={book.id} className="shrink-0">
                      <button
                        type="button"
                        aria-expanded={isPulled}
                        aria-label={`${book.title}, ${book.author}`}
                        onClick={() => setPulled(isPulled ? undefined : book.id)}
                        className="spine flex items-center justify-between gap-2 overflow-hidden py-3 [text-shadow:none] [writing-mode:vertical-rl]"
                        style={{ width: thickness(book), height: tallness(book), background: book.back, color: book.ink, boxShadow: 'inset 5px 0 0 rgb(255 255 255 / .14), inset -5px 0 0 rgb(0 0 0 / .28)', borderBlock: `7px solid color-mix(in srgb, ${book.back}, ${book.ink} 28%)` }}
                      >
                        <span className="font-heading truncate leading-none font-bold" style={{ fontSize: book.title.length > 20 ? 20 : 25 }}>{book.title}</span>
                        {book.title.length < 17 && <span className="shrink-0 text-[0.65rem] leading-none">{book.author.split(' ').at(-1)}</span>}
                      </button>
                      {isPulled && (
                        <div className="pulled surface-pale absolute bottom-0 z-20 w-52 p-3 shadow-[0.5rem_0.75rem_0_rgb(0_0_0/0.45)]" style={{ left: Math.max(0, Math.min(width - 208, from + 16 + wide / 2 - 104)) }}>
                          <button type="button" aria-label="Put back" onClick={() => setPulled(undefined)} className="block w-full">
                            <CoverArt book={book} moving={moving === book.id} className="shadow-none" />
                          </button>
                          <h2 className="mt-3 text-2xl wrap-anywhere">{book.title}</h2>
                          <p className="text-sm">{book.author}</p>
                          {isOwner && (
                            <Button size="sm" className="mt-3 w-full" onClick={(event) => open(book, middleOf(event.currentTarget.parentElement!))}>
                              Open
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <div aria-hidden className="bg-soft h-4 shadow-[inset_0_-5px_0_rgb(0_0_0/0.22),0_1rem_0_rgb(0_0_0/0.3)]" />
            </div>
          )
        })}
      </div>
    </Pond>
  )
}

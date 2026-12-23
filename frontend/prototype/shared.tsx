import type { CSSProperties } from 'react'
import { useState } from 'react'
import { cn } from 'cn'
import { PixelStar } from '@/components/PixelStar'
import type { Draft, Quote } from './data'

export interface ShelfProps {
  books: Draft[]
  quotes: Quote[]
  isOwner: boolean
  /** The Book whose cover grows into the Book page, or comes back from it. */
  moving?: number
  last?: number
  open: (book: Draft, at: { x: number; y: number }) => void
}

const fit = (title: string) => Math.min(22, Math.max(9, 170 / Math.max(...title.split(/[\s-]+/).map((word) => word.length))))

export function CoverArt({ book, moving, className, style }: { book: Draft; moving?: boolean; className?: string; style?: CSSProperties }) {
  const own = { ...style, viewTransitionName: moving ? 'cover' : undefined }
  const frame = cn('block aspect-2/3 w-full shadow-[0.5rem_0.75rem_0_rgb(0_0_0/0.38)]', className)
  if (book.cover) return <img src={book.cover} alt="" draggable={false} className={cn(frame, 'object-cover')} style={own} />
  return (
    <span aria-hidden className={cn(frame, '@container flex flex-col overflow-hidden text-left text-[#faf4e8] [text-shadow:none]')} style={{ ...own, background: book.back }}>
      <span className="flex flex-1 flex-col justify-between gap-[6cqw] border-l-[5cqw] border-black/25 p-[8cqw]">
        <span className="font-heading line-clamp-6 leading-[0.9] font-bold wrap-anywhere" style={{ fontSize: `${fit(book.title)}cqw` }}>
          {book.title}
        </span>
        <span className="line-clamp-2 text-[7cqw] leading-snug">{book.author}</span>
      </span>
    </span>
  )
}

export function Reading({ className }: { className?: string }) {
  return <span className={cn('surface-vivid font-heading inline-block px-2 py-1 text-xl leading-none font-bold [text-shadow:none]', className)}>Reading now</span>
}

export function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} of 5 stars`} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <PixelStar key={star} isFilled={star <= rating} className="size-4" />
      ))}
    </span>
  )
}

/** Shortened when long; a tap shows all of it. */
export function QuoteText({ quote, className }: { quote: Quote; className?: string }) {
  const [isWhole, setIsWhole] = useState(false)
  const isLong = quote.text.length > 110
  const text = isLong && !isWhole ? `${quote.text.slice(0, 100).trimEnd()} …` : quote.text
  return (
    <figure>
      <blockquote className={cn('font-heading font-semibold', className, 'leading-[1]')}>“{text}”</blockquote>
      {isLong && (
        <button type="button" onClick={() => setIsWhole(!isWhole)} className="min-h-11 underline underline-offset-4">
          {isWhole ? 'Show less' : 'Show all'}
        </button>
      )}
      <figcaption className="mt-2 text-sm">
        {quote.book.title}, {quote.book.author}
      </figcaption>
    </figure>
  )
}

export function Title({ isOwner }: { isOwner: boolean }) {
  return (
    <>
      <h1 data-pond="calm" className="text-vivid w-max max-w-full pb-[0.12em] text-[clamp(4.5rem,21vw,6rem)] leading-[0.72] sm:text-[clamp(6rem,15vw,14.5rem)]">
        Bookshelf
      </h1>
      <div data-pond="calm" className="on-water mt-6 flex flex-wrap items-center justify-between gap-x-10 gap-y-2">
        <p>The books on my shelf.</p>
        {isOwner && (
          <p className="pixel-text flex flex-wrap gap-x-6">
            <span className="underline decoration-3 underline-offset-4">Shelf</span>
            <span>Notes & quotes</span>
            <span>Statistics</span>
            <span>Add book</span>
          </p>
        )}
      </div>
    </>
  )
}

/** A Book that only the Owner can open. */
export function Opener({ book, isOwner, open, className, children }: { book: Draft; className?: string; children: React.ReactNode } & Pick<ShelfProps, 'isOwner' | 'open'>) {
  if (!isOwner) return <div className={className}>{children}</div>
  return (
    <button type="button" aria-label={`Open ${book.title}`} onClick={(event) => open(book, middleOf(event.currentTarget))} className={cn('block text-left', className)}>
      {children}
    </button>
  )
}

export const middleOf = (element: Element) => {
  const { left, top, width, height } = element.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}

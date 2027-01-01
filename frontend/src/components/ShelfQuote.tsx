import { LongText } from '@/components/LongText'
import type { ShelfBook } from '@/lib/api'

/** A public Quote between the Books on the shelf. It stands in the middle of its place. */
export function ShelfQuote({ text, book }: { text: string; book: ShelfBook }) {
  return (
    <figure className="flex h-full flex-col items-start justify-center gap-4">
      <QuotationMark />
      <LongText
        text={text}
        isQuote
        hasMarks={false}
        className="strong-text text-[max(1.1rem,min(1.6vw,2rem))] leading-[1.12] normal-case"
      />
      <figcaption className="text-sm wrap-anywhere">
        <cite className="not-italic">{book.title}</cite>
        {book.authors.length > 0 && <span className="mt-1 block">{book.authors.join(', ')}</span>}
      </figcaption>
    </figure>
  )
}

function QuotationMark() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 19 14"
      className="w-[clamp(2rem,3vw,3rem)] shrink-0 fill-current"
    >
      <path d="M3.5 0H8L6.5 6H8v8H0V6.5zM14.5 0H19l-1.5 6H19v8h-8V6.5z" />
    </svg>
  )
}

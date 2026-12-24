import { LongText } from '@/components/LongText'
import type { ShelfBook } from '@/lib/api'

/** A public Quote between the Books on the shelf. It takes at least the room of a cover and stands in the middle of it. */
export function ShelfQuote({ text, book }: { text: string; book: ShelfBook }) {
  return (
    <figure className="on-water flex aspect-2/3 flex-col items-start justify-center gap-4">
      <QuotationMark />
      <LongText
        text={text}
        isQuote
        hasMarks={false}
        className="text-[clamp(1.125rem,1.6vw,1.5rem)] leading-[1.4] normal-case"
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
      viewBox="0 0 9 6"
      shapeRendering="crispEdges"
      className="text-vivid w-[clamp(2.5rem,4vw,3.75rem)] shrink-0 fill-current"
    >
      <path d="M2 0h2v1h-1v1h1v4h-4v-4h1v-1h1zM7 0h2v1h-1v1h1v4h-4v-4h1v-1h1z" />
    </svg>
  )
}

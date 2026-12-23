import { LongText } from '@/components/LongText'
import type { ShelfBook } from '@/lib/api'

/** A public Quote between the Books on the shelf. */
export function ShelfQuote({ text, book }: { text: string; book: ShelfBook }) {
  return (
    <figure className="on-water grid justify-items-start gap-3">
      <LongText text={text} isQuote className="font-heading text-[clamp(1.6rem,2.2vw,2.2rem)] leading-[1.05] font-bold" />
      <figcaption className="text-sm wrap-anywhere">
        <cite className="not-italic">{book.title}</cite>
        {book.authors.length > 0 && <span className="mt-1 block">{book.authors.join(', ')}</span>}
      </figcaption>
    </figure>
  )
}

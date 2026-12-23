import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ShelfBook } from '@/lib/api'

/** A public Quote between the Books on the shelf. A long one is cut off until it is asked for. */
export function ShelfQuote({ text, book }: { text: string; book: ShelfBook }) {
  const id = useId()
  const quote = useRef<HTMLParagraphElement>(null)
  const [isWhole, setIsWhole] = useState(false)
  const [isCut, setIsCut] = useState(false)

  useEffect(() => {
    const element = quote.current
    if (!element || isWhole) return
    // How many lines the Quote takes depends on the width of its place.
    const observer = new ResizeObserver(() => setIsCut(element.scrollHeight > element.clientHeight + 1))
    observer.observe(element)
    return () => observer.disconnect()
  }, [isWhole])

  return (
    <figure className="on-water grid justify-items-start gap-3">
      <blockquote className="max-w-full">
        <p
          id={id}
          ref={quote}
          className={`font-heading text-[clamp(1.6rem,2.2vw,2.2rem)] leading-[1.05] font-bold wrap-anywhere whitespace-pre-wrap before:content-['“'] after:content-['”'] ${isWhole ? '' : 'line-clamp-[8]'}`}
        >
          {text}
        </p>
      </blockquote>
      {isCut && (
        <Button
          variant="ghost"
          size="sm"
          className="px-0"
          aria-expanded={isWhole}
          aria-controls={id}
          onClick={() => setIsWhole(!isWhole)}
        >
          {isWhole ? 'Show less' : 'Show all'}
        </Button>
      )}
      <figcaption className="text-sm wrap-anywhere">
        <cite className="not-italic">{book.title}</cite>
        {book.authors.length > 0 && <span className="mt-1 block">{book.authors.join(', ')}</span>}
      </figcaption>
    </figure>
  )
}

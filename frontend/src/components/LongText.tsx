import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

type LongTextProps = {
  text: string
  isQuote: boolean
  /** Whether a Quote stands in quotation marks. */
  hasMarks?: boolean
  className?: string
}

/** The text of a Note or Quote. A long one is cut off after eight lines until it is asked for. */
export function LongText({ text, isQuote, hasMarks = isQuote, className = '' }: LongTextProps) {
  const id = useId()
  const paragraph = useRef<HTMLParagraphElement>(null)
  const [isWhole, setIsWhole] = useState(false)
  const [isCut, setIsCut] = useState(false)

  useEffect(() => {
    const element = paragraph.current
    if (!element || isWhole) return
    // How many lines the text takes depends on the width of its place.
    const observer = new ResizeObserver(() => {
      // Tall letters may stick out of the last line, so only count what is at least half a line.
      const halfLine = parseFloat(getComputedStyle(element).lineHeight) / 2
      setIsCut(element.scrollHeight - element.clientHeight > halfLine)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [isWhole, text])

  const marks = hasMarks ? "before:content-['“'] after:content-['”']" : ''
  const content = (
    <p
      id={id}
      ref={paragraph}
      className={`wrap-anywhere whitespace-pre-wrap ${marks} ${isWhole ? '' : 'line-clamp-[8]'} ${className}`}
    >
      {text}
    </p>
  )
  return (
    <>
      {isQuote ? <blockquote className="max-w-full">{content}</blockquote> : content}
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
    </>
  )
}

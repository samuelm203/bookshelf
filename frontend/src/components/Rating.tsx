import { useRef } from 'react'
import { Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const choices = [1, 2, 3, 4, 5]

const starName = (stars: number) => (stars === 1 ? '1 star' : `${stars} stars`)

const starClass = (filled: boolean) => (filled ? 'fill-current text-primary' : 'text-muted-foreground')

/** A Rating to look at. */
export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span role="img" aria-label={`Rated ${rating} out of 5 stars`} className={cn('flex gap-0.5', className)}>
      {choices.map((stars) => (
        <Star key={stars} aria-hidden className={cn('size-4', starClass(stars <= rating))} />
      ))}
    </span>
  )
}

type RatingInputProps = {
  /** Keeps the radio buttons of different inputs apart. */
  name: string
  /** Tells screen readers which of several inputs this is. */
  context: string
  rating: number | null
  onChange: (rating: number | null) => void
}

/** Stars to choose from, as radio buttons, so arrow keys work as usual. */
export function RatingInput({ name, context, rating, onChange }: RatingInputProps) {
  const first = useRef<HTMLInputElement>(null)

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3">
      <fieldset>
        <legend className="sr-only">Rating {context}</legend>
        <div className="-ml-1.5 flex">
          {choices.map((stars) => (
            <label
              key={stars}
              className="has-focus-visible:ring-ring/50 relative cursor-pointer rounded-md p-1.5 has-focus-visible:ring-3"
            >
              <input
                ref={stars === 1 ? first : undefined}
                type="radio"
                name={name}
                value={stars}
                checked={rating === stars}
                onChange={() => onChange(stars)}
                // Covers the star, so that it takes the clicks without being seen.
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              <Star aria-hidden className={cn('size-6', starClass(rating !== null && stars <= rating))} />
              <span className="sr-only">{starName(stars)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {rating !== null && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            // This button is about to disappear.
            first.current?.focus()
            onChange(null)
          }}
        >
          Remove rating
        </Button>
      )}
    </div>
  )
}

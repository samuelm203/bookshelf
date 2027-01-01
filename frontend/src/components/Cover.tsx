import { useState } from 'react'
import { cn } from 'cn'
import { coverUrl } from '@/lib/api'

const colors = ['bg-[#6b2d2a]', 'bg-[#2f5a45]', 'bg-[#34465a]', 'bg-[#7a5220]', 'bg-[#55405c]', 'bg-[#3d3a44]']

/** Font size in percent of the cover's width at which the longest word still fits on one line. */
function titleSize(title: string) {
  const longestWord = Math.max(...title.split(/[\s-]+/).map((word) => word.length))
  return Math.min(16, Math.max(7, 108 / longestWord))
}

const frame = 'aspect-2/3 w-full'

type CoverProps = { id: number; title: string; authors: string[]; hasCover: boolean; className?: string }

/**
 * The Book's own cover, or a typographic one. It is hidden from screen readers, because the title
 * always stands next to it.
 */
export function Cover({ hasCover, className, ...book }: CoverProps) {
  const [isBroken, setIsBroken] = useState(false)
  if (!hasCover || isBroken) return <TypographicCover {...book} className={className} />
  return (
    <img
      src={coverUrl(book.id)}
      alt=""
      loading="lazy"
      onError={() => setIsBroken(true)}
      className={cn(frame, 'bg-soft object-cover', className)}
    />
  )
}

/** Its color depends only on the Book, so it never changes. */
function TypographicCover({ id, title, authors, className }: Omit<CoverProps, 'hasCover'>) {
  return (
    <div
      aria-hidden
      className={cn(
        '@container flex flex-col overflow-hidden text-[#faf4e8]',
        frame,
        colors[id % colors.length],
        className,
      )}
    >
      <div className="flex flex-1 flex-col justify-between gap-[6cqw] border-l-[5cqw] border-black/25 p-[8cqw]">
        <p
          className="strong-text line-clamp-6 leading-none tracking-[-0.05em] wrap-anywhere"
          style={{ fontSize: `${titleSize(title)}cqw` }}
        >
          {title}
        </p>
        <p className="line-clamp-2 text-[7cqw] leading-snug wrap-anywhere">{authors.join(', ')}</p>
      </div>
    </div>
  )
}

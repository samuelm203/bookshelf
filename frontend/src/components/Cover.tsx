import { useState } from 'react'
import { cn } from 'cn'
import { coverUrl } from '@/lib/api'

const colors = ['bg-[#6b2d2a]', 'bg-[#2f5a45]', 'bg-[#34465a]', 'bg-[#7a5220]', 'bg-[#55405c]', 'bg-[#3d3a44]']

/** Font size in percent of the cover's width at which the longest word still fits on one line. */
function titleSize(title: string) {
  const longestWord = Math.max(...title.split(/[\s-]+/).map((word) => word.length))
  return Math.min(22, Math.max(9, 175 / longestWord))
}

const frame = 'aspect-2/3 w-full shadow-[0.5rem_0.75rem_0_rgb(0_0_0/0.38)]'

type CoverProps = { id: number; title: string; authors: string[]; hasCover: boolean; className?: string; isStill?: boolean }

/**
 * The Book's own cover, or a typographic one, floating on the pond. It is hidden from screen readers, because the title
 * always stands next to it. A still one lies on something that does not float.
 */
export function Cover({ hasCover, className, isStill, ...book }: CoverProps) {
  const [isBroken, setIsBroken] = useState(false)
  return (
    // The pond moves this element, so it must have no transition or transform of its own.
    <div data-pond={isStill ? undefined : 'raft'} className={isStill ? undefined : 'will-change-transform'}>
      {!hasCover || isBroken ? (
        <TypographicCover {...book} className={className} />
      ) : (
        <img
          src={coverUrl(book.id)}
          alt=""
          data-cover={book.id}
          loading="lazy"
          onError={() => setIsBroken(true)}
          className={cn(frame, 'bg-soft object-cover', className)}
        />
      )}
    </div>
  )
}

/** Its color depends only on the Book, so it never changes. */
function TypographicCover({ id, title, authors, className }: Omit<CoverProps, 'hasCover' | 'isStill'>) {
  return (
    <div
      aria-hidden
      data-cover={id}
      className={cn(
        '@container flex flex-col overflow-hidden text-[#faf4e8] [text-shadow:none]',
        frame,
        colors[id % colors.length],
        className,
      )}
    >
      <div className="flex flex-1 flex-col justify-between gap-[6cqw] border-l-[5cqw] border-black/25 p-[8cqw]">
        <p
          className="font-heading line-clamp-6 leading-[0.9] font-bold wrap-anywhere"
          style={{ fontSize: `${titleSize(title)}cqw` }}
        >
          {title}
        </p>
        <p className="line-clamp-2 text-[7cqw] leading-snug wrap-anywhere">{authors.join(', ')}</p>
      </div>
    </div>
  )
}

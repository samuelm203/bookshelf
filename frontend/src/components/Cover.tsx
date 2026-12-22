import { cn } from 'cn'

const colors = ['bg-[#6b2d2a]', 'bg-[#3f4f43]', 'bg-[#34465a]', 'bg-[#7a5a2b]', 'bg-[#55405c]', 'bg-[#4a4540]']

/** Font size in percent of the cover's width at which the longest word still fits on one line. */
function titleSize(title: string) {
  const longestWord = Math.max(...title.split(/[\s-]+/).map((word) => word.length))
  return Math.min(12, Math.max(6, 130 / longestWord))
}

/** Typographic cover. Its color depends only on the Book, so it never changes. */
export function Cover({ id, title, authors, className }: { id: number; title: string; authors: string[]; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        '@container flex aspect-2/3 flex-col overflow-hidden rounded-r-sm rounded-l-[2px] text-[#faf4e8] shadow-md shadow-foreground/20',
        colors[id % colors.length],
        className,
      )}
    >
      <div className="flex flex-1 flex-col justify-between gap-[6cqw] border-l-[3cqw] border-black/15 p-[9cqw]">
        <p className="font-heading line-clamp-6 leading-tight wrap-anywhere" style={{ fontSize: `${titleSize(title)}cqw` }}>
          {title}
        </p>
        <p className="line-clamp-2 text-[7.5cqw] leading-snug opacity-85 wrap-anywhere">{authors.join(', ')}</p>
      </div>
    </div>
  )
}

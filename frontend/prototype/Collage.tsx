import { cn } from 'cn'
import { Pond } from '@/components/Pond'
import type { Draft } from './data'
import { CoverArt, Opener, QuoteText, Reading, Title, type ShelfProps } from './shared'

/** How large a Book is, in turns. */
const RHYTHM = ['m', 's', 's', 's', 'm', 's', 's', 's', 's', 's', 's'] as const
const SIZE = { l: 'col-span-6 row-span-9', m: 'col-span-4 row-span-6', s: 'col-span-2 row-span-3' }
const FIELDS = ['surface-soft', 'surface-pale', 'surface-vivid']

export function Collage({ books, quotes, isOwner, moving, open }: ShelfProps) {
  const every = Math.ceil(books.length / (quotes.length + 1))
  let turn = 0
  let field = 0
  return (
    <Pond>
      <Title isOwner={isOwner} />
      {/* Six squares wide on phones, twelve on larger screens. The gaps show the pond. */}
      <div className="@container -mx-[max(1rem,3vw)] mt-14">
        <div className="grid auto-rows-[calc(100cqw/6)] grid-flow-dense grid-cols-6 min-[760px]:auto-rows-[calc(100cqw/12)] min-[760px]:grid-cols-12 min-[1700px]:auto-rows-[calc(100cqw/18)] min-[1700px]:grid-cols-[repeat(18,minmax(0,1fr))]">
          {books.map((book, at) => {
            const size = book.status === 'reading' ? 'l' : RHYTHM[turn++ % RHYTHM.length]
            const quote = (at + 1) % every === 0 ? quotes[(at + 1) / every - 1] : undefined
            return [
              <Opener key={book.id} book={book} isOwner={isOwner} open={open} className={cn('group relative overflow-hidden', SIZE[size])}>
                <CoverArt book={book} moving={moving === book.id} className="h-full shadow-none transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none" />
                {book.status === 'reading' && <Reading className="absolute top-0 left-0 px-4 py-2 text-4xl" />}
                {size === 's' && book.cover && <span className="surface-deep absolute bottom-0 left-0 max-w-full truncate px-1.5 py-0.5 text-xs">{book.title}</span>}
              </Opener>,
              (size === 'l' || (size === 'm' && book.cover)) && <Name key={`n${book.id}`} book={book} className={FIELDS[field++ % 3]} isLarge={size === 'l'} />,
              quote && (
                <div key={`q${quote.id}`} data-pond="calm" className="surface-vivid col-span-6 row-span-3 flex items-center overflow-auto p-[5cqw] min-[760px]:p-[2.5cqw]">
                  <QuoteText quote={quote} className="text-[clamp(1.8rem,3.4cqw,4rem)]" />
                </div>
              ),
            ]
          })}
        </div>
      </div>
    </Pond>
  )
}

/** The title as a poster of its own. */
function Name({ book, className, isLarge }: { book: Draft; className: string; isLarge: boolean }) {
  const longest = Math.max(...book.title.split(/[\s-]+/).map((word) => word.length))
  return (
    <div data-pond="calm" className={cn('@container flex flex-col justify-between overflow-hidden p-3 sm:p-5', isLarge ? 'col-span-6 row-span-3' : 'col-span-4 row-span-3', className)}>
      <h2 className="leading-[0.8]" style={{ fontSize: `min(${Math.min(26, 190 / longest)}cqw, ${book.title.length > 22 ? 14 : 19}cqw)` }}>
        {book.title}
      </h2>
      <p className="text-sm">{book.author}</p>
    </div>
  )
}

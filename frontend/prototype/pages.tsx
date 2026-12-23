import { useEffect, useRef, useState } from 'react'
import { cn } from 'cn'
import { Pond } from '@/components/Pond'
import { Button } from '@/components/ui/button'
import { notes, quotes, sessions, type Draft } from './data'
import { CoverArt, Stars } from './shared'

type PageProps = { book: Draft; close: () => void }
const STATUS = { 'want-to-read': 'Want to Read', reading: 'Reading', paused: 'Paused', finished: 'Finished' }

function Back({ close, className }: { close: () => void; className?: string }) {
  return (
    <button type="button" onClick={close} className={cn('pixel-text min-h-11 decoration-3 underline-offset-4 hover:underline', className)}>
      ← Shelf
    </button>
  )
}

function Progress({ book }: { book: Draft }) {
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span>page {Math.round((book.pages * book.progress) / 100)} of {book.pages}</span>
        <span>{book.progress} %</span>
      </div>
      <div className="mt-1.5 h-5 shadow-[inset_0_0_0_3px_currentColor]">
        <div className="bg-vivid h-full shadow-[inset_0_0_0_3px_currentColor]" style={{ width: `${book.progress}%` }} />
      </div>
    </div>
  )
}

function Actions({ book }: { book: Draft }) {
  const [runs, setRuns] = useState(false)
  if (book.status !== 'reading') return <Button>{book.status === 'finished' ? 'Read again' : book.status === 'paused' ? 'Resume' : 'Start reading'}</Button>
  return (
    <div className="flex flex-wrap gap-3">
      <Button onClick={() => setRuns(!runs)}>{runs ? 'Stop timer' : 'Start timer'}</Button>
      <Button variant="outline">Log session</Button>
    </div>
  )
}

function Sessions({ book }: { book: Draft }) {
  if (book.status === 'want-to-read') return <p>No read yet.</p>
  const share = (book.pages * book.progress) / 100 / sessions[0].to
  return (
    <ol className="divide-y-2 divide-current/25">
      {sessions.map(({ date, to, pages, time }) => (
        <li key={date} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
          <span className="font-heading text-2xl leading-none font-semibold">to page {Math.round(to * share)}</span>
          <span className="text-sm">
            {date}, {Math.max(1, Math.round(pages * share))} pages{time && `, ${time}`}
          </span>
        </li>
      ))}
    </ol>
  )
}

function Notes() {
  return (
    <ul className="grid gap-5">
      {notes.map(({ id, page, date, text }) => (
        <li key={id}>
          <p>{text}</p>
          <p className="mt-1 text-sm opacity-80">{page ? `page ${page}, ` : ''}{date}</p>
        </li>
      ))}
    </ul>
  )
}

function Quotes({ isLarge }: { isLarge?: boolean }) {
  const [released, setReleased] = useState([1])
  return (
    <ul className="grid gap-7">
      {quotes.map(({ id, page, text }) => {
        const isReleased = released.includes(id)
        return (
          <li key={id}>
            <blockquote className={cn('font-heading font-semibold', isLarge ? 'text-[clamp(2rem,4vw,3.6rem)]' : 'text-[1.7rem]', 'leading-[1]')}>“{text}”</blockquote>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span>page {page}</span>
              <button type="button" aria-pressed={isReleased} onClick={() => setReleased(isReleased ? released.filter((one) => one !== id) : [...released, id])} className="aria-pressed:surface-vivid min-h-11 px-3 shadow-[inset_0_0_0_2px_currentColor]">
                {isReleased ? 'Visitors see it' : 'Private'}
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function Details({ book }: { book: Draft }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
      <dt>Pages</dt>
      <dd>{book.pages}</dd>
      <dt>Language</dt>
      <dd>English</dd>
    </dl>
  )
}

/** Draft 1: the Book lies open on the water, with ribbons to turn to. */
export function Spread({ book, close }: PageProps) {
  const [part, setPart] = useState<'Read' | 'Notes' | 'Quotes'>('Read')
  return (
    <Pond>
      <div data-pond="calm" className="on-water w-max">
        <Back close={close} />
      </div>
      <div data-pond="calm" className="relative mx-auto mt-6 max-w-[1240px] shadow-[0.75rem_1.1rem_0_rgb(0_0_0/0.4)]">
        <div className="bg-vivid absolute -inset-2 -z-1 sm:-inset-3" />
        <div className="surface-pale grid min-[760px]:grid-cols-2">
          <div className="min-w-0 p-5 sm:p-8 min-[760px]:min-h-[42rem] min-[760px]:shadow-[inset_-2.5rem_0_2rem_-1.5rem_rgb(0_0_0/0.28)] lg:p-12">
            <div className="flex items-end gap-5 min-[760px]:block">
              <div className="w-32 shrink-0 min-[760px]:w-[min(15rem,70%)]">
                <CoverArt book={book} moving className="shadow-[0.35rem_0.5rem_0_rgb(0_0_0/0.3)]" />
              </div>
              <div className="min-w-0 min-[760px]:mt-8">
                <h1 className="text-[clamp(2.2rem,4.6vw,4.6rem)] leading-[0.86] text-balance wrap-anywhere">{book.title}</h1>
                <p className="mt-3">{book.author}</p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
              <span>{STATUS[book.status]}</span>
              {book.rating && <Stars rating={book.rating} />}
            </div>
            <div className="mt-6">
              <Details book={book} />
            </div>
          </div>
          <div className="min-w-0 border-t-4 border-dashed border-current/20 p-5 sm:p-8 min-[760px]:border-0 min-[760px]:shadow-[inset_2.5rem_0_2rem_-1.5rem_rgb(0_0_0/0.28)] lg:p-12">
            <div role="tablist" className="-mt-5 flex gap-2 sm:-mt-8 lg:-mt-12">
              {(['Read', 'Notes', 'Quotes'] as const).map((one) => (
                <button key={one} type="button" role="tab" aria-selected={part === one} onClick={() => setPart(one)} className="surface-soft aria-selected:surface-vivid font-heading min-h-14 px-4 pt-3 pb-3 text-2xl leading-none font-bold transition-[padding] aria-selected:pb-6">
                  {one}
                </button>
              ))}
            </div>
            <div key={part} role="tabpanel" className="leaf mt-8">
              {part === 'Read' && (
                <div className="grid gap-7">
                  {book.status !== 'want-to-read' && <Progress book={book} />}
                  <Actions book={book} />
                  <Sessions book={book} />
                </div>
              )}
              {part === 'Notes' && <Notes />}
              {part === 'Quotes' && <Quotes />}
            </div>
          </div>
        </div>
      </div>
    </Pond>
  )
}

/** Draft 2: the cover fills the screen, and everything else slides over it. */
export function BigCover({ book, close }: PageProps) {
  const backdrop = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = backdrop.current!
    const pen = canvas.getContext('2d')!
    // So few pixels that the cover turns into the pixel art of the pond.
    canvas.width = 26
    canvas.height = 39
    pen.fillStyle = book.back
    pen.fillRect(0, 0, 26, 39)
    if (!book.cover) return
    const image = new Image()
    image.onload = () => pen.drawImage(image, 0, 0, 26, 39)
    image.src = book.cover
  }, [book])
  const panel = 'min-w-0 px-[max(1rem,5vw)] py-[clamp(2.5rem,6vw,6rem)]'
  const heading = 'mb-7 text-[clamp(3rem,7vw,6.5rem)]'
  return (
    <main>
      <div className="sticky top-0 h-svh overflow-hidden">
        <canvas ref={backdrop} aria-hidden className="absolute inset-0 size-full object-cover [image-rendering:pixelated]" />
        <div className="absolute inset-0 bg-black/35" />
        <div className="relative flex h-full items-center justify-center p-4 pb-40">
          <CoverArt book={book} moving className="w-[min(calc(100vw-4rem),calc((100svh-13rem)/1.5))] shadow-[1rem_1.4rem_0_rgb(0_0_0/0.45)]" />
        </div>
        <Back close={close} className="surface-deep absolute top-0 left-0 px-4" />
      </div>
      <div className="relative">
        <section className="surface-deep -mt-36 px-[max(1rem,5vw)] pt-6 pb-[clamp(2.5rem,6vw,6rem)]">
          <h1 className="text-[clamp(3.4rem,13vw,13rem)] leading-[0.78] text-balance wrap-anywhere">{book.title}</h1>
          <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-lg">
            <span>{book.author}</span>
            <span>{STATUS[book.status]}</span>
            {book.rating && <Stars rating={book.rating} />}
          </div>
        </section>
        <div className="grid min-[900px]:grid-cols-2">
          <section className={cn('surface-pale', panel)}>
            <h2 className={heading}>Read</h2>
            <div className="grid gap-7">
              {book.status !== 'want-to-read' && <Progress book={book} />}
              <Actions book={book} />
              <Sessions book={book} />
            </div>
          </section>
          <section className={cn('surface-soft', panel)}>
            <h2 className={heading}>Notes</h2>
            <Notes />
          </section>
        </div>
        <section className={cn('surface-deep', panel)}>
          <h2 className={cn(heading, 'text-vivid')}>Quotes</h2>
          <Quotes isLarge />
        </section>
        <section className={cn('surface-pale', panel, 'pb-36')}>
          <h2 className={heading}>Details</h2>
          <Details book={book} />
        </section>
      </div>
    </main>
  )
}

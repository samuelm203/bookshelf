import { useEffect, useMemo, useRef, useState } from 'react'
import { cn } from 'cn'
import { startPond } from '@/pond/pond'
import { seeded } from '@/pond/geometry'
import type { Draft, Quote } from './data'
import { CoverArt, QuoteText, Reading, Title, middleOf, type ShelfProps } from './shared'

/** Everything lies one step deeper than the one before. */
type Layer = { key: string; book?: Draft; quote?: Quote; x: number; y: number }

export function Dive({ books, quotes, isOwner, moving, open }: ShelfProps) {
  const [step] = useState(() => (books.length > 20 ? 0.42 : 0.75))
  const layers = useMemo<Layer[]>(() => {
    const random = seeded(5)
    const every = Math.ceil(books.length / (quotes.length + 1))
    const line = books.flatMap((book, at): Omit<Layer, 'x' | 'y'>[] => {
      const quote = (at + 1) % every === 0 ? quotes[(at + 1) / every - 1] : undefined
      return [{ key: `b${book.id}`, book }, ...(quote ? [{ key: `q${quote.id}`, quote }] : [])]
    })
    return line.map((one, at) => ({ ...one, x: (at % 2 ? 1 : -1) * (0.45 + random() * 0.55), y: (random() - 0.5) * 0.9 }))
  }, [books, quotes])
  const motes = useMemo(() => {
    const random = seeded(9)
    return Array.from({ length: 36 }, () => ({ x: random() * 2 - 1, y: random() * 2 - 1, z: random() * 6 }))
  }, [])

  const track = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const [front, setFront] = useState(-1)

  useEffect(() => startPond(canvas.current!, stage.current!), [])

  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const things = [...stage.current!.querySelectorAll<HTMLElement>('[data-layer]')]
    const dust = [...stage.current!.querySelectorAll<HTMLElement>('[data-mote]')]
    const draw = () => {
      const { width, height } = stage.current!.getBoundingClientRect()
      const depth = Math.max(0, -track.current!.getBoundingClientRect().top / (innerHeight * step))
      const leave = Math.min(1, depth / 0.9)
      surface.current!.style.opacity = String(1 - leave)
      surface.current!.style.visibility = leave === 1 ? 'hidden' : 'visible'
      if (!still) {
        surface.current!.style.scale = String(1 + leave * 1.2)
        water.current!.style.scale = String(1 + Math.min(depth, 3) * 0.35)
      }
      water.current!.style.opacity = String(Math.max(0.12, 1 - depth * 0.3))
      things.forEach((element, at) => {
        // The first one already shimmers from below when you stand at the water.
        const far = at + 1.35 - depth
        const isSeen = far > -0.62 && far < 4.6
        element.style.visibility = isSeen ? 'visible' : 'hidden'
        if (!isSeen) return
        const scale = still ? 1 : 1 / (1 + far * 0.95)
        const spread = width < 700 ? 0.1 : 0.24
        const { x, y } = layers[at]
        element.style.transform = `translate(-50%, -50%) translate(${(x * width * spread * scale).toFixed(1)}px, ${((y * height * 0.2 - height * 0.05) * scale).toFixed(1)}px) scale(${scale.toFixed(3)})`
        const nearing = still ? 1 - Math.abs(far) * 1.6 : far < 0 ? Math.min(1, 1.45 + far * 2.4) : Math.min(1, (4.6 - far) * 1.2)
        element.style.opacity = String(Math.max(0, Math.min(1, nearing)))
        element.style.setProperty('--dark', String(still ? 0 : Math.max(0, Math.min(0.94, far * 0.27))))
        element.style.zIndex = String(1000 - at)
        element.style.pointerEvents = Math.abs(far) < 0.55 ? 'auto' : 'none'
      })
      if (!still)
        dust.forEach((element, at) => {
          const { x, y, z } = motes[at]
          const far = (((z - depth) % 6) + 6) % 6
          const scale = 1 / (0.25 + far)
          element.style.transform = `translate(${(width / 2) * (1 + x * scale)}px, ${(height / 2) * (1 + y * scale)}px) scale(${Math.min(3, scale)})`
          element.style.opacity = String(Math.min(1, depth) * Math.min(0.6, scale * 0.35))
        })
      const nearest = Math.round(depth - 1.35)
      setFront(nearest >= 0 && nearest < layers.length ? nearest : -1)
    }
    draw()
    addEventListener('scroll', draw, { passive: true })
    addEventListener('resize', draw)
    return () => {
      removeEventListener('scroll', draw)
      removeEventListener('resize', draw)
    }
  }, [layers, motes, step])

  const goTo = (at: number) => {
    const top = track.current!.getBoundingClientRect().top + scrollY + (at + 1.35) * innerHeight * step
    scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const letters = [...new Set(books.map(({ title }) => title[0].toUpperCase()))]
  const seen = front < 0 ? undefined : layers[front]
  const letter = layers.slice(0, front + 1).findLast(({ book }) => book)?.book?.title[0].toUpperCase()

  return (
    <div ref={track} style={{ height: `calc(${(layers.length + 0.7) * step * 100}vh + 100vh)` }}>
      <main ref={stage} className="surface-deep sticky top-0 isolate h-svh overflow-clip" style={{ background: 'color-mix(in srgb, var(--deep), #000 38%)' }}>
        <div ref={water} className="absolute inset-0 -z-10">
          <canvas ref={canvas} aria-hidden className="absolute top-0 left-0 [image-rendering:pixelated]" />
        </div>
        {motes.map((_, at) => (
          <i key={at} aria-hidden data-mote className="bg-on-deep absolute top-0 left-0 size-1 opacity-0" />
        ))}
        <div ref={surface} className="relative z-[1001] px-[max(1rem,3vw)] pt-19">
          <Title isOwner={isOwner} />
          <p data-pond="calm" className="on-water pixel-text mt-8 w-max">
            Scroll to dive ↓
          </p>
        </div>
        {layers.map(({ key, book, quote }, at) => (
          <div key={key} data-layer className={cn('absolute top-1/2 left-1/2 opacity-0 will-change-transform', quote ? 'w-[min(72vw,46svh)]' : 'w-[min(58vw,40svh)]')}>
            {book ? (
              <button type="button" disabled={!isOwner} tabIndex={front === at ? 0 : -1} aria-label={isOwner ? `Open ${book.title}` : book.title} onClick={(event) => open(book, middleOf(event.currentTarget))} className="relative block w-full">
                <CoverArt book={book} moving={moving === book.id} />
                {book.status === 'reading' && <Reading className="absolute -top-3 -left-3 text-2xl" />}
              </button>
            ) : (
              quote && (
                <div className="surface-pale p-5">
                  <QuoteText quote={quote} className="text-[2rem]" />
                </div>
              )
            )}
            {/* The water swallows the light further down. */}
            <span aria-hidden className="pointer-events-none absolute inset-0 bg-[color-mix(in_srgb,var(--deep),#000_25%)] opacity-(--dark)" />
          </div>
        ))}
        {seen?.book && (
          <div className="pointer-events-none absolute bottom-32 left-0 z-[1002] w-full px-[max(1rem,3vw)] pr-16">
            <div className="on-water w-max max-w-full">
              <h2 className="text-[clamp(2.6rem,7vw,6.5rem)] leading-[0.82] text-balance">{seen.book.title}</h2>
              <p className="mt-2">{seen.book.author}</p>
            </div>
          </div>
        )}
        {books.length > 20 && (
          <nav aria-label="Jump to a letter" className="absolute top-4 right-1 bottom-32 z-[1003] flex flex-col justify-between">
            {letters.map((one) => (
              <button
                key={one}
                type="button"
                aria-current={one === letter}
                onClick={() => goTo(layers.findIndex(({ book }) => book?.title[0].toUpperCase() === one))}
                className="font-heading aria-[current=true]:surface-vivid min-h-0 w-9 flex-1 text-lg leading-none font-bold"
              >
                {one}
              </button>
            ))}
          </nav>
        )}
      </main>
    </div>
  )
}

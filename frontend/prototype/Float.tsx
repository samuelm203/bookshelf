import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { seeded } from '@/pond/geometry'
import type { Draft, Quote } from './data'
import { CoverArt, QuoteText, Reading, Title, middleOf, type ShelfProps } from './shared'
import { Pond } from '@/components/Pond'

type Thing = { key: string; book?: Draft; quote?: Quote; x: number; y: number; width: number; tilt: number }

/** About as tall as the Quote will be, shortened. */
const quoteHeight = ({ text }: Quote, width: number) => Math.ceil(Math.min(text.length, 104) / ((width - 32) / 13)) * 28 + (text.length > 110 ? 44 : 0) + 95

/** Scatters everything loosely, still roughly in alphabetical order. */
function scatter(books: Draft[], quotes: Quote[], width: number) {
  const random = seeded(11)
  const columns = width < 560 ? 2 : width < 1000 ? 3 : width < 1500 ? 4 : 5
  const cell = width / columns
  const every = Math.ceil(books.length / (quotes.length + 1))
  const line: Omit<Thing, 'x' | 'y' | 'width' | 'tilt'>[] = books.flatMap((book, at) => {
    const quote = (at + 1) % every === 0 ? quotes[(at + 1) / every - 1] : undefined
    return [{ key: `b${book.id}`, book }, ...(quote ? [{ key: `q${quote.id}`, quote }] : [])]
  })
  const ends = Array.from({ length: columns }, (_, column) => (column % 2 ? cell * 0.35 : 0) + random() * 30)
  const things: Thing[] = line.map((one) => {
    const column = ends.indexOf(Math.min(...ends))
    const share = one.quote ? 0.86 : one.book?.status === 'reading' ? 0.88 : 0.52 + random() * 0.26
    const wide = cell * share
    const x = column * cell + random() * (cell - wide)
    const y = ends[column]
    ends[column] += (one.quote ? quoteHeight(one.quote, wide) : wide * 1.5 + 78) + 20 + random() * cell * 0.22
    return { ...one, x, y, width: wide, tilt: (random() - 0.5) * 13 }
  })
  return { things, height: Math.max(...ends) + 30 }
}

export function Float({ books, quotes, isOwner, moving, open }: ShelfProps) {
  const area = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const size = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    size.observe(area.current!)
    return () => size.disconnect()
  }, [])
  const { things, height } = useMemo(() => scatter(books, quotes, width || 1), [books, quotes, width])
  useWater(area, things)

  return (
    <Pond>
      <Title isOwner={isOwner} />
      <p data-pond="calm" className="on-water mt-3 text-sm">Tap the water to make a wave. With a mouse, you can drag the books.</p>
      <div ref={area} className="relative mt-10 touch-pan-y" style={{ height }}>
        {width > 0 &&
          things.map(({ key, book, quote, x, y, width: wide, tilt }) => (
            <div key={key} data-thing className="absolute top-0 left-0 will-change-transform" style={{ width: wide, translate: `${x}px ${y}px` }}>
              <div data-pond="raft">
                {quote ? (
                  <div className="surface-pale p-4 shadow-[0.5rem_0.75rem_0_rgb(0_0_0/0.38)]" style={{ rotate: `${tilt / 3}deg` }}>
                    <QuoteText quote={quote} className="text-[1.7rem]" />
                  </div>
                ) : (
                  book && (
                    <button
                      type="button"
                      disabled={!isOwner}
                      aria-label={isOwner ? `Open ${book.title}` : book.title}
                      onClick={(event) => open(book, middleOf(event.currentTarget))}
                      className="block w-full text-left"
                      style={{ rotate: `${tilt}deg` }}
                    >
                      <CoverArt book={book} moving={moving === book.id} />
                    </button>
                  )
                )}
              </div>
              {book && (
                <div className="surface-deep mt-5 w-fit max-w-full px-2 py-1">
                  {book.status === 'reading' && <Reading className="mb-1.5" />}
                  <h2 className="line-clamp-2 text-[1.6rem] leading-[0.95] wrap-anywhere">{book.title}</h2>
                  <p className="truncate text-xs">{book.author}</p>
                </div>
              )}
            </div>
          ))}
      </div>
    </Pond>
  )
}

/** Lets things give way to waves and the pointer, and drift back to their place. */
function useWater(area: React.RefObject<HTMLDivElement | null>, things: Thing[]) {
  useEffect(() => {
    const parent = area.current
    if (!parent || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const elements = [...parent.querySelectorAll<HTMLElement>('[data-thing]')]
    if (elements.length !== things.length) return
    const bodies = things.map(({ x, y, width }, at) => ({ element: elements[at], homeX: x, homeY: y, x, y, vx: 0, vy: 0, width, height: elements[at].offsetHeight }))
    let held: { body: (typeof bodies)[number]; dx: number; dy: number; moved: number } | undefined
    let wave: { x: number; y: number; age: number } | undefined
    let before: { x: number; y: number; time: number } | undefined
    let justDragged = false
    const place = (event: PointerEvent) => {
      const { left, top } = parent.getBoundingClientRect()
      return { x: event.clientX - left, y: event.clientY - top }
    }
    const down = (event: PointerEvent) => {
      const at = place(event)
      justDragged = false
      const body = bodies.find(({ element }) => element.contains(event.target as Node))
      if (!body) {
        wave = { ...at, age: 0 }
        ripple(parent, at)
      } else if (event.pointerType === 'mouse') held = { body, dx: at.x - body.x, dy: at.y - body.y, moved: 0 }
    }
    const moved = (event: PointerEvent) => {
      const at = place(event)
      if (held) {
        const x = at.x - held.dx
        const y = at.y - held.dy
        held.moved += Math.abs(x - held.body.x) + Math.abs(y - held.body.y)
        if (held.moved > 8) {
          held.body.x = held.body.homeX = Math.max(0, Math.min(parent.clientWidth - held.body.width, x))
          held.body.y = held.body.homeY = Math.max(0, y)
          held.body.vx = held.body.vy = 0
          justDragged = true
        }
      } else if (before && event.pointerType === 'mouse') {
        // The hand drags some water along.
        const passed = Math.max(8, event.timeStamp - before.time) / 1000
        const [vx, vy] = [(at.x - before.x) / passed, (at.y - before.y) / passed]
        for (const body of bodies) {
          const distance = Math.hypot(body.x + body.width / 2 - at.x, body.y + body.height / 2 - at.y)
          if (distance > 260 || body.element.contains(event.target as Node)) continue
          const share = (1 - distance / 260) * 0.035
          body.vx += Math.max(-900, Math.min(900, vx)) * share
          body.vy += Math.max(-900, Math.min(900, vy)) * share
        }
      }
      before = { ...at, time: event.timeStamp }
    }
    const up = () => {
      if (held && justDragged) {
        // Something new in the pond makes it measure where the rafts are.
        const mark = document.createElement('i')
        parent.append(mark)
        setTimeout(() => mark.remove(), 50)
      }
      held = undefined
    }
    const click = (event: MouseEvent) => {
      if (justDragged) event.stopPropagation()
      justDragged = false
    }
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const seconds = Math.min(0.05, (now - last) / 1000)
      last = now
      if (wave && (wave.age += seconds) > 1.4) wave = undefined
      for (const body of bodies) {
        if (held?.body !== body) {
          body.vx += (body.homeX - body.x) * 1.6 * seconds
          body.vy += (body.homeY - body.y) * 1.6 * seconds
          if (wave) {
            const [dx, dy] = [body.x + body.width / 2 - wave.x, body.y + body.height / 2 - wave.y]
            const distance = Math.max(1, Math.hypot(dx, dy))
            const front = Math.exp(-(((distance - wave.age * 420) / 90) ** 2))
            const push = front * 900 * Math.exp(-wave.age * 1.6) * seconds
            body.vx += (dx / distance) * push
            body.vy += (dy / distance) * push
          }
        }
        const calm = Math.exp(-1.5 * seconds)
        body.vx *= calm
        body.vy *= calm
        body.x += body.vx * seconds
        body.y += body.vy * seconds
        body.element.style.translate = `${body.x.toFixed(1)}px ${body.y.toFixed(1)}px`
      }
    }
    frame = requestAnimationFrame(tick)
    parent.addEventListener('pointerdown', down)
    parent.addEventListener('click', click, true)
    addEventListener('pointermove', moved)
    addEventListener('pointerup', up)
    return () => {
      cancelAnimationFrame(frame)
      parent.removeEventListener('pointerdown', down)
      parent.removeEventListener('click', click, true)
      removeEventListener('pointermove', moved)
      removeEventListener('pointerup', up)
    }
  }, [area, things])
}

function ripple(parent: HTMLElement, { x, y }: { x: number; y: number }) {
  for (const delay of [0, 180]) {
    const ring = document.createElement('div')
    ring.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0;border:4px dotted var(--on-deep);border-radius:50%;translate:-50% -50%;pointer-events:none;z-index:-1`
    parent.append(ring)
    ring.animate([{ width: '0', height: '0', opacity: 0.8 }, { width: '520px', height: '400px', opacity: 0 }], { duration: 1300, delay, easing: 'steps(26)', fill: 'both' }).onfinish = () => ring.remove()
  }
}

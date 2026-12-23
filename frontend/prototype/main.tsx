import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import './prototype.css'
import { SchemePicker } from '@/components/SchemePicker'
import { Collage } from './Collage'
import { Dive } from './Dive'
import { Float } from './Float'
import { Scattered } from './Scattered'
import { Spines } from './Spines'
import { pickQuotes, shelfOf, type Draft } from './data'
import { BigCover, Spread } from './pages'

const shelves = [
  { key: 'collage', name: 'Collage', Shelf: Collage },
  { key: 'scattered', name: 'Verteilt', Shelf: Scattered },
  { key: 'float', name: 'Schwimmende Bücher', Shelf: Float },
  { key: 'spines', name: 'Buchrücken', Shelf: Spines },
  { key: 'dive', name: 'Tauchgang', Shelf: Dive },
]
const pages = [
  { name: 'Offenes Buch', Page: Spread },
  { name: 'Cover gross', Page: BigCover },
]
const fromHash = () => Math.max(0, shelves.findIndex(({ key }) => `#${key}` === location.hash))

/** A ring on the water, in the pixels of the pond. */
function ringAt({ x, y }: { x: number; y: number }) {
  const canvas = document.createElement('canvas')
  canvas.className = 'ring'
  const pixel = Math.max(3, Math.round(innerWidth / 480) * 2)
  canvas.width = Math.ceil(innerWidth / pixel)
  canvas.height = Math.ceil(innerHeight / pixel)
  document.body.append(canvas)
  const pen = canvas.getContext('2d')!
  pen.fillStyle = getComputedStyle(document.body).color
  const start = performance.now()
  const draw = (now: number) => {
    const share = Math.min(1, Math.max(0, now - start) / 900)
    pen.clearRect(0, 0, canvas.width, canvas.height)
    pen.globalAlpha = 0.75 * (1 - share)
    for (const behind of [0, 14, 30]) {
      const radius = share * canvas.width * 0.75 - behind
      for (let dot = 0; dot < radius * 6; dot++) {
        const angle = dot / radius
        if (angle < Math.PI * 2) pen.fillRect(Math.round(x / pixel + Math.cos(angle) * radius), Math.round(y / pixel + Math.sin(angle) * radius), behind ? 1 : 2, behind ? 1 : 2)
      }
    }
    if (share < 1) requestAnimationFrame(draw)
    else canvas.remove()
  }
  requestAnimationFrame(draw)
}

function App() {
  const [shelf, setShelf] = useState(fromHash)
  const [page, setPage] = useState(0)
  const [many, setMany] = useState(false)
  const [isOwner, setIsOwner] = useState(true)
  const [opened, setOpened] = useState<Draft>()
  const [moving, setMoving] = useState<number>()
  const [last, setLast] = useState<number>()
  const [scroll, setScroll] = useState(0)
  const books = useMemo(() => shelfOf(many), [many])
  const quotes = useMemo(() => pickQuotes(books), [books])

  function change(update: () => void) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still || !document.startViewTransition) {
      flushSync(update)
      return Promise.resolve()
    }
    return document.startViewTransition(() => flushSync(update)).finished.catch(() => {})
  }
  function open(book: Draft, at: { x: number; y: number }) {
    flushSync(() => setMoving(book.id))
    setScroll(scrollY)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) ringAt(at)
    void change(() => {
      setOpened(book)
      scrollTo(0, 0)
    })
  }
  function close() {
    const id = opened?.id
    // Scrolled past the cover, there is nothing to shrink.
    void change(() => {
      flushSync(() => {
        setLast(id)
        setMoving(id)
        setOpened(undefined)
      })
      scrollTo(0, scroll)
    }).then(() => setMoving(undefined))
  }
  function step(by: number) {
    if (opened) setPage((page + by + pages.length) % pages.length)
    else {
      const next = (shelf + by + shelves.length) % shelves.length
      setShelf(next)
      setLast(undefined)
      try {
        history.replaceState(null, '', `#${shelves[next].key}`)
      } catch {
        // Only for reloading.
      }
    }
    scrollTo(0, 0)
  }
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') step(-1)
      if (event.key === 'ArrowRight') step(1)
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  })

  const { Shelf } = shelves[shelf]
  const { Page } = pages[page]
  return (
    <>
      <div className="flex min-h-svh flex-col">
        {opened ? (
          <Page key={opened.id} book={opened} close={close} />
        ) : (
          <Shelf key={`${shelf}${many}`} {...{ books, quotes, isOwner, moving, last, open }} />
        )}
        <footer className="surface-pale relative px-[max(1rem,3vw)] pt-6 pb-32">
          <SchemePicker />
          <p className="mt-3 text-sm">Draft. Reading data, notes and quotes are made up, and so are the books without a photographed cover.</p>
        </footer>
      </div>
      <div className="bar" lang="de">
        <div className="group">
          <button type="button" aria-label="Vorheriger Entwurf" onClick={() => step(-1)}>←</button>
          <span className="name" aria-live="polite">{opened ? pages[page].name : shelves[shelf].name}</span>
          <button type="button" aria-label="Nächster Entwurf" onClick={() => step(1)}>→</button>
        </div>
        {!opened && (
          <div className="group">
            <button type="button" aria-pressed={!many} onClick={() => setMany(false)}>6</button>
            <button type="button" aria-pressed={many} onClick={() => setMany(true)}>60</button>
            <button type="button" aria-pressed={isOwner} onClick={() => setIsOwner(true)}>Du</button>
            <button type="button" aria-pressed={!isOwner} onClick={() => setIsOwner(false)}>Besucher</button>
          </div>
        )}
      </div>
    </>
  )
}

// The pond redraws when the scheme is set, so set it again when the theme changes.
new MutationObserver(() => {
  const { dataset } = document.documentElement
  dataset.scheme = dataset.scheme ?? 'blue'
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

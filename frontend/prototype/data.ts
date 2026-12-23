import one from './covers/1.jpg'
import two from './covers/2.jpg'
import three from './covers/3.jpg'
import four from './covers/4.jpg'
import six from './covers/6.jpg'
import seven from './covers/7.jpg'
import { seeded } from '@/pond/geometry'

export type Status = 'want-to-read' | 'reading' | 'paused' | 'finished'
export interface Draft {
  id: number
  title: string
  author: string
  cover?: string
  /** Colours of the spine. */
  back: string
  ink: string
  pages: number
  status: Status
  rating?: number
  /** In percent. */
  progress: number
}
export interface Quote {
  id: number
  book: Draft
  page: number
  text: string
}

const real: Draft[] = [
  { id: 3, title: 'Crime and Punishment', author: 'Fyodor Dostoevsky', cover: three, back: '#cdb898', ink: '#8d1f1a', pages: 545, status: 'paused', progress: 38 },
  { id: 1, title: 'Il figlio del figlio', author: 'Marco Balzano', cover: one, back: '#efeee8', ink: '#26352c', pages: 224, status: 'finished', rating: 4, progress: 100 },
  { id: 7, title: 'Maktub', author: 'Paulo Coelho', cover: seven, back: '#e3174e', ink: '#2b1056', pages: 192, status: 'want-to-read', progress: 0 },
  { id: 2, title: 'O Zahir', author: 'Paulo Coelho', cover: two, back: '#f3dfd0', ink: '#7c2338', pages: 336, status: 'finished', rating: 3, progress: 100 },
  { id: 6, title: 'Project Hail Mary', author: 'Andy Weir', cover: six, back: '#160504', ink: '#a9d8f5', pages: 476, status: 'reading', progress: 62 },
  { id: 4, title: 'White Nights', author: 'Fiódor Dostoievski', cover: four, back: '#0c0c0c', ink: '#ffffff', pages: 116, status: 'finished', rating: 5, progress: 100 },
]

const titles = `A Map of Small Rivers|Almost November|An Honest Lighthouse|Apples for the Ferryman|Below the Reeds|Brass Weather|Carp|Close to the Weir|Cold Tea, Warm Rain|Daughters of the Dyke|Eleven Bridges|Every Other Tuesday|Fieldnotes from a Balcony|Four Winters|Glass Harbour|Half a Loaf|How Moss Remembers|In the Shallow End|Ink|Kettle Songs|Lanterns for Nobody|Late Ferry|Letters to a Heron|Little Atlas of Fog|Mild Steel|Mornings, Mostly|Night Shift at the Orchard|No Such Island|Of Ducks and Diplomats|Paper Boats|Paused|Quiet Machines|Rain Dictionary|Salt, Slowly|Seven Keys|Silt|Snow on the Tramline|Still Life with Bicycle|Ten Thousand Steps North|The Archivist's Umbrella|The Cartographer's Second Mistake|The Last Swimming Lesson|The Long Pond|The Unfinished Staircase|The Year Without Clocks|Thistle|Three Rooms, One Window|Tidewrack|Under a Tin Moon|Vermilion|Walking Home Backwards|What the Koi Know|Yesterday's Bakery|Zinc`.split('|')
const authors = ['Ada Brunnholt', 'Jonas Fehrli', 'Mirela Quint', 'Tomasz Oakley', 'Ines Vardal', 'Rufus Lindqvist-Moor', 'Selma Achterberg', 'Noor Tillman', 'Beat Zumsteg-Hale']
export const CLOTH = ['#6b2d2a', '#2f5a45', '#34465a', '#7a5220', '#55405c', '#3d3a44']

const random = seeded(77)
const invented: Draft[] = titles.map((title, at) => {
  const status: Status = at === 21 ? 'reading' : random() < 0.62 ? 'finished' : 'want-to-read'
  return {
    id: 100 + at,
    title,
    author: authors[Math.floor(random() * authors.length)],
    back: CLOTH[Math.floor(random() * CLOTH.length)],
    ink: '#faf4e8',
    pages: 90 + Math.round(random() * 620),
    status,
    rating: status === 'finished' ? 2 + Math.floor(random() * 4) : undefined,
    progress: status === 'finished' ? 100 : status === 'reading' ? 21 : 0,
  }
})

export const shelfOf = (many: boolean): Draft[] =>
  many ? [...real, ...invented].sort((a, b) => a.title.localeCompare(b.title)) : real

/** Plain placeholders, because nobody should take them for the words of an author. */
const SAMPLES = [
  'A sentence you marked would stand here.',
  'Two sentences are often enough. This is the length most quotes have.',
  'This one is long. It stands for a whole paragraph that you copied because no single sentence would do, with a thought in the middle that only makes sense together with the beginning, and an ending that you wanted to keep word for word.',
  'Short.',
  'A sample quote, not from the book.',
]

/** A few released Quotes, others on every visit. */
export function pickQuotes(books: Draft[]): Quote[] {
  const count = Math.max(1, Math.round(books.length / 12))
  const first = Math.floor(Math.random() * SAMPLES.length)
  return [...books]
    .sort(() => Math.random() - 0.5)
    .slice(0, count)
    .map((book, at) => ({ id: at, book, page: 1 + Math.floor(Math.random() * book.pages), text: SAMPLES[(first + at) % SAMPLES.length] }))
}

/** What the Owner sees on a Book page. All of it is made up. */
export const sessions = [
  { date: '21 Dec 2026', to: 295, pages: 41, time: '1 h 10 min' },
  { date: '19 Dec 2026', to: 254, pages: 28, time: '45 min' },
  { date: '18 Dec 2026', to: 226, pages: 52, time: '1 h 25 min' },
  { date: '14 Dec 2026', to: 174, pages: 33, time: null },
]
export const notes = [
  { id: 1, page: 31, date: '12 Dec 2026', text: 'A sample note: who is telling this, and when?' },
  { id: 2, page: 174, date: '14 Dec 2026', text: 'A sample note that is a bit longer, because some thoughts need two lines before they are clear enough to be useful later.' },
  { id: 3, page: null, date: '19 Dec 2026', text: 'A sample note without a page.' },
]
export const quotes = [
  { id: 1, page: 58, text: SAMPLES[0] },
  { id: 2, page: 201, text: SAMPLES[2] },
  { id: 3, page: 254, text: SAMPLES[1] },
]

import type { ShelfBook } from '@/lib/api'

/** First column, how many columns wide, and how far below the others in its row it begins, in percent of the window's width. */
type Place = { from: number; span: number; down: number }

const place = (from: number, span: number, down: number): Place => ({ from, span, down })

/** The rows on wide windows, in turns. They have twelve columns. */
const WIDE_ROWS = [
  [place(1, 4, 0), place(6, 2, 9), place(10, 3, 3)],
  [place(2, 2, 4), place(5, 3, 0), place(10, 2, 8)],
  [place(1, 3, 6), place(6, 4, 0), place(11, 2, 5)],
  [place(2, 3, 0), place(7, 2, 7), place(9, 4, 2)],
]

/** The same for phones, with six columns. */
const NARROW_ROWS = [
  [place(1, 3, 0), place(5, 2, 22)],
  [place(1, 2, 12), place(3, 4, 0)],
  [place(1, 4, 0), place(5, 2, 30)],
  [place(2, 2, 0), place(4, 3, 14)],
]

export type PlacedBook = Place & { book: ShelfBook; row: number }

/**
 * Spreads the Books over the pond, row by row in their order. Within its row, a Book in progress takes the largest place.
 * Only the Owner is told the status, so for Visitors the sizes say nothing.
 */
export function spreadOut(books: ShelfBook[], isNarrow: boolean): PlacedBook[] {
  const rows = isNarrow ? NARROW_ROWS : WIDE_ROWS
  const placed: PlacedBook[] = []
  let next = 0
  for (let row = 0; next < books.length; row++) {
    const places = rows[row % rows.length]
    const group = books.slice(next, next + places.length)
    next += group.length
    const taken = places.slice(0, group.length)
    const largest = taken.reduce((best, { span }, at) => (span > taken[best].span ? at : best), 0)
    const current = group.findIndex(({ status }) => status === 'reading')
    if (current >= 0) [group[current], group[largest]] = [group[largest], group[current]]
    group.forEach((book, at) => placed.push({ ...taken[at], book, row: row + 1 }))
  }
  return placed
}

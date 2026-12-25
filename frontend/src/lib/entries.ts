import { useSyncExternalStore } from 'react'
import type { BookDetails, CatalogueBook, Duplicate, FieldErrors } from '@/lib/api'
import { toFinishedOn, type FinishedOn } from '@/lib/finished-on'

/** A Book the Owner is about to add together with others. */
export type Entry = {
  key: string
  details: BookDetails
  /** Name of its cover in a catalogue. */
  cover: string | null
  finishedOn: FinishedOn
  rating: number | null
  /** The same Book on the shelf, which then only gets another Read. */
  onShelf: Duplicate | null
  /** How far the search for a scanned ISBN got. What is not found is typed by hand. */
  lookup: 'searching' | 'failed' | 'unknown' | null
  /** Why saving it failed. */
  problem: string | null
  errors: FieldErrors
}

export const toEntry = ({ details, cover }: CatalogueBook): Entry => ({
  key: crypto.randomUUID(),
  details,
  cover,
  finishedOn: toFinishedOn(null),
  rating: null,
  onShelf: null,
  lookup: details.title ? null : 'unknown',
  problem: null,
  errors: {},
})

export function isSameBook(one: BookDetails, other: BookDetails): boolean {
  if (one.isbn && other.isbn) return one.isbn === other.isbn
  return one.title !== '' && one.title === other.title && one.authors.join() === other.authors.join()
}

const KEY = 'entries'

function stored(): Entry[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(entries)) return []
    // A search does not go on after the page was left.
    return entries.map((entry: Entry) => (entry.lookup === 'searching' ? { ...entry, lookup: 'failed' } : entry))
  } catch {
    return []
  }
}

let entries = stored()
const listeners = new Set<() => void>()

function show(next: Entry[]) {
  entries = next
  for (const listener of listeners) listener()
}

/** Writes at once rather than after drawing, so that closing the tab loses nothing. */
function store(next: Entry[]) {
  try {
    if (next.length > 0) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    // Without storage the list lasts until the site is left.
  }
  show(next)
}

// Another tab has changed the list, or logged out. The key is missing if everything was deleted.
addEventListener('storage', ({ key }) => {
  if (key === KEY || key === null) show(stored())
})

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The Books collected so far, which this device keeps until they are saved. */
export const useEntries = () => useSyncExternalStore(subscribe, () => entries)

/** Puts an entry on top. */
export const addEntry = (entry: Entry) => store([entry, ...entries])

export const changeEntry = (key: string, changes: Partial<Entry>) =>
  store(entries.map((entry) => (entry.key === key ? { ...entry, ...changes } : entry)))

export const removeEntry = (key: string) => store(entries.filter((entry) => entry.key !== key))

export const discardEntries = () => store([])

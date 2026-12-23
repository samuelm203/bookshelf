import { useEffect, useState } from 'react'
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

/** The Books collected so far, which this device keeps until they are saved. */
export function useEntries() {
  const [entries, setEntries] = useState(stored)
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(entries))
    } catch {
      // Without storage the list lasts until the page is left.
    }
  }, [entries])

  return {
    entries,
    /** Puts an entry on top. */
    add: (entry: Entry) => setEntries((current) => [entry, ...current]),
    change: (key: string, changes: Partial<Entry>) =>
      setEntries((current) => current.map((entry) => (entry.key === key ? { ...entry, ...changes } : entry))),
    remove: (key: string) => setEntries((current) => current.filter((entry) => entry.key !== key)),
  }
}

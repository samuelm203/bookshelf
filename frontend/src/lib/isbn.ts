import type { CatalogueBook } from '@/lib/api'

const isbn13 = /^97[89]\d{10}$/

/** Whether the barcode of a product is that of a Book. Its check digit was checked while scanning. */
export const isIsbnBarcode = (barcode: string) => isbn13.test(barcode)

/** Whether a search text looks like an ISBN, with or without dashes. */
export function looksLikeIsbn(text: string): boolean {
  const digits = text.replace(/[\s-]/g, '')
  return isbn13.test(digits) || /^\d{9}[\dX]$/i.test(digits)
}

/** A Book of which only the ISBN is known. */
export const byHand = (isbn: string): CatalogueBook => ({
  details: { title: '', authors: [], isbn, firstPublished: null, publisher: null, language: null, pageCount: null },
  cover: null,
})

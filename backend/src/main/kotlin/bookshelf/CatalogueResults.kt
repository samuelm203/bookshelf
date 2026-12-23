package bookshelf

import java.text.Normalizer

private val marks = Regex("\\p{M}+")
private val noWord = Regex("[^\\p{L}\\p{N}]+")

/** Parts of words in the titles of Books which explain another Book, in the form of [plain]. */
private val studyAids = listOf(
    "lekturehilfe", "lektureschlussel", "interpretation", "erlauterung", "unterrichtsmodell", "unterrichtsmaterial",
    "kopiervorlage", "zusammenfassung", "study guide", "sparknotes", "cliffsnotes", "summary of",
)

/** A text in lower case and without accents and signs, so that small differences in spelling do not matter. */
fun plain(text: String) =
    Normalizer.normalize(text.lowercase().replace("ß", "ss"), Normalizer.Form.NFD).replace(marks, "").replace(noWord, " ").trim()

private fun words(plain: String) = plain.split(' ').filter { it.isNotEmpty() }

/** How many of the words that are looked for, or their beginnings, are not in a text. */
fun missingWords(wanted: String, text: String): Int {
    val known = words(plain(text))
    return words(plain(wanted)).toSet().count { word -> known.none { it.startsWith(word) } }
}

/** Puts together what is known about one edition. What comes first counts more. */
fun sameEdition(books: List<CatalogueBook>, pageCount: Int?): CatalogueBook? {
    val book = books.reduceOrNull(CatalogueBook::completedBy) ?: return null
    return book.copy(details = book.details.copy(pageCount = pageCount ?: book.details.pageCount))
}

private fun CatalogueBook.completedBy(other: CatalogueBook) = CatalogueBook(
    BookDetails(
        title = details.title,
        authors = details.authors.ifEmpty { other.details.authors },
        isbn = details.isbn ?: other.details.isbn,
        firstPublished = details.firstPublished ?: other.details.firstPublished,
        publisher = details.publisher ?: other.details.publisher,
        language = details.language ?: other.details.language,
        pageCount = details.pageCount ?: other.details.pageCount,
    ),
    cover = cover ?: other.cover,
    workTitle = workTitle ?: other.workTitle,
    typicalPageCount = typicalPageCount ?: other.typicalPageCount,
)

/**
 * Joins what the catalogues found for some words, each Book once: first the Books that fit the words best, and last those
 * about another Book. Among equals the order of the catalogues stays, taking turns between them.
 */
fun bestFirst(found: List<List<CatalogueBook>>, text: String): List<CatalogueBook> {
    val inTurns = (0 until (found.maxOfOrNull { it.size } ?: 0)).flatMap { rank -> found.mapNotNull { it.getOrNull(rank) } }
    val books = mutableListOf<CatalogueBook>()
    for (book in inTurns) {
        val sameIsbn = books.indexOfFirst { it.details.isbn != null && it.details.isbn == book.details.isbn }
        when {
            sameIsbn >= 0 -> books[sameIsbn] = books[sameIsbn].completedBy(book)
            // Another edition of it says nothing about the first, so it is only left out.
            books.none { it.looksLike(book) } -> books += book
        }
    }

    val query = plain(text)
    val wanted = words(query).toSet()
    val authors = books.flatMap { it.details.authors }.map(::plain).filter { ' ' in it }.toSet()
        // Whoever looks for a person may well want a Book about them.
        .filterNot { words(it).containsAll(wanted) }

    // What may well be the Book that was looked for, by its rank. Shorter titles appear in others by chance.
    val likely = books.withIndex().filter { (_, book) ->
        words(plain(book.details.title)).size >= 3 && missingWords(text, book.details.title) == 0
    }

    fun isAboutABook(book: CatalogueBook): Boolean {
        val title = plain(book.details.title)
        val own = book.details.authors.map(::plain)
        return studyAids.any { it in title && it !in query } ||
            // The name may have an ending, as in "Schlinks".
            authors.any { it !in own && " $it" in " $title" } ||
            likely.any { (rank, other) ->
                rank < books.indexOf(book) && title != plain(other.details.title) &&
                    " ${plain(other.details.title)} " in " $title " && own.none { it in other.details.authors.map(::plain) }
            }
    }

    fun missing(book: CatalogueBook) =
        missingWords(text, (book.details.authors + book.details.title + book.workTitle.orEmpty()).joinToString(" "))

    return books.sortedWith(compareBy(::isAboutABook, ::missing))
}

/** Whether two Books look the same in a list of results. */
private fun CatalogueBook.looksLike(other: CatalogueBook): Boolean {
    val language = details.language
    return plain(details.title) == plain(other.details.title) &&
        details.authors.firstOrNull()?.let(::plain) == other.details.authors.firstOrNull()?.let(::plain) &&
        (language == null || other.details.language == null || language == other.details.language)
}

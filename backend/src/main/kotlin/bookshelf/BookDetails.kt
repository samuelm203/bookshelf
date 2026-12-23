package bookshelf

import kotlinx.serialization.Serializable
import java.util.Locale

private const val MAX_TEXT = 500
private const val MAX_AUTHORS = 50
private const val MAX_PAGES = 100_000
private const val EARLIEST_YEAR = -5000
private const val TOO_LONG = "Use at most $MAX_TEXT characters."
private val languages = Locale.getISOLanguages().toSet()

/** What the Owner enters about a Book. Only the title is required. */
@Serializable
data class BookDetails(
    val title: String = "",
    val authors: List<String> = emptyList(),
    val isbn: String? = null,
    /** Year the work first appeared, negative for years BC. */
    val firstPublished: Int? = null,
    val publisher: String? = null,
    /** ISO 639-1 code. */
    val language: String? = null,
    val pageCount: Int? = null,
) {
    /** Trims every text, drops empty ones and turns the ISBN into its 13-digit form if it is valid. */
    fun tidied() = copy(
        title = title.trim(),
        authors = authors.map { it.trim() }.filter { it.isNotEmpty() },
        isbn = isbn?.trim()?.ifEmpty { null }?.let { toIsbn13(it) ?: it },
        publisher = publisher?.trim()?.ifEmpty { null },
        language = language?.trim()?.ifEmpty { null },
    )

    /** These tidied details without the ones that make no sense, or null if that leaves no title. */
    fun withoutProblems(currentYear: Int): BookDetails? {
        val wrong = problems(currentYear).keys
        if ("title" in wrong) return null
        return copy(
            authors = if ("authors" in wrong) emptyList() else authors,
            isbn = isbn.takeUnless { "isbn" in wrong },
            firstPublished = firstPublished.takeUnless { "firstPublished" in wrong },
            publisher = publisher.takeUnless { "publisher" in wrong },
            language = language.takeUnless { "language" in wrong },
            pageCount = pageCount.takeUnless { "pageCount" in wrong },
        )
    }

    /** What is wrong with these tidied details, by field; empty if nothing is. */
    fun problems(currentYear: Int): Map<String, String> = buildMap {
        when {
            title.isEmpty() -> put("title", "Enter a title.")
            title.length > MAX_TEXT -> put("title", TOO_LONG)
        }
        when {
            authors.size > MAX_AUTHORS -> put("authors", "Enter at most $MAX_AUTHORS authors.")
            authors.any { it.length > MAX_TEXT } -> put("authors", TOO_LONG)
        }
        if (isbn != null && toIsbn13(isbn) == null) put("isbn", "This is not a valid ISBN. Check it for typos.")
        when {
            firstPublished == null -> {}
            firstPublished == 0 -> put("firstPublished", "There was no year 0. Use a negative year for BC.")
            firstPublished !in EARLIEST_YEAR..currentYear + 1 ->
                put("firstPublished", "Enter a year between $EARLIEST_YEAR and ${currentYear + 1}.")
        }
        if (publisher != null && publisher.length > MAX_TEXT) put("publisher", TOO_LONG)
        if (language != null && language !in languages) put("language", "Choose a language from the list.")
        if (pageCount != null && pageCount !in 1..MAX_PAGES) put("pageCount", "Enter a number between 1 and $MAX_PAGES.")
    }
}

// Next to all dashes, this drops the minus sign and the soft hyphen.
private val isbnSeparators = Regex("[\\s\\p{Z}\\p{Pd}\\u2212\\u00AD]")
private val isbnLabel = Regex("^ISBN:?")
private val isbnLabelWithKind = Regex("^ISBN1[03]:?")
private val isbn10 = Regex("[0-9]{9}[0-9X]")
private val isbn13 = Regex("97[89][0-9]{10}")

/** The 13-digit form of an ISBN-10 or ISBN-13, or null if its check digit or shape is wrong. */
fun toIsbn13(text: String): String? {
    val isbn = text.replace(isbnSeparators, "").uppercase()
    // An ISBN may itself start with 10 or 13, so these digits only count as part of the label if there is no ISBN otherwise.
    return parseIsbn(isbn.replace(isbnLabel, "")) ?: parseIsbn(isbn.replace(isbnLabelWithKind, ""))
}

private val almostIsbn = Regex("97[89][0-9]{7,13}|[0-9]{9}[0-9X]")

/** Whether a text can only be meant as an ISBN, but is none. */
fun isMistypedIsbn(text: String): Boolean =
    toIsbn13(text) == null && almostIsbn.matches(text.replace(isbnSeparators, "").uppercase().replace(isbnLabel, ""))

private fun parseIsbn(isbn: String): String? = when {
    isbn13.matches(isbn) -> isbn.takeIf { it.last() == checkDigit(it.dropLast(1)) }
    isbn10.matches(isbn) -> {
        val sum = isbn.withIndex().sumOf { (index, char) -> (10 - index) * if (char == 'X') 10 else char.digitToInt() }
        if (sum % 11 == 0) "978${isbn.dropLast(1)}".let { it + checkDigit(it) } else null
    }
    else -> null
}

private fun checkDigit(first12: String): Char {
    val sum = first12.withIndex().sumOf { (index, char) -> char.digitToInt() * if (index % 2 == 0) 1 else 3 }
    return ((10 - sum % 10) % 10).digitToChar()
}

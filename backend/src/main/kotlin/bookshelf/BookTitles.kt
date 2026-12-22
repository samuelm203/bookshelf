package bookshelf

import java.text.Collator
import java.text.Normalizer
import java.util.Locale

private val articles = mapOf(
    "en" to setOf("the", "a", "an"),
    "de" to setOf("der", "die", "das", "ein", "eine"),
)

private val whitespace = Regex("\\s+")

/** Shelf order: by title as in a library, without a leading article and with umlauts next to their plain letters. */
fun shelfOrder(): Comparator<Book> {
    val collator = Collator.getInstance(Locale.GERMAN)
    return compareBy<Book, String>(collator) { it.details.titleWithoutArticle() }.thenBy { it.id }
}

private fun BookDetails.titleWithoutArticle(): String {
    val words = title.split(whitespace, limit = 2)
    // Without a language, the first word may be an article of either.
    val known = if (language == null) articles.values.flatten() else articles[language].orEmpty()
    return if (words.size == 2 && words[0].lowercase() in known) words[1] else title
}

/** Whether both are probably the same work: same ISBN, or same title with an author in common or none at all. */
fun BookDetails.looksLike(other: BookDetails): Boolean {
    if (isbn != null && isbn == other.isbn) return true
    if (comparable(title) != comparable(other.title)) return false
    val mine = authors.map(::comparable).toSet()
    val theirs = other.authors.map(::comparable).toSet()
    return (mine.isEmpty() && theirs.isEmpty()) || mine.any { it in theirs }
}

private fun comparable(text: String) =
    Normalizer.normalize(text, Normalizer.Form.NFKC).lowercase().replace(whitespace, " ")

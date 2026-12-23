package bookshelf

import io.ktor.http.encodeURLParameter
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import java.util.Locale

// Without the key of the work, the answer has no editions.
private const val FIELDS = "key,title,author_name,first_publish_year,number_of_pages_median,isbn,publisher,language,cover_i," +
    "editions,editions.title,editions.isbn,editions.publisher,editions.language,editions.cover_i"

private val coverPattern = Regex("openlibrary:([1-9][0-9]{0,11})")

/** Open Library names languages by their MARC codes, which differ from ISO 639-2/T for these. */
private val marcLanguages = mapOf(
    "alb" to "sq", "arm" to "hy", "baq" to "eu", "bur" to "my", "chi" to "zh", "cze" to "cs", "dut" to "nl", "fre" to "fr",
    "geo" to "ka", "ger" to "de", "gre" to "el", "ice" to "is", "mac" to "mk", "mao" to "mi", "may" to "ms", "per" to "fa",
    "rum" to "ro", "slo" to "sk", "tib" to "bo", "wel" to "cy",
)

private val isoLanguages = Locale.getISOLanguages().associate { Locale.of(it).isO3Language to Locale.of(it).language }

/** See https://openlibrary.org/dev/docs/api/search and https://openlibrary.org/dev/docs/api/covers. */
object OpenLibrary : Catalogue {
    override val name = "Open Library"

    override fun searchUrl(query: CatalogueQuery): String {
        val q = when (query) {
            is CatalogueQuery.Isbn -> "isbn:${query.isbn13}"
            is CatalogueQuery.Words -> query.text
        }
        // Decides which edition of a work is named.
        val language = (query as? CatalogueQuery.Words)?.language?.let { "&lang=$it" }.orEmpty()
        return "https://openlibrary.org/search.json?q=${q.encodeURLParameter()}&fields=$FIELDS&limit=40$language"
    }

    override fun parse(answer: JsonObject, query: CatalogueQuery): List<CatalogueBook> {
        require(answer["docs"] is JsonArray) { "The answer has no docs." }
        return answer.objectsAt("docs").map { work ->
            // A work lists the values of all its editions. Only those of a single edition belong together.
            val edition = work.objectAt("editions")?.objectsAt("docs")?.firstOrNull()?.takeUnless { it.isStrange(work, query) }
                ?: JsonObject(emptyMap())
            val cover = listOf(edition, work).firstNotNullOfOrNull { it.numberAt("cover_i")?.takeIf { id -> id > 0 } }
            CatalogueBook(
                BookDetails(
                    title = edition.textAt("title") ?: work.textAt("title").orEmpty(),
                    authors = work.textsAt("author_name"),
                    isbn = (query as? CatalogueQuery.Isbn)?.isbn13 ?: edition.isbns().firstOrNull() ?: work.isbns().singleOrNull(),
                    firstPublished = work.numberAt("first_publish_year"),
                    publisher = edition.textsAt("publisher").firstOrNull() ?: work.textsAt("publisher").singleOrNull(),
                    language = edition.languages().firstOrNull() ?: work.languages().singleOrNull(),
                ),
                cover = cover?.let { "openlibrary:$it" },
                workTitle = work.textAt("title"),
                typicalPageCount = work.numberAt("number_of_pages_median"),
            )
        }
    }

    /** Whether this edition is in a language nobody asked for and has another title than the work, which fits the words as well. */
    private fun JsonObject.isStrange(work: JsonObject, query: CatalogueQuery): Boolean {
        if (query !is CatalogueQuery.Words || query.language == null || query.language in languages()) return false
        val title = textAt("title").orEmpty()
        val workTitle = work.textAt("title").orEmpty()
        return !plain(title).startsWith(plain(workTitle)) && missingWords(query.text, title) >= missingWords(query.text, workTitle)
    }

    private fun JsonObject.languages() = textsAt("language").map { marcLanguages[it] ?: isoLanguages[it] }

    override fun pageCountUrl(isbn13: String) =
        "https://openlibrary.org/api/books?bibkeys=ISBN:$isbn13&jscmd=data&format=json"

    override fun parsePageCount(answer: JsonObject, isbn13: String) =
        answer.objectAt("ISBN:$isbn13")?.numberAt("number_of_pages")

    private fun JsonObject.isbns() = textsAt("isbn").mapNotNull(::toIsbn13).distinct()

    // Without default=false, a missing cover would be a blank image.
    override fun coverUrl(cover: String, small: Boolean): String? = coverPattern.matchEntire(cover)?.let {
        "https://covers.openlibrary.org/b/id/${it.groupValues[1]}-${if (small) "M" else "L"}.jpg?default=false"
    }

    /** Large covers are kept at the Internet Archive, on servers such as ia800404.us.archive.org. */
    override fun hostsCovers(host: String) =
        host == "covers.openlibrary.org" || host == "archive.org" || host.endsWith(".archive.org")
}

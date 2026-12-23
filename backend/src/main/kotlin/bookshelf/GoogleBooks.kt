package bookshelf

import io.ktor.http.encodeURLParameter
import kotlinx.serialization.json.JsonObject

private val coverPattern = Regex("google:([A-Za-z0-9_-]{1,40})")

/** See https://developers.google.com/books/docs/v1/reference/volumes/list. */
class GoogleBooks(key: String) : Catalogue {
    override val name = "Google Books"

    // In a header rather than the address, because addresses end up in logs and error messages.
    override val searchHeaders = mapOf("X-Goog-Api-Key" to key)

    override fun searchUrl(query: CatalogueQuery): String {
        val q = when (query) {
            is CatalogueQuery.Isbn -> "isbn:${query.isbn13}"
            is CatalogueQuery.Words -> query.text
        }
        return "https://www.googleapis.com/books/v1/volumes?q=${q.encodeURLParameter()}&printType=books&maxResults=40"
    }

    override fun parse(answer: JsonObject, query: CatalogueQuery): List<CatalogueBook> {
        // Without any result, Google leaves out the list of items.
        require("items" in answer || answer.numberAt("totalItems") != null) { "The answer has no items." }
        return answer.objectsAt("items").mapNotNull { volume ->
            val info = volume.objectAt("volumeInfo") ?: return@mapNotNull null
            val isbns = info.objectsAt("industryIdentifiers").mapNotNull { it.textAt("identifier")?.let(::toIsbn13) }
            // Google sometimes answers with other Books than the one that was asked for.
            if (query is CatalogueQuery.Isbn && isbns.isNotEmpty() && query.isbn13 !in isbns) return@mapNotNull null
            CatalogueBook(
                BookDetails(
                    title = info.textAt("title").orEmpty(),
                    authors = info.textsAt("authors"),
                    isbn = (query as? CatalogueQuery.Isbn)?.isbn13 ?: isbns.firstOrNull(),
                    // publishedDate is that of the edition, not of the work, so the year stays open.
                    firstPublished = null,
                    publisher = info.textAt("publisher"),
                    language = info.textAt("language")?.substringBefore('-')?.lowercase(),
                    pageCount = info.numberAt("pageCount"),
                ),
                cover = volume.textAt("id")?.takeIf { info.objectAt("imageLinks") != null }?.let { "google:$it" }
                    ?.takeIf(coverPattern::matches),
            )
        }
    }

    // Google has larger ones only for some books, and sends a placeholder for the others.
    override fun coverUrl(cover: String, small: Boolean): String? = coverPattern.matchEntire(cover)?.let {
        "https://books.google.com/books/content?id=${it.groupValues[1]}&printsec=frontcover&img=1&zoom=1"
    }

    override fun hostsCovers(host: String) = host == "books.google.com" || host == "books.googleusercontent.com"
}

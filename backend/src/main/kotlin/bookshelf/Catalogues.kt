package bookshelf

import io.ktor.client.HttpClient
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.request.header
import io.ktor.client.request.prepareGet
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.HttpHeaders
import io.ktor.http.isSuccess
import io.ktor.utils.io.readBuffer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.io.readByteArray
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.slf4j.LoggerFactory
import java.io.Closeable
import java.net.URI
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

private const val MAX_ANSWER = 4 * 1024 * 1024
private const val MAX_COVER = 2 * 1024 * 1024
private const val MAX_REDIRECTS = 4

private val log = LoggerFactory.getLogger(Catalogues::class.java)

/** Something wrong with what a catalogue sent. The message is safe to log. */
private class CatalogueException(message: String) : Exception(message)

/** What came of a search. */
sealed interface SearchOutcome {
    /** [incomplete] if one of the catalogues failed. */
    data class Answered(val books: List<CatalogueBook>, val source: String?, val incomplete: Boolean) : SearchOutcome

    /** Every catalogue failed. */
    data object Unavailable : SearchOutcome
}

/** The outside catalogues, asked at the same time. */
class Catalogues(engine: HttpClientEngine, googleKey: String?, private val timeout: Duration = 5.seconds) : Closeable {
    private val catalogues: List<Catalogue> = listOfNotNull(OpenLibrary, googleKey?.let(::GoogleBooks))

    // Redirects are followed by hand, to check where they lead.
    private val http = HttpClient(engine) { followRedirects = false }

    suspend fun search(text: String, language: String?, currentYear: Int): SearchOutcome {
        val query = catalogueQuery(text, language)
        // Nothing but punctuation is in no catalogue.
        if (query is CatalogueQuery.Words && query.text.isEmpty()) return SearchOutcome.Answered(emptyList(), source = null, incomplete = false)
        val (answers, pageCount) = coroutineScope {
            val answers = catalogues.map { async { ask(it, query, currentYear) } }
            val pageCounts = catalogues.map { async { (query as? CatalogueQuery.Isbn)?.let { isbn -> pageCount(it, isbn.isbn13) } } }
            answers.awaitAll() to pageCounts.awaitAll().firstNotNullOfOrNull { it }
        }
        val found = answers.filterNotNull()
        if (found.isEmpty()) return SearchOutcome.Unavailable
        val books = when (query) {
            is CatalogueQuery.Isbn -> listOfNotNull(sameEdition(found.flatten(), pageCount))
            is CatalogueQuery.Words -> bestFirst(found, query.text)
        }
        return SearchOutcome.Answered(
            books.mapNotNull { it.withTypicalPageCount().tidied(currentYear) },
            source = catalogues.filterIndexed { index, _ -> !answers[index].isNullOrEmpty() }
                .joinToString(" and ") { it.name }.ifEmpty { null },
            incomplete = found.size < catalogues.size,
        )
    }

    /** What one catalogue finds; null if it fails. */
    private suspend fun ask(catalogue: Catalogue, query: CatalogueQuery, currentYear: Int): List<CatalogueBook>? =
        attempt("Searching ${catalogue.name}", timeout) {
            catalogue.parse(json(catalogue.searchUrl(query), catalogue), query).mapNotNull { it.tidied(currentYear) }
        }

    private suspend fun pageCount(catalogue: Catalogue, isbn13: String): Int? {
        val url = catalogue.pageCountUrl(isbn13) ?: return null
        // In a list, because not knowing it is no failure.
        return attempt("Asking ${catalogue.name} for a number of pages", timeout) {
            listOfNotNull(catalogue.parsePageCount(json(url, catalogue), isbn13))
        }?.firstOrNull()
    }

    private suspend fun json(url: String, catalogue: Catalogue): JsonObject =
        Json.parseToJsonElement(get(url, catalogue.searchHeaders) { it.body(MAX_ANSWER) }.decodeToString()).jsonObject

    /** Fetches the cover a [CatalogueBook] names; null if there is no such cover or it cannot be had. */
    suspend fun cover(cover: String, small: Boolean = false): CoverImage? {
        val (catalogue, url) = catalogues.firstNotNullOfOrNull { source -> source.coverUrl(cover, small)?.let { source to it } }
            ?: return null
        // A cover takes several requests if it is kept elsewhere.
        return attempt("Fetching a cover from ${catalogue.name}", timeout * 2) {
            val bytes = download(url, catalogue)
            coverImage(bytes) ?: throw CatalogueException("Not an image")
        }
    }

    private suspend fun download(start: String, catalogue: Catalogue): ByteArray {
        var url = start
        repeat(MAX_REDIRECTS + 1) {
            var next: String? = null
            val bytes = get(url, emptyMap()) { response ->
                val location = response.headers[HttpHeaders.Location]
                if (response.status.value in 300..399 && location != null) {
                    next = redirectTarget(url, location, catalogue)
                    null
                } else {
                    response.body(MAX_COVER)
                }
            }
            if (bytes != null) return bytes
            url = checkNotNull(next)
        }
        throw CatalogueException("Too many redirects")
    }

    private suspend fun <T> get(url: String, headers: Map<String, String>, read: suspend (HttpResponse) -> T): T =
        http.prepareGet(url) {
            header(HttpHeaders.UserAgent, "Bookshelf")
            headers.forEach { (name, value) -> header(name, value) }
        }.execute { read(it) }

    override fun close() = http.close()
}

private fun CatalogueBook.tidied(currentYear: Int): CatalogueBook? =
    details.tidied().withoutProblems(currentYear)?.let { copy(details = it) }

private fun CatalogueBook.withTypicalPageCount() = copy(details = details.copy(pageCount = details.pageCount ?: typicalPageCount))

private suspend fun HttpResponse.body(limit: Int): ByteArray {
    if (!status.isSuccess()) throw CatalogueException("Status ${status.value}")
    val bytes = bodyAsChannel().readBuffer(limit + 1L).readByteArray()
    if (bytes.size > limit) throw CatalogueException("Larger than $limit bytes")
    return bytes
}

/** Where a cover has moved, always over HTTPS. Throws if that is not one of the catalogue's own hosts. */
private fun redirectTarget(from: String, location: String, catalogue: Catalogue): String {
    val target = URI(from).resolve(location)
    val isTrusted = target.scheme in setOf("http", "https") && target.port == -1 && target.userInfo == null &&
        target.host?.lowercase()?.let(catalogue::hostsCovers) == true
    if (!isTrusted) throw CatalogueException("Redirected elsewhere")
    return "https://${target.host}${target.rawPath}${target.rawQuery?.let { "?$it" }.orEmpty()}"
}

/** Runs [block] and returns null if it fails or takes too long. */
private suspend fun <T : Any> attempt(what: String, limit: Duration, block: suspend () -> T): T? = try {
    withTimeoutOrNull(limit) { block() } ?: null.also { log.warn("{} took too long", what) }
} catch (e: Exception) {
    // If this request itself was cancelled, there is nobody left to answer.
    if (e is CancellationException) currentCoroutineContext().ensureActive()
    log.warn("{} failed: {}", what, e.reason())
    null
}

/** Exceptions from elsewhere may quote the request, so only their type is told. */
private fun Exception.reason() = if (this is CatalogueException) message else this::class.simpleName

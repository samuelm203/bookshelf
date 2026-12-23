package bookshelf

import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.acceptLanguageItems
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate
import java.util.Locale

private const val MAX_QUERY = 200

@Serializable
private data class SearchResponse(
    val results: List<SearchResult>,
    /** Names of the catalogues the results are from; null without results. */
    val source: String?,
    /** Whether a catalogue failed, so that there may be more to find. */
    val incomplete: Boolean,
)

@Serializable
private data class SearchResult(val details: BookDetails, val cover: String?)

private val languages = Locale.getISOLanguages().toSet()

/** The first language of the browser, as an ISO 639-1 code. */
private fun ApplicationCall.preferredLanguage(): String? =
    request.acceptLanguageItems().firstOrNull()?.value?.substringBefore('-')?.lowercase()?.takeIf { it in languages }

/** Lets the Owner, and nobody else, look for Books in the catalogues. */
fun Route.catalogueSearch(catalogues: Catalogues, sessions: Sessions, clock: Clock) {
    get("/catalogue/search") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val query = call.request.queryParameters["q"].orEmpty().trim()
        val problem = when {
            query.isEmpty() -> "Enter a title, an author or an ISBN."
            query.length > MAX_QUERY -> "Use at most $MAX_QUERY characters."
            isMistypedIsbn(query) -> "This is not a valid ISBN. Check it for typos."
            else -> null
        }
        if (problem != null) return@get call.respond(HttpStatusCode.BadRequest, ProblemsResponse(mapOf("q" to problem)))

        when (val outcome = catalogues.search(query, call.preferredLanguage(), currentYear = LocalDate.now(clock).year)) {
            is SearchOutcome.Answered -> call.respond(
                SearchResponse(outcome.books.map { SearchResult(it.details, it.cover) }, outcome.source, outcome.incomplete),
            )
            SearchOutcome.Unavailable -> call.respond(HttpStatusCode.ServiceUnavailable)
        }
    }

    // The Owner's browser gets even the covers of search results from here, never from the catalogues.
    get("/catalogue/covers/{cover}") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val cover = catalogues.cover(call.parameters["cover"].orEmpty(), small = true)
            ?: return@get call.respond(HttpStatusCode.NotFound)
        call.response.header(HttpHeaders.CacheControl, "private, max-age=86400")
        call.respondCover(cover)
    }
}

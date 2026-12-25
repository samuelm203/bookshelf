// What is unrated or not for a Visitor is left out of the JSON, which needs EncodeDefault.
@file:OptIn(ExperimentalSerializationApi::class)

package bookshelf

import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.put
import io.ktor.server.routing.route
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate

/** Quotes on the shelf: one for so many Books. */
private const val BOOKS_PER_QUOTE = 12

/** Everyone sees which Books are being read, named by their ids. A paused one is not among them. */
@Serializable
private data class ShelfResponse(val books: List<ShelfBook>, val reading: List<Long>)

@Serializable
private data class ShelfQuotesResponse(val quotes: List<ShelfQuote>)

@Serializable
private data class ShelfQuote(val bookId: Long, val text: String)

/** Everyone sees cover, title and authors. The rest is left out for a Visitor. */
@Serializable
private data class ShelfBook(
    val id: Long,
    val title: String,
    val authors: List<String>,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val status: Status? = null,
    val hasCover: Boolean,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val rating: Int? = null,
)

@Serializable
private data class BookResponse(
    val id: Long,
    val title: String,
    val authors: List<String>,
    val isbn: String?,
    val firstPublished: Int?,
    val publisher: String?,
    val language: String?,
    val pageCount: Int?,
    val status: Status,
    val hasCover: Boolean,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val rating: Int? = null,
)

@Serializable
data class ProblemsResponse(val errors: Map<String, String>)

@Serializable
private data class DuplicatesResponse(val duplicates: List<Duplicate>)

@Serializable
private data class Duplicate(val id: Long, val title: String, val authors: List<String>)

fun Route.books(
    store: BookStore,
    reads: ReadStore,
    covers: CoverStore,
    quotes: QuoteStore,
    catalogues: Catalogues,
    sessions: Sessions,
    clock: Clock,
) {
    get("/shelf") {
        val isOwner = call.isOwner(sessions)
        val readsByBook = reads.byBook()
        val covered = covers.bookIds()
        val books = store.all()
        call.respond(
            ShelfResponse(
                books = books.map {
                    val ofBook = readsByBook[it.id].orEmpty()
                    ShelfBook(
                        id = it.id,
                        title = it.details.title,
                        authors = it.details.authors,
                        status = if (isOwner) ofBook.bookStatus() else null,
                        hasCover = it.id in covered,
                        rating = if (isOwner) ofBook.bookRating() else null,
                    )
                },
                reading = books.map { it.id }.filter { readsByBook[it].orEmpty().bookStatus() == Status.READING },
            ),
        )
    }

    // Apart from the shelf, which is loaded again now and then, while the choice should stay as long as someone reads it.
    get("/shelf/quotes") {
        val count = (store.all().size / BOOKS_PER_QUOTE).coerceAtLeast(1)
        call.respond(ShelfQuotesResponse(quotes.public().shuffled().take(count).map { ShelfQuote(it.bookId, it.text) }))
    }

    post("/books") {
        val details = call.receiveDetails(clock) ?: return@post
        val result = store.add(details, call.allowsDuplicate())
        // The Book is saved by now, so a cover that cannot be fetched does not get in its way.
        val hasCover = result is SaveResult.Saved &&
            call.request.queryParameters["cover"]?.let { catalogues.cover(it) }?.let { covers.save(result.book.id, it) } ?: false
        call.respondSaved(result, reads, hasCover, HttpStatusCode.Created)
    }

    route("/books/{id}") {
        get {
            // Checked first, so that a Visitor cannot tell which Books exist.
            if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
            val book = call.bookId()?.let { store.find(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            call.respond(book.toResponse(reads.of(book.id), covers.has(book.id)))
        }

        put {
            val id = call.bookId()?.let { store.find(it) }?.id ?: return@put call.respond(HttpStatusCode.NotFound)
            val details = call.receiveDetails(clock) ?: return@put
            call.respondSaved(store.edit(id, details, call.allowsDuplicate()), reads, covers.has(id), HttpStatusCode.OK)
        }

        delete {
            call.respondRemoval(call.bookId()?.let { store.remove(it, call.discardsTimer()) })
        }
    }
}

fun ApplicationCall.bookId(): Long? = parameters["id"]?.toLongOrNull()

/** Reads valid details, or answers the request with what is wrong and returns null. */
private suspend fun ApplicationCall.receiveDetails(clock: Clock): BookDetails? {
    val details = receive<BookDetails>().tidied()
    val problems = details.problems(currentYear = LocalDate.now(clock).year)
    if (problems.isEmpty()) return details
    respond(HttpStatusCode.BadRequest, ProblemsResponse(problems))
    return null
}

/** Whether the Owner has seen the warning about duplicates and wants to save anyway. */
private fun ApplicationCall.allowsDuplicate() = request.queryParameters["allowDuplicate"] == "true"

/** Whether the Owner has seen that a running Timer is lost and wants to go on. */
fun ApplicationCall.discardsTimer() = request.queryParameters["discardTimer"] == "true"

suspend fun ApplicationCall.respondRemoval(removal: Removal?) = respond(
    when (removal) {
        Removal.DONE -> HttpStatusCode.NoContent
        Removal.TIMER_RUNS -> HttpStatusCode.Conflict
        Removal.NOT_FOUND, null -> HttpStatusCode.NotFound
    },
)

private suspend fun ApplicationCall.respondSaved(
    result: SaveResult,
    reads: ReadStore,
    hasCover: Boolean,
    status: HttpStatusCode,
) = when (result) {
    is SaveResult.Saved -> respond(status, result.book.toResponse(reads.of(result.book.id), hasCover))
    is SaveResult.Duplicates -> respondDuplicates(result.books, HttpStatusCode.Conflict)
    SaveResult.NotFound -> respond(HttpStatusCode.NotFound)
    is SaveResult.Repeated -> respond(HttpStatusCode.NoContent)
}

suspend fun ApplicationCall.respondDuplicates(books: List<Book>, status: HttpStatusCode) =
    respond(status, DuplicatesResponse(books.map { Duplicate(it.id, it.details.title, it.details.authors) }))

private fun Book.toResponse(reads: List<Read>, hasCover: Boolean) = with(details) {
    BookResponse(
        id, title, authors, isbn, firstPublished, publisher, language, pageCount,
        reads.bookStatus(), hasCover, reads.bookRating(),
    )
}

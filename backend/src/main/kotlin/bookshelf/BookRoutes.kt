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
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate

@Serializable
private enum class Status {
    @SerialName("want-to-read") WANT_TO_READ,
}

@Serializable
private data class ShelfResponse(val books: List<ShelfBook>)

@Serializable
private data class ShelfBook(val id: Long, val title: String, val authors: List<String>, val status: Status, val hasCover: Boolean)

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
)

@Serializable
data class ProblemsResponse(val errors: Map<String, String>)

@Serializable
private data class DuplicatesResponse(val duplicates: List<Duplicate>)

@Serializable
private data class Duplicate(val id: Long, val title: String, val authors: List<String>)

fun Route.books(store: BookStore, covers: CoverStore, catalogues: Catalogues, clock: Clock) {
    get("/shelf") {
        val covered = covers.bookIds()
        call.respond(ShelfResponse(store.all().map { ShelfBook(it.id, it.details.title, it.details.authors, it.status(), it.id in covered) }))
    }

    post("/books") {
        val details = call.receiveDetails(clock) ?: return@post
        val result = store.add(details, call.allowsDuplicate())
        // The Book is saved by now, so a cover that cannot be fetched does not get in its way.
        val hasCover = result is SaveResult.Saved &&
            call.request.queryParameters["cover"]?.let { catalogues.cover(it) }?.let { covers.save(result.book.id, it) } ?: false
        call.respondSaved(result, HttpStatusCode.Created, hasCover)
    }

    route("/books/{id}") {
        get {
            val book = call.bookId()?.let { store.find(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            call.respond(book.toResponse(covers.has(book.id)))
        }

        put {
            val id = call.bookId()?.let { store.find(it) }?.id ?: return@put call.respond(HttpStatusCode.NotFound)
            val details = call.receiveDetails(clock) ?: return@put
            call.respondSaved(store.edit(id, details, call.allowsDuplicate()), HttpStatusCode.OK, covers.has(id))
        }

        delete {
            val removed = call.bookId()?.let { store.remove(it) } ?: false
            call.respond(if (removed) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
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

private suspend fun ApplicationCall.respondSaved(result: SaveResult, status: HttpStatusCode, hasCover: Boolean) = when (result) {
    is SaveResult.Saved -> respond(status, result.book.toResponse(hasCover))
    is SaveResult.Duplicates ->
        respond(HttpStatusCode.Conflict, DuplicatesResponse(result.books.map { Duplicate(it.id, it.details.title, it.details.authors) }))
    SaveResult.NotFound -> respond(HttpStatusCode.NotFound)
}

/** Derived rather than stored: a Book without a Read is one the Owner wants to read. */
private fun Book.status() = Status.WANT_TO_READ

private fun Book.toResponse(hasCover: Boolean) = with(details) {
    BookResponse(id, title, authors, isbn, firstPublished, publisher, language, pageCount, status(), hasCover)
}

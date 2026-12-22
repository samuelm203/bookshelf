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
private data class ShelfBook(val id: Long, val title: String, val authors: List<String>, val status: Status)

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
)

@Serializable
private data class ProblemsResponse(val errors: Map<String, String>)

@Serializable
private data class DuplicatesResponse(val duplicates: List<Duplicate>)

@Serializable
private data class Duplicate(val id: Long, val title: String, val authors: List<String>)

fun Route.books(store: BookStore, clock: Clock) {
    get("/shelf") {
        call.respond(ShelfResponse(store.all().map { ShelfBook(it.id, it.details.title, it.details.authors, it.status()) }))
    }

    post("/books") {
        val details = call.receiveDetails(clock) ?: return@post
        if (call.warnedAboutDuplicates(store, details)) return@post
        call.respond(HttpStatusCode.Created, store.add(details).toResponse())
    }

    route("/books/{id}") {
        get {
            val book = call.bookId()?.let { store.find(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            call.respond(book.toResponse())
        }

        put {
            val id = call.bookId()?.let { store.find(it) }?.id ?: return@put call.respond(HttpStatusCode.NotFound)
            val details = call.receiveDetails(clock) ?: return@put
            if (call.warnedAboutDuplicates(store, details, except = id)) return@put
            val book = store.edit(id, details) ?: return@put call.respond(HttpStatusCode.NotFound)
            call.respond(book.toResponse())
        }

        delete {
            val removed = call.bookId()?.let { store.remove(it) } ?: false
            call.respond(if (removed) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
        }
    }
}

private fun ApplicationCall.bookId(): Long? = parameters["id"]?.toLongOrNull()

/** Reads valid details, or answers the request with what is wrong and returns null. */
private suspend fun ApplicationCall.receiveDetails(clock: Clock): BookDetails? {
    val details = receive<BookDetails>().tidied()
    val problems = details.problems(currentYear = LocalDate.now(clock).year)
    if (problems.isEmpty()) return details
    respond(HttpStatusCode.BadRequest, ProblemsResponse(problems))
    return null
}

/** Answers the request with the duplicates, unless there are none or the Owner accepts them. */
private suspend fun ApplicationCall.warnedAboutDuplicates(store: BookStore, details: BookDetails, except: Long? = null): Boolean {
    if (request.queryParameters["allowDuplicate"] == "true") return false
    val duplicates = store.duplicatesOf(details, except)
    if (duplicates.isEmpty()) return false
    respond(HttpStatusCode.Conflict, DuplicatesResponse(duplicates.map { Duplicate(it.id, it.details.title, it.details.authors) }))
    return true
}

/** Derived rather than stored: a Book without a Read is one the Owner wants to read. */
private fun Book.status() = Status.WANT_TO_READ

private fun Book.toResponse() = with(details) {
    BookResponse(id, title, authors, isbn, firstPublished, publisher, language, pageCount, status())
}

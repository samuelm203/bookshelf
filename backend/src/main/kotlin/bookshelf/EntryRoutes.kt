package bookshelf

import io.ktor.http.HttpStatusCode
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.post
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate

/** One of many Books that are added in a row: a new Book, or another Read of the one with [bookId]. */
@Serializable
private data class Entry(
    val bookId: Long? = null,
    val details: BookDetails = BookDetails(),
    /** Name of a cover in a catalogue. */
    val cover: String? = null,
    /** An ISO date, or only a year. Without it, a new Book becomes Want to Read. */
    val finishedOn: String? = null,
    val rating: Int? = null,
) {
    fun tidied() = copy(details = details.tidied(), finishedOn = finishedOn?.trim()?.ifEmpty { null })

    /** What is wrong with this tidied entry, by field; empty if nothing is. */
    fun problems(clock: Clock): Map<String, String> = buildMap {
        if (bookId == null) putAll(details.problems(currentYear = LocalDate.now(clock).year))
        if (finishedOn != null) FinishDate.problem(finishedOn, clock)?.let { put("finishedOn", it) }
        when {
            rating == null -> {}
            rating !in 1..5 -> put("rating", "Choose 1 to 5 stars.")
            finishedOn == null -> put("rating", "Only a finished read can have a rating.")
        }
    }
}

@Serializable
private data class EntryResponse(val bookId: Long?, val hasCover: Boolean)

fun Route.entries(books: BookStore, reads: ReadStore, covers: CoverStore, catalogues: Catalogues, clock: Clock) {
    post("/entries") {
        val entry = call.receive<Entry>().tidied()
        val problems = entry.problems(clock)
        if (problems.isNotEmpty()) return@post call.respond(HttpStatusCode.BadRequest, ProblemsResponse(problems))
        val finishedOn = entry.finishedOn?.let(FinishDate::parse)

        if (entry.bookId != null) {
            val book = books.find(entry.bookId) ?: return@post call.respond(HttpStatusCode.NotFound)
            // The Book may be removed in the meantime.
            val isKept = finishedOn == null || reads.recordOnce(book.id, finishedOn, entry.rating, call.entryKey)
            if (!isKept) return@post call.respond(HttpStatusCode.NotFound)
            return@post call.respond(EntryResponse(book.id, covers.has(book.id)))
        }

        // The Book and its Read are saved together or not at all, so that a failed entry can simply be sent again.
        val result = books.add(entry.details, allowDuplicate = false, call.entryKey) { id ->
            if (finishedOn != null) insertFinishedRead(id, finishedOn, entry.rating)
        }
        when (result) {
            is SaveResult.Saved -> {
                val id = result.book.id
                val hasCover = entry.cover?.let { catalogues.cover(it) }?.let { covers.save(id, it) } ?: false
                call.respond(HttpStatusCode.Created, EntryResponse(id, hasCover))
            }
            is SaveResult.Duplicates -> call.respondDuplicates(result.books, HttpStatusCode.Conflict)
            SaveResult.NotFound -> call.respond(HttpStatusCode.NotFound)
            is SaveResult.Repeated -> {
                val id = result.book?.id
                call.respond(EntryResponse(id, id != null && covers.has(id)))
            }
        }
    }

    // Tells before saving which Books on the shelf are probably the same as the given one.
    post("/books/duplicates") {
        call.respondDuplicates(books.duplicatesOf(call.receive<BookDetails>().tidied()), HttpStatusCode.OK)
    }
}

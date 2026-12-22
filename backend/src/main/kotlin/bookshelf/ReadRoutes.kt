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
import java.time.format.DateTimeParseException

private val EARLIEST_DATE = LocalDate.of(1900, 1, 1)

/** Status of a Book or, except for Want to Read, of a Read. Derived rather than stored. */
@Serializable
enum class Status {
    @SerialName("want-to-read") WANT_TO_READ,
    @SerialName("reading") READING,
    @SerialName("paused") PAUSED,
    @SerialName("finished") FINISHED,
}

fun Read.status() = when {
    !isOpen -> Status.FINISHED
    paused -> Status.PAUSED
    else -> Status.READING
}

/** Status of a Book with these Reads: an open one counts before any finished ones. */
fun List<Read>.bookStatus() = (find { it.isOpen } ?: firstOrNull())?.status() ?: Status.WANT_TO_READ

@Serializable
private data class ReadsResponse(val reads: List<ReadResponse>)

@Serializable
private data class ReadResponse(val id: Long, val status: Status, val startedOn: String?, val finishedOn: String?)

/** Dates as entered, in ISO form. Which of them are needed depends on the request. */
@Serializable
private data class ReadDates(val startedOn: String? = null, val finishedOn: String? = null) {
    fun tidied() = ReadDates(startedOn?.trim()?.ifEmpty { null }, finishedOn?.trim()?.ifEmpty { null })

    /** What is wrong with these tidied dates, by field; empty if nothing is. */
    fun problems(required: String?, clock: Clock): Map<String, String> = buildMap {
        for ((field, text) in mapOf("startedOn" to startedOn, "finishedOn" to finishedOn)) {
            if (text != null || field == required) dateProblem(text, clock)?.let { put(field, it) }
        }
    }
}

private fun dateProblem(text: String?, clock: Clock): String? {
    if (text == null) return "Enter a date."
    val date = try {
        LocalDate.parse(text)
    } catch (_: DateTimeParseException) {
        return "Enter a valid date."
    }
    return when {
        date < EARLIEST_DATE -> "Enter a date from ${EARLIEST_DATE.year} or later."
        // The Owner's day may be ahead of the server's, but by no more than one.
        date > LocalDate.now(clock).plusDays(1) -> "This date is in the future."
        else -> null
    }
}

fun Route.reads(books: BookStore, reads: ReadStore, clock: Clock) {
    route("/books/{id}/reads") {
        get {
            val book = call.id()?.let { books.find(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            call.respond(ReadsResponse(reads.of(book.id).map { it.toResponse() }))
        }

        post {
            val dates = call.receiveDates(required = "startedOn", clock) ?: return@post
            call.respondToChange(HttpStatusCode.Created) { reads.start(it, LocalDate.parse(dates.startedOn)) }
        }
    }

    post("/books/{id}/past-reads") {
        val dates = call.receiveDates(required = "finishedOn", clock) ?: return@post
        call.respondToChange(HttpStatusCode.Created) {
            reads.record(it, dates.startedOn?.let(LocalDate::parse), LocalDate.parse(dates.finishedOn))
        }
    }

    route("/reads/{id}") {
        put {
            // Whether a start date is needed depends on the Read.
            val dates = call.receiveDates(required = null, clock) ?: return@put
            call.respondToChange { reads.correct(it, dates.startedOn?.let(LocalDate::parse), dates.finishedOn?.let(LocalDate::parse)) }
        }

        post("/pause") { call.respondToChange { reads.setPaused(it, true) } }

        post("/resume") { call.respondToChange { reads.setPaused(it, false) } }

        post("/finish") {
            val dates = call.receiveDates(required = "finishedOn", clock) ?: return@post
            call.respondToChange { reads.finish(it, LocalDate.parse(dates.finishedOn)) }
        }

        delete {
            val deleted = call.id()?.let { reads.delete(it) } ?: false
            call.respond(if (deleted) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
        }
    }
}

private fun ApplicationCall.id(): Long? = parameters["id"]?.toLongOrNull()

/** Reads valid dates, or answers the request with what is wrong and returns null. */
private suspend fun ApplicationCall.receiveDates(required: String?, clock: Clock): ReadDates? {
    val dates = receive<ReadDates>().tidied()
    val problems = dates.problems(required, clock)
    if (problems.isEmpty()) return dates
    respond(HttpStatusCode.BadRequest, ProblemsResponse(problems))
    return null
}

/** Makes the change to the Book or Read in the path and answers with what became of it. */
private suspend fun ApplicationCall.respondToChange(
    success: HttpStatusCode = HttpStatusCode.OK,
    change: suspend (Long) -> ReadChange,
) = when (val result = id()?.let { change(it) } ?: ReadChange.NotFound) {
    is ReadChange.Done -> respond(success, result.read.toResponse())
    is ReadChange.Invalid -> respond(HttpStatusCode.BadRequest, ProblemsResponse(result.problems))
    ReadChange.NotFound -> respond(HttpStatusCode.NotFound)
    ReadChange.Conflict -> respond(HttpStatusCode.Conflict)
}

private fun Read.toResponse() = ReadResponse(id, status(), startedOn?.toString(), finishedOn?.toString())

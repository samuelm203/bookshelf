// Unrated Reads and Books leave the rating out of the JSON, which needs EncodeDefault.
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
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import java.time.Clock
import java.time.LocalDate
import java.time.format.DateTimeParseException

val EARLIEST_DATE: LocalDate = LocalDate.of(1900, 1, 1)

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

/** The Rating a Book shows: that of its most recently finished Read, given Reads newest first. */
fun List<Read>.bookRating() = firstOrNull { !it.isOpen }?.rating

@Serializable
private data class ReadsResponse(val reads: List<ReadResponse>)

@Serializable
private data class ReadResponse(
    val id: Long,
    val status: Status,
    val startedOn: String?,
    val finishedOn: String?,
    /** Left out while unrated. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val rating: Int? = null,
)

/** Taken as any JSON value, so that what is not a whole number is answered like any other wrong entry. */
@Serializable
private data class RatingInput(val rating: JsonElement? = null) {
    fun stars(): Int? = (rating as? JsonPrimitive)?.takeUnless { it.isString }?.intOrNull?.takeIf { it in 1..5 }
}

/** Dates as entered, in ISO form. Which of them are needed, and whether a year will do, depends on the request. */
@Serializable
private data class ReadDates(val startedOn: String? = null, val finishedOn: String? = null) {
    fun tidied() = ReadDates(startedOn?.trim()?.ifEmpty { null }, finishedOn?.trim()?.ifEmpty { null })

    /** What is wrong with these tidied dates, by field; empty if nothing is. */
    fun problems(required: String?, mayBeYear: Boolean, clock: Clock): Map<String, String> = buildMap {
        if (startedOn != null || required == "startedOn") dateProblem(startedOn, clock)?.let { put("startedOn", it) }
        if (finishedOn != null || required == "finishedOn") {
            val problem = if (mayBeYear) FinishDate.problem(finishedOn, clock) else dateProblem(finishedOn, clock)
            problem?.let { put("finishedOn", it) }
        }
    }
}

fun dateProblem(text: String?, clock: Clock): String? {
    if (text == null) return "Enter a date."
    val date = try {
        LocalDate.parse(text)
    } catch (_: DateTimeParseException) {
        return "Enter a valid date."
    }
    return when {
        date < EARLIEST_DATE -> "Enter a date from ${EARLIEST_DATE.year} or later."
        date > latestDate(clock) -> "This date is in the future."
        else -> null
    }
}

/** The Owner's day may be ahead of the server's, but by no more than one. */
fun latestDate(clock: Clock): LocalDate = LocalDate.now(clock).plusDays(1)

fun Route.reads(books: BookStore, reads: ReadStore, sessions: Sessions, clock: Clock) {
    route("/books/{id}/reads") {
        get {
            if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
            val book = call.id()?.let { books.find(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            call.respond(ReadsResponse(reads.of(book.id).map { it.toResponse() }))
        }

        post {
            val dates = call.receiveDates(required = "startedOn", clock) ?: return@post
            call.respondToChange(HttpStatusCode.Created) { reads.start(it, LocalDate.parse(dates.startedOn)) }
        }
    }

    post("/books/{id}/past-reads") {
        val dates = call.receiveDates(required = "finishedOn", clock, mayBeYear = true) ?: return@post
        call.respondToChange(HttpStatusCode.Created) {
            reads.record(it, dates.startedOn?.let(LocalDate::parse), FinishDate.parse(dates.finishedOn!!))
        }
    }

    route("/reads/{id}") {
        put {
            // Whether a start date is needed depends on the Read.
            val dates = call.receiveDates(required = null, clock, mayBeYear = true) ?: return@put
            call.respondToChange {
                reads.correct(it, dates.startedOn?.let(LocalDate::parse), dates.finishedOn?.let(FinishDate::parse))
            }
        }

        post("/pause") { call.respondToChange { reads.setPaused(it, true) } }

        post("/resume") { call.respondToChange { reads.setPaused(it, false) } }

        post("/finish") {
            val dates = call.receiveDates(required = "finishedOn", clock) ?: return@post
            call.respondToChange { reads.finish(it, LocalDate.parse(dates.finishedOn)) }
        }

        post("/reopen") { call.respondToChange { reads.reopen(it) } }

        put("/rating") {
            val stars = call.receive<RatingInput>().stars() ?: return@put call.respond(
                HttpStatusCode.BadRequest,
                ProblemsResponse(mapOf("rating" to "Choose 1 to 5 stars.")),
            )
            call.respondToChange { reads.rate(it, stars) }
        }

        delete("/rating") { call.respondToChange { reads.rate(it, null) } }

        delete {
            val deleted = call.id()?.let { reads.delete(it) } ?: false
            call.respond(if (deleted) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
        }
    }
}

private fun ApplicationCall.id(): Long? = parameters["id"]?.toLongOrNull()

/** Reads valid dates, or answers the request with what is wrong and returns null. */
private suspend fun ApplicationCall.receiveDates(required: String?, clock: Clock, mayBeYear: Boolean = false): ReadDates? {
    val dates = receive<ReadDates>().tidied()
    val problems = dates.problems(required, mayBeYear, clock)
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

private fun Read.toResponse() = ReadResponse(id, status(), startedOn?.toString(), finishedOn?.toString(), rating)

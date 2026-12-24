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
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate

/** The most pages a Book can have. */
private const val MAX_PAGE = 100_000

private const val MAX_MINUTES = 24 * 60

@Serializable
private data class ReadingSessionsResponse(val sessions: List<ReadingSessionResponse>, val minutesLeft: Int?)

/** [page] or [percentage] is what was entered; the other two add what is converted from it. */
@Serializable
private data class ReadingSessionResponse(
    val id: Long,
    val date: String,
    val page: Int?,
    val percentage: Int?,
    val atPage: Int?,
    val atPercentage: Int?,
    val pagesRead: Int?,
    val minutes: Int?,
)

/** What the Owner enters. The numbers are read as decimals, so that a fraction can be named as a problem. */
@Serializable
data class ReadingSessionDetails(
    val date: String? = null,
    val page: Double? = null,
    val percentage: Double? = null,
    val minutes: Double? = null,
) {
    fun tidied() = copy(date = date?.trim()?.ifEmpty { null })

    /** What is wrong with these tidied details, by field; empty if nothing is. */
    fun problems(clock: Clock): Map<String, String> = buildMap {
        dateProblem(date, clock)?.let { put("date", it) }
        when {
            page == null && percentage == null -> put("page", "Enter a page or a percentage.")
            page != null && percentage != null -> put("percentage", "Enter a page or a percentage, not both.")
            page != null && !page.isWholeIn(0..MAX_PAGE) -> put("page", "Enter a whole page number from 0 to $MAX_PAGE.")
            percentage != null && !percentage.isWholeIn(0..100) -> put("percentage", "Enter a whole number from 0 to 100.")
        }
        if (minutes != null && !minutes.isWholeIn(1..MAX_MINUTES)) {
            put("minutes", "Enter whole minutes from 1 to $MAX_MINUTES, or leave this empty.")
        }
    }

    val end get() = Position(page?.toInt(), percentage?.toInt())
}

private fun Double.isWholeIn(range: IntRange) = this % 1 == 0.0 && this >= range.first && this <= range.last

fun Route.readingSessions(store: ReadingSessionStore, sessions: Sessions, clock: Clock) {
    route("/reads/{id}/reading-sessions") {
        get {
            // Private, unlike the Read itself.
            if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
            val progress = call.idOf("id")?.let { store.progressOf(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            call.respond(ReadingSessionsResponse(progress.sessions.map { it.toResponse() }, progress.minutesLeft))
        }

        post {
            val readId = call.idOf("id") ?: return@post call.respond(HttpStatusCode.NotFound)
            val details = call.receiveDetails(clock) ?: return@post
            val added = store.add(readId, LocalDate.parse(details.date), details.end, details.minutes?.toInt(), call.entryKey)
            call.respondTo(added, HttpStatusCode.Created)
        }

        route("/{sessionId}") {
            put {
                val readId = call.idOf("id") ?: return@put call.respond(HttpStatusCode.NotFound)
                val id = call.idOf("sessionId") ?: return@put call.respond(HttpStatusCode.NotFound)
                val details = call.receiveDetails(clock) ?: return@put
                call.respondTo(store.correct(readId, id, LocalDate.parse(details.date), details.end, details.minutes?.toInt()))
            }

            delete {
                val readId = call.idOf("id") ?: return@delete call.respond(HttpStatusCode.NotFound)
                val id = call.idOf("sessionId") ?: return@delete call.respond(HttpStatusCode.NotFound)
                call.respond(if (store.remove(readId, id)) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
            }
        }
    }
}

private fun ApplicationCall.idOf(parameter: String): Long? = parameters[parameter]?.toLongOrNull()

/** Reads valid details, or answers the request with what is wrong and returns null. */
private suspend fun ApplicationCall.receiveDetails(clock: Clock): ReadingSessionDetails? {
    val details = receive<ReadingSessionDetails>().tidied()
    val problems = details.problems(clock)
    if (problems.isEmpty()) return details
    respond(HttpStatusCode.BadRequest, ProblemsResponse(problems))
    return null
}

suspend fun ApplicationCall.respondTo(change: SessionChange, success: HttpStatusCode = HttpStatusCode.OK) = when (change) {
    is SessionChange.Done -> respond(success, change.session.toResponse())
    is SessionChange.Invalid -> respond(HttpStatusCode.BadRequest, ProblemsResponse(change.problems))
    SessionChange.Repeated -> respond(HttpStatusCode.NoContent)
    SessionChange.NotFound -> respond(HttpStatusCode.NotFound)
    SessionChange.Conflict -> respond(HttpStatusCode.Conflict)
}

private fun RecordedSession.toResponse() = ReadingSessionResponse(
    session.id, session.date.toString(), session.end.page, session.end.percentage, position.page, position.percentage, pagesRead,
    session.minutes,
)

package bookshelf

import io.ktor.http.HttpStatusCode
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.Duration
import java.time.LocalDate

@Serializable
private data class TimerResponse(val timer: RunningTimerResponse?)

@Serializable
private data class RunningTimerResponse(
    val id: Long,
    val bookId: Long,
    val readId: Long,
    val title: String,
    val date: String,
    /** Rather than when it started, because the clock of a device may be wrong. */
    val elapsedSeconds: Long,
    val pageCount: Int?,
    /** How far the Read had got before, if that is known. */
    val page: Int?,
    val percentage: Int?,
)

@Serializable
private data class TimerDate(val date: String? = null)

/** What to do with the Read besides, as only the Owner knows whether the last page was the end. */
@Serializable
private enum class OutcomeInput(val outcome: Outcome) {
    @SerialName("finish") FINISH(Outcome.FINISH),
    @SerialName("pause") PAUSE(Outcome.PAUSE),
}

@Serializable
private data class StopRequest(val session: ReadingSessionDetails, val outcome: OutcomeInput? = null, val rating: Int? = null)

fun Route.timer(timers: TimerStore, sessions: Sessions, clock: Clock) {
    get("/timer") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        call.respond(TimerResponse(timers.running()?.toResponse(clock)))
    }

    post("/books/{id}/timer") {
        val bookId = call.bookId() ?: return@post call.respond(HttpStatusCode.NotFound)
        val date = call.receive<TimerDate>().date?.trim()
        dateProblem(date, clock)?.let { problem ->
            return@post call.respond(HttpStatusCode.BadRequest, ProblemsResponse(mapOf("date" to problem)))
        }
        when (timers.start(bookId, LocalDate.parse(date), clock.instant())) {
            TimerStart.STARTED -> call.respond(HttpStatusCode.Created, TimerResponse(timers.running()?.toResponse(clock)))
            TimerStart.NO_BOOK -> call.respond(HttpStatusCode.NotFound)
            TimerStart.ONE_RUNS_ALREADY -> call.respond(HttpStatusCode.Conflict)
        }
    }

    post("/timer/{id}/stop") {
        val id = call.parameters["id"]?.toLongOrNull() ?: return@post call.respond(HttpStatusCode.NotFound)
        val request = call.receive<StopRequest>()
        val details = request.session.tidied()
        val problems = buildMap {
            putAll(details.problems(clock))
            when {
                request.rating == null -> {}
                request.rating !in 1..5 -> put("rating", "Choose 1 to 5 stars.")
                request.outcome != OutcomeInput.FINISH -> put("rating", "Only a finished read can have a rating.")
            }
        }
        if (problems.isNotEmpty()) return@post call.respond(HttpStatusCode.BadRequest, ProblemsResponse(problems))
        call.respondTo(
            timers.stop(
                id, LocalDate.parse(details.date), details.end, details.minutes?.toInt(), request.outcome?.outcome, request.rating,
            ),
        )
    }

    delete("/timer/{id}") {
        val discarded = call.parameters["id"]?.toLongOrNull()?.let { timers.discard(it) } ?: false
        call.respond(if (discarded) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
    }
}

private fun RunningTimer.toResponse(clock: Clock) = RunningTimerResponse(
    timer.id,
    book.id,
    timer.readId,
    book.details.title,
    timer.date.toString(),
    Duration.between(timer.startedAt, clock.instant()).seconds.coerceAtLeast(0),
    book.details.pageCount,
    position?.page,
    position?.percentage,
)

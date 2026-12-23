package bookshelf

import io.ktor.http.HttpStatusCode
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.put
import io.ktor.server.routing.route
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import java.time.Clock
import java.time.LocalDate

private const val MAX_GOAL = 1000

@Serializable
private data class GoalsResponse(val goals: List<GoalResponse>)

/** [finished] counts like the Books of the year in the statistics. [ahead] is null for any year but the current one. */
@Serializable
private data class GoalResponse(val year: Int, val books: Int, val finished: Int, val ahead: Int?)

/** Taken as any JSON value, so that what is not a whole number is answered like any other wrong entry. */
@Serializable
private data class GoalInput(val books: JsonElement? = null) {
    fun count(): Int? = (books as? JsonPrimitive)?.takeUnless { it.isString }?.intOrNull?.takeIf { it in 1..MAX_GOAL }
}

fun Route.goals(goals: GoalStore, reads: ReadStore, sessions: Sessions, clock: Clock) {
    get("/goals") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val today = LocalDate.now(clock)
        val finished = reads.byBook().values.flatten().mapNotNull { it.finishedOn?.year }.groupingBy { it }.eachCount()
        call.respond(
            GoalsResponse(
                goals.all().map { goal ->
                    val count = finished[goal.year] ?: 0
                    GoalResponse(goal.year, goal.books, count, goal.ahead(count, today))
                },
            ),
        )
    }

    route("/goals/{year}") {
        put {
            // Next year's goal can be set as well.
            val year = call.parameters["year"]?.toIntOrNull()
                ?.takeIf { it in EARLIEST_DATE.year..LocalDate.now(clock).year + 1 }
                ?: return@put call.respond(HttpStatusCode.NotFound)
            val books = call.receive<GoalInput>().count() ?: return@put call.respond(
                HttpStatusCode.BadRequest,
                ProblemsResponse(mapOf("books" to "Enter a whole number from 1 to $MAX_GOAL.")),
            )
            goals.set(Goal(year, books))
            call.respond(HttpStatusCode.NoContent)
        }

        delete {
            val removed = call.parameters["year"]?.toIntOrNull()?.let { goals.remove(it) } ?: false
            call.respond(if (removed) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
        }
    }
}

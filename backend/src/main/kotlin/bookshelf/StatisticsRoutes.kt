package bookshelf

import io.ktor.http.HttpStatusCode
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate
import kotlin.math.roundToInt

@Serializable
private data class StatisticsResponse(
    val years: List<YearResponse>,
    val currentStreak: Int,
    val longestStreak: Int,
    val pace: Double?,
    val pagesPerHour: Double?,
)

@Serializable
private data class YearResponse(val year: Int, val books: Int, val pages: Int, val minutes: Int)

fun Route.statistics(
    books: BookStore,
    reads: ReadStore,
    readingSessions: ReadingSessionStore,
    sessions: Sessions,
    clock: Clock,
) {
    get("/statistics") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val pageCounts = books.all().associate { it.id to it.details.pageCount }
        val records = reads.byBook().flatMap { (bookId, ofBook) ->
            ofBook.map { ReadRecord(it.finishedOn, pageCounts[bookId], readingSessions.of(it.id).orEmpty()) }
        }
        val result = statistics(records, LocalDate.now(clock))
        call.respond(
            StatisticsResponse(
                result.years.map { YearResponse(it.year, it.books, it.pages, it.minutes) },
                result.streaks.current,
                result.streaks.longest,
                result.pace?.rounded(),
                result.pagesPerHour?.rounded(),
            ),
        )
    }
}

private fun Double.rounded() = (this * 10).roundToInt() / 10.0

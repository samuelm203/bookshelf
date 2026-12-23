package bookshelf

import java.time.LocalDate

/** A Read with what the statistics need of its Book and its Reading Sessions. */
data class ReadRecord(val finishedOn: FinishDate?, val pageCount: Int?, val sessions: List<RecordedSession>)

data class YearTotals(val year: Int, val books: Int, val pages: Int, val minutes: Int)

/** [current] is still alive if the last day with a session was yesterday, as today is not over yet. */
data class Streaks(val current: Int, val longest: Int)

data class Statistics(
    /** Newest first; only years in which something was read. */
    val years: List<YearTotals>,
    val streaks: Streaks,
    /** Pages per day with a Reading Session, null while there is nothing to go by. */
    val pace: Double?,
    /** From sessions of which duration and pages are known, null while there is nothing to go by. */
    val pagesPerHour: Double?,
)

fun statistics(records: List<ReadRecord>, today: LocalDate): Statistics {
    val books = records.mapNotNull { it.finishedOn?.year }.groupingBy { it }.eachCount()
    // Books without a page count are left out of page and pace figures.
    val counted = records.filter { it.pageCount != null }
    val sessions = counted.flatMap { it.sessions }
    val fromSessions = sessions.map { it.session.date.year to (it.pagesRead ?: 0) }
    val fromWholeReads = counted.filter { it.sessions.isEmpty() }
        .mapNotNull { record -> record.finishedOn?.let { it.year to record.pageCount!! } }
    val pages = (fromSessions + fromWholeReads).groupBy({ it.first }, { it.second }).mapValues { it.value.sum() }

    val allSessions = records.flatMap { it.sessions }
    val minutes = allSessions.filter { it.session.minutes != null }
        .groupBy({ it.session.date.year }, { it.session.minutes!! }).mapValues { it.value.sum() }

    val years = (books.keys + pages.keys + minutes.keys).sortedDescending()
        // Going back in a Book must not give a year a negative number of pages.
        .map { YearTotals(it, books[it] ?: 0, (pages[it] ?: 0).coerceAtLeast(0), minutes[it] ?: 0) }

    val days = sessions.map { it.session.date }.toSet().size
    val pace = if (days == 0) null else sessions.sumOf { it.pagesRead ?: 0 }.coerceAtLeast(0).toDouble() / days

    return Statistics(years, streaks(allSessions.map { it.session.date }, today), pace, pagesPerHour(allSessions))
}

private fun streaks(dates: List<LocalDate>, today: LocalDate): Streaks {
    var run = 0
    var longest = 0
    var previous: LocalDate? = null
    for (date in dates.toSortedSet()) {
        run = if (date.minusDays(1) == previous) run + 1 else 1
        longest = maxOf(longest, run)
        previous = date
    }
    val alive = previous != null && previous >= today.minusDays(1)
    return Streaks(current = if (alive) run else 0, longest = longest)
}

package bookshelf

import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.isNotNull
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update
import java.time.LocalDate
import kotlin.math.ceil

/** A single sitting within a Read. [end] is the position as it was entered, so only one of its two values is set. */
data class ReadingSession(
    val id: Long,
    val date: LocalDate,
    val end: Position,
    /** How long it lasted, if that is known. */
    val minutes: Int? = null,
)

/** The sessions of a Read, latest first, with the minutes that are probably left to read, if that can be told. */
data class ReadingProgress(val sessions: List<RecordedSession>, val minutesLeft: Int?)

/** A Reading Session together with what follows from the page count and the sessions before it. */
data class RecordedSession(
    val session: ReadingSession,
    val position: Position,
    /** Pages since the previous session, negative after going back. Null if that cannot be told. */
    val pagesRead: Int?,
)

/** What became of a change to a Reading Session. */
sealed interface SessionChange {
    data class Done(val session: RecordedSession) : SessionChange
    data object NotFound : SessionChange

    /** The session was added before, and is not added again. */
    data object Repeated : SessionChange

    /** The Read is finished, so nothing can be added to it. */
    data object Conflict : SessionChange

    /** What is wrong with the entries, by field. */
    data class Invalid(val problems: Map<String, String>) : SessionChange
}

private object ReadingSessionRows : Table("reading_session") {
    val id = long("id").autoIncrement()
    val readId = long("read_id")
    val date = text("date")
    val page = integer("page").nullable()
    val percentage = integer("percentage").nullable()
    val minutes = integer("minutes").nullable()
    override val primaryKey = PrimaryKey(id)
}

class ReadingSessionStore(private val database: Database) {
    /** The sessions of a Read, latest first, so the first one is the current progress. Null if there is no such Read. */
    suspend fun of(readId: Long): List<RecordedSession>? = database.query {
        val read = readWithId(readId) ?: return@query null
        recordedSessions(readId, pageCountOf(read.bookId))
    }

    /** The sessions of a Read and how long the rest of the Book takes. Null if there is no such Read. */
    suspend fun progressOf(readId: Long): ReadingProgress? = database.query {
        val read = readWithId(readId) ?: return@query null
        val pageCount = pageCountOf(read.bookId)
        val sessions = recordedSessions(readId, pageCount)
        // At the speed of this Read, or else of all Books.
        val speed = pagesPerHour(sessions) ?: pagesPerHour(allSessions())
        val page = if (sessions.isEmpty()) 0 else sessions.first().position.page
        val minutesLeft = if (!read.isOpen || pageCount == null || page == null || speed == null) null
        else ceil((pageCount - page).coerceAtLeast(0) * 60 / speed).toInt()
        ReadingProgress(sessions, minutesLeft)
    }

    /** A session with a [key] is added only once. */
    suspend fun add(readId: Long, date: LocalDate, end: Position, minutes: Int?, key: String?): SessionChange = database.query {
        // Comes first, as the Read may be finished or gone since.
        if (isSaved(key)) return@query SessionChange.Repeated
        val read = readWithId(readId) ?: return@query SessionChange.NotFound
        addSession(read, date, end, minutes).also { if (it is SessionChange.Done) rememberSaved(key) }
    }

    suspend fun correct(readId: Long, id: Long, date: LocalDate, end: Position, minutes: Int?): SessionChange = database.query {
        val read = readWithId(readId) ?: return@query SessionChange.NotFound
        val found = ReadingSessionRows.selectAll().where { isSession(readId, id) }.empty().not()
        if (!found) return@query SessionChange.NotFound
        save(read, date, end) {
            ReadingSessionRows.update({ isSession(readId, id) }) { it.set(readId, date, end, minutes) }
            id
        }
    }

    /** Returns whether the Read had such a session. */
    suspend fun remove(readId: Long, id: Long): Boolean = database.query {
        ReadingSessionRows.deleteWhere { isSession(readId, id) } > 0
    }

    private fun isSession(readId: Long, id: Long) = (ReadingSessionRows.id eq id) and (ReadingSessionRows.readId eq readId)
}

/** Adds a session to a Read that is not finished. For use inside another store's transaction. */
fun addSession(read: Read, date: LocalDate, end: Position, minutes: Int?): SessionChange {
    if (!read.isOpen) return SessionChange.Conflict
    return save(read, date, end) { ReadingSessionRows.insert { it.set(read.id, date, end, minutes) }[ReadingSessionRows.id] }
}

/** How far a Read has got; null without sessions. For use inside another store's transaction. */
fun positionOf(readId: Long): Position? =
    recordedSessions(readId, readWithId(readId)?.let { pageCountOf(it.bookId) }).firstOrNull()?.position

/** Checks the entries against the Read and its Book, within the transaction that then writes them. */
private fun save(read: Read, date: LocalDate, end: Position, write: () -> Long): SessionChange {
    val pageCount = pageCountOf(read.bookId)
    val problems = buildMap {
        if (read.startedOn != null && date < read.startedOn) put("date", "This is before the read was started.")
        if (read.finishedOn?.day != null && date > read.finishedOn.day) put("date", "This is after the read was finished.")
        if (pageCount != null && end.page != null && end.page > pageCount) put("page", "This book has $pageCount pages.")
    }
    if (problems.isNotEmpty()) return SessionChange.Invalid(problems)
    val id = write()
    return SessionChange.Done(recordedSessions(read.id, pageCount).first { it.session.id == id })
}

/** The date of the first session of a Read. For checks inside another store's transaction. */
fun firstSessionDate(readId: Long): LocalDate? =
    ReadingSessionRows.selectAll().where { ReadingSessionRows.readId eq readId }
        .orderBy(ReadingSessionRows.date to SortOrder.ASC)
        .limit(1)
        .singleOrNull()
        ?.let { LocalDate.parse(it[ReadingSessionRows.date]) }

/** The date of the latest session of a Read. For checks inside another store's transaction. */
fun lastSessionDate(readId: Long): LocalDate? =
    ReadingSessionRows.selectAll().where { ReadingSessionRows.readId eq readId }
        .orderBy(ReadingSessionRows.date to SortOrder.DESC)
        .limit(1)
        .singleOrNull()
        ?.let { LocalDate.parse(it[ReadingSessionRows.date]) }

/** The sessions that have a duration are enough to tell the speed, but their pages follow from the ones before. */
private fun allSessions(): List<RecordedSession> {
    val timed = ReadingSessionRows.select(ReadingSessionRows.readId).where { ReadingSessionRows.minutes.isNotNull() }
        .withDistinct().map { it[ReadingSessionRows.readId] }
    return timed.flatMap { id -> recordedSessions(id, readWithId(id)?.let { pageCountOf(it.bookId) }) }
}

/** Pages per hour in the sessions of which both duration and pages are known. Null if there is nothing to go by. */
fun pagesPerHour(sessions: List<RecordedSession>): Double? {
    val known = sessions.filter { it.session.minutes != null && it.pagesRead != null }
    val pages = known.sumOf { it.pagesRead!! }
    return if (pages > 0) pages * 60.0 / known.sumOf { it.session.minutes!! } else null
}

private fun recordedSessions(readId: Long, pageCount: Int?): List<RecordedSession> {
    // By date, and on the same date in the order of entry.
    val sessions = ReadingSessionRows.selectAll().where { ReadingSessionRows.readId eq readId }
        .orderBy(ReadingSessionRows.date to SortOrder.ASC, ReadingSessionRows.id to SortOrder.ASC)
        .map { it.toSession() }
    var previousPage: Int? = 0
    return sessions.map { session ->
        val position = session.end.converted(pageCount)
        val pagesRead = previousPage?.let { previous -> position.page?.minus(previous) }
        previousPage = position.page
        RecordedSession(session, position, pagesRead)
    }.asReversed()
}

private fun UpdateBuilder<*>.set(readId: Long, date: LocalDate, end: Position, minutes: Int?) {
    this[ReadingSessionRows.readId] = readId
    this[ReadingSessionRows.date] = date.toString()
    this[ReadingSessionRows.page] = end.page
    this[ReadingSessionRows.percentage] = end.percentage
    this[ReadingSessionRows.minutes] = minutes
}

private fun ResultRow.toSession() = ReadingSession(
    id = this[ReadingSessionRows.id],
    date = LocalDate.parse(this[ReadingSessionRows.date]),
    end = Position(this[ReadingSessionRows.page], this[ReadingSessionRows.percentage]),
    minutes = this[ReadingSessionRows.minutes],
)

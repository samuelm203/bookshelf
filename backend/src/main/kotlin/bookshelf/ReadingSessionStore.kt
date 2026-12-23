package bookshelf

import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update
import java.time.LocalDate

/** A single sitting within a Read. [end] is the position as it was entered, so only one of its two values is set. */
data class ReadingSession(val id: Long, val date: LocalDate, val end: Position)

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
    override val primaryKey = PrimaryKey(id)
}

class ReadingSessionStore(private val database: Database) {
    /** The sessions of a Read, latest first, so the first one is the current progress. Null if there is no such Read. */
    suspend fun of(readId: Long): List<RecordedSession>? = database.query {
        val read = readWithId(readId) ?: return@query null
        recordedSessions(readId, pageCountOf(read.bookId))
    }

    suspend fun add(readId: Long, date: LocalDate, end: Position): SessionChange = database.query {
        val read = readWithId(readId) ?: return@query SessionChange.NotFound
        if (!read.isOpen) return@query SessionChange.Conflict
        save(read, date, end) { ReadingSessionRows.insert { it.set(readId, date, end) }[ReadingSessionRows.id] }
    }

    suspend fun correct(readId: Long, id: Long, date: LocalDate, end: Position): SessionChange = database.query {
        val read = readWithId(readId) ?: return@query SessionChange.NotFound
        val found = ReadingSessionRows.selectAll().where { isSession(readId, id) }.empty().not()
        if (!found) return@query SessionChange.NotFound
        save(read, date, end) {
            ReadingSessionRows.update({ isSession(readId, id) }) { it.set(readId, date, end) }
            id
        }
    }

    /** Returns whether the Read had such a session. */
    suspend fun remove(readId: Long, id: Long): Boolean = database.query {
        ReadingSessionRows.deleteWhere { isSession(readId, id) } > 0
    }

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

    private fun isSession(readId: Long, id: Long) = (ReadingSessionRows.id eq id) and (ReadingSessionRows.readId eq readId)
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

private fun UpdateBuilder<*>.set(readId: Long, date: LocalDate, end: Position) {
    this[ReadingSessionRows.readId] = readId
    this[ReadingSessionRows.date] = date.toString()
    this[ReadingSessionRows.page] = end.page
    this[ReadingSessionRows.percentage] = end.percentage
}

private fun ResultRow.toSession() = ReadingSession(
    id = this[ReadingSessionRows.id],
    date = LocalDate.parse(this[ReadingSessionRows.date]),
    end = Position(this[ReadingSessionRows.page], this[ReadingSessionRows.percentage]),
)

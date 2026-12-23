package bookshelf

import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.selectAll
import java.time.Instant
import java.time.LocalDate

/** The clock that runs while the Owner reads. [date] is the day it was started where the Owner was. */
data class Timer(val id: Long, val readId: Long, val startedAt: Instant, val date: LocalDate)

/** The running Timer with its Book, and how far its Read has got, if that is known. */
data class RunningTimer(val timer: Timer, val book: Book, val position: Position?)

/** What becomes of the Read once its Timer is stopped. */
enum class Outcome { FINISH, PAUSE }

/** What came of starting a Timer. */
enum class TimerStart { STARTED, NO_BOOK, ONE_RUNS_ALREADY }

private object TimerRows : Table("timer") {
    val id = long("id").autoIncrement()
    val readId = long("read_id")
    val startedAt = long("started_at")
    val date = text("date")
    override val primaryKey = PrimaryKey(id)
}

class TimerStore(private val database: Database, private val books: BookStore) {
    suspend fun running(): RunningTimer? {
        val (timer, bookId, position) = database.query {
            val timer = runningTimer() ?: return@query null
            val bookId = readWithId(timer.readId)!!.bookId
            Triple(timer, bookId, positionOf(timer.readId))
        } ?: return null
        // The Book may be removed in the meantime, and the Timer with it.
        return books.find(bookId)?.let { RunningTimer(timer, it, position) }
    }

    /** Starts a Timer for the open Read of a Book. A paused one goes on, and without an open one a new Read starts. */
    suspend fun start(bookId: Long, date: LocalDate, now: Instant): TimerStart = database.query {
        if (!bookExists(bookId)) return@query TimerStart.NO_BOOK
        if (runningTimer() != null) return@query TimerStart.ONE_RUNS_ALREADY
        val read = continueOrStartRead(bookId, date)
        TimerRows.insert {
            it[readId] = read.id
            it[startedAt] = now.epochSecond
            // The Owner may have entered a start of the Read that is still ahead, such as after travelling.
            it[TimerRows.date] = maxOf(date, read.startedOn ?: date).toString()
        }
        TimerStart.STARTED
    }

    /**
     * Makes the Timer a Reading Session, and finishes or pauses its Read if asked to. Either all of it happens or
     * nothing. A finished Read ends on the day of its last session.
     */
    suspend fun stop(
        id: Long, date: LocalDate, end: Position, minutes: Int?, outcome: Outcome?, rating: Int?,
    ): SessionChange = database.query {
        val timer = runningTimer()?.takeIf { it.id == id } ?: return@query SessionChange.NotFound
        val read = readWithId(timer.readId)!!
        val change = addSession(read, date, end, minutes)
        if (change !is SessionChange.Done) return@query change
        TimerRows.deleteWhere { TimerRows.id eq id }
        when (outcome) {
            Outcome.FINISH -> finishAfterLastSession(read, rating)
            Outcome.PAUSE -> pause(read)
            null -> {}
        }
        change
    }

    /** Returns whether this Timer was running. */
    suspend fun discard(id: Long): Boolean = database.query { TimerRows.deleteWhere { TimerRows.id eq id } > 0 }
}

/** For checks inside another store's transaction. */
fun runningTimer(): Timer? = TimerRows.selectAll().singleOrNull()?.toTimer()

private fun ResultRow.toTimer() = Timer(
    id = this[TimerRows.id],
    readId = this[TimerRows.readId],
    startedAt = Instant.ofEpochSecond(this[TimerRows.startedAt]),
    date = LocalDate.parse(this[TimerRows.date]),
)

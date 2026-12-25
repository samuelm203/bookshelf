package bookshelf

import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update
import java.time.LocalDate

/** One pass through a Book. Without a finish date it is open, that is in progress or paused. */
data class Read(
    val id: Long,
    val bookId: Long,
    /** Null only if the start of a past Read is unknown. */
    val startedOn: LocalDate?,
    val finishedOn: FinishDate? = null,
    val paused: Boolean = false,
    /** Whole stars from 1 to 5; only a finished Read can have them. */
    val rating: Int? = null,
    /** The Rating of a reopened Read, which returns when it is finished again. */
    val heldRating: Int? = null,
) {
    val isOpen get() = finishedOn == null
}

/** What became of a change to a Read. */
sealed interface ReadChange {
    data class Done(val read: Read) : ReadChange
    data object NotFound : ReadChange

    /** The state of the Read, or of the Book's other Reads, does not allow the change. */
    data object Conflict : ReadChange

    /** What is wrong with the entered dates, by field. */
    data class Invalid(val problems: Map<String, String>) : ReadChange
}

/** What came of removing something that a running Timer may depend on. */
enum class Removal { DONE, NOT_FOUND, TIMER_RUNS }

private object ReadRows : Table("book_read") {
    val id = long("id").autoIncrement()
    val bookId = long("book_id")
    val startedOn = text("started_on").nullable()
    /** An ISO date, or only a year, which sorts before the dates in it. */
    val finishedOn = text("finished_on").nullable()
    val paused = bool("paused")
    val rating = integer("rating").nullable()
    val heldRating = integer("held_rating").nullable()
    override val primaryKey = PrimaryKey(id)
}

private val newestFirst = compareByDescending<Read> { it.isOpen }
    .thenByDescending { it.finishedOn }
    .thenByDescending { it.startedOn }
    .thenByDescending { it.id }

class ReadStore(private val database: Database) {
    /** The Reads of every Book that has any, newest first. */
    suspend fun byBook(): Map<Long, List<Read>> = database.query {
        ReadRows.selectAll().map { it.toRead() }.sortedWith(newestFirst).groupBy { it.bookId }
    }

    /** The Reads of one Book, newest first. */
    suspend fun of(bookId: Long): List<Read> = database.query { readsOf(bookId) }

    suspend fun start(bookId: Long, startedOn: LocalDate): ReadChange = database.query {
        if (!bookExists(bookId)) return@query ReadChange.NotFound
        if (readsOf(bookId).any { it.isOpen }) return@query ReadChange.Conflict
        val id = ReadRows.insert { it.set(Read(0, bookId, startedOn)) }[ReadRows.id]
        ReadChange.Done(Read(id, bookId, startedOn))
    }

    /** Records a Read from before, which is finished and so does not get in the way of an open one. */
    suspend fun record(bookId: Long, startedOn: LocalDate?, finishedOn: FinishDate): ReadChange = database.query {
        if (!bookExists(bookId)) return@query ReadChange.NotFound
        val read = Read(0, bookId, startedOn, finishedOn)
        read.ifInOrder().takeIf { it !is ReadChange.Done }
            ?: ReadChange.Done(read.copy(id = ReadRows.insert { it.set(read) }[ReadRows.id]))
    }

    /**
     * Records a finished Read of which the start is unknown, unless something with this key was saved before: an entry
     * may be sent again because its answer was lost. Returns whether there is such a Book.
     */
    suspend fun recordOnce(bookId: Long, finishedOn: FinishDate, rating: Int?, key: String?): Boolean = database.query {
        if (!bookExists(bookId)) return@query false
        if (!isSaved(key)) {
            insertFinishedRead(bookId, finishedOn, rating)
            rememberSaved(key)
        }
        true
    }

    /** A Read cannot be paused while its Timer runs. */
    suspend fun setPaused(id: Long, paused: Boolean): ReadChange =
        change(id) { if (it.isOpen && !(paused && it.hasTimer())) ReadChange.Done(it.copy(paused = paused)) else ReadChange.Conflict }

    suspend fun finish(id: Long, finishedOn: LocalDate): ReadChange =
        change(id) {
            when {
                !it.isOpen || it.hasTimer() -> ReadChange.Conflict
                lastSessionDate(id)?.let { last -> finishedOn < last } == true -> sessionAfter
                else -> it.finished(finishedOn).ifInOrder()
            }
        }

    /** Takes back a finish that was a mistake, unless another Read of the Book is open. */
    suspend fun reopen(id: Long): ReadChange = change(id) {
        when {
            it.isOpen || readsOf(it.bookId).any { other -> other.isOpen } -> ReadChange.Conflict
            it.startedOn == null -> ReadChange.Invalid(mapOf("startedOn" to "Add a start date before reopening."))
            else -> ReadChange.Done(it.copy(finishedOn = null, rating = null, heldRating = it.rating))
        }
    }

    /** Corrects the dates of a Read, but neither finishes nor reopens it. */
    suspend fun correct(id: Long, startedOn: LocalDate?, finishedOn: FinishDate?): ReadChange = change(id) {
        when {
            // Only a Read recorded without a start may stay without one, or one of which only the year is known.
            startedOn == null && it.startedOn != null && (it.isOpen || !finishedOn.isOnlyYear) -> ReadChange.Invalid(mapOf("startedOn" to "Enter a date."))
            it.isOpen && finishedOn != null -> ReadChange.Conflict
            !it.isOpen && finishedOn == null ->
                ReadChange.Invalid(mapOf("finishedOn" to "This read is finished, so it needs a finish date."))
            startedOn != null && firstSessionDate(id)?.let { first -> startedOn > first } == true ->
                ReadChange.Invalid(mapOf("startedOn" to "There is a reading session before this date."))
            startedOn != null && it.hasTimer() && startedOn > runningTimer()!!.date ->
                ReadChange.Invalid(mapOf("startedOn" to "The timer was started before this date."))
            finishedOn.isOnlyYear && lastSessionDate(id) != null ->
                ReadChange.Invalid(mapOf("finishedOn" to "This read has reading sessions, so it needs an exact date."))
            finishedOn?.day != null && lastSessionDate(id)?.let { last -> finishedOn.day < last } == true -> sessionAfter
            else -> it.copy(startedOn = startedOn, finishedOn = finishedOn).ifInOrder()
        }
    }

    /** Rates a finished Read, or removes its Rating if [rating] is null. */
    suspend fun rate(id: Long, rating: Int?): ReadChange =
        change(id) { if (it.isOpen) ReadChange.Conflict else ReadChange.Done(it.copy(rating = rating)) }

    /** Deletes a Read, but with a running Timer only if that may be lost. */
    suspend fun delete(id: Long, discardTimer: Boolean): Removal = database.query {
        when {
            !discardTimer && runningTimer()?.readId == id -> Removal.TIMER_RUNS
            ReadRows.deleteWhere { ReadRows.id eq id } > 0 -> Removal.DONE
            else -> Removal.NOT_FOUND
        }
    }

    /** Checks and saves in one transaction, so nothing can change the Read in between. */
    private suspend fun change(id: Long, decide: (Read) -> ReadChange): ReadChange = database.query {
        val read = readWithId(id) ?: return@query ReadChange.NotFound
        decide(read).also { change ->
            if (change is ReadChange.Done) write(change.read)
        }
    }
}

private fun Read.hasTimer() = runningTimer()?.readId == id

private fun Read.finished(on: LocalDate, rating: Int? = heldRating) =
    copy(finishedOn = FinishDate(on), paused = false, rating = rating, heldRating = null)

private val sessionAfter = ReadChange.Invalid(mapOf("finishedOn" to "There is a reading session after this date."))

private val FinishDate?.isOnlyYear get() = this != null && day == null

private fun Read.ifInOrder(): ReadChange = when {
    startedOn == null || finishedOn == null -> ReadChange.Done(this)
    finishedOn.day == null -> ReadChange.Invalid(mapOf("startedOn" to "Leave this empty if only the year is known."))
    finishedOn.day < startedOn -> ReadChange.Invalid(mapOf("finishedOn" to "The finish date must not be before the start date."))
    else -> ReadChange.Done(this)
}

/** For checks inside another store's transaction. */
fun readWithId(id: Long): Read? = ReadRows.selectAll().where { ReadRows.id eq id }.singleOrNull()?.toRead()

/** For use inside another store's transaction. */
fun insertFinishedRead(bookId: Long, finishedOn: FinishDate, rating: Int?) {
    ReadRows.insert { it.set(Read(0, bookId, startedOn = null, finishedOn, rating = rating)) }
}

/** The open Read of a Book, which goes on if it was paused, or else a new one. For use inside another store's transaction. */
fun continueOrStartRead(bookId: Long, date: LocalDate): Read {
    val open = readsOf(bookId).find { it.isOpen }
    if (open == null) {
        val read = Read(0, bookId, date)
        return read.copy(id = ReadRows.insert { it.set(read) }[ReadRows.id])
    }
    return if (open.paused) open.copy(paused = false).also(::write) else open
}

/** For use inside another store's transaction. */
fun pause(read: Read) = write(read.copy(paused = true))

/** Finishes a Read that has a session. For use inside another store's transaction. */
fun finishAfterLastSession(read: Read, rating: Int?) =
    write(read.finished(lastSessionDate(read.id)!!, rating ?: read.heldRating))

private fun write(read: Read) {
    ReadRows.update({ ReadRows.id eq read.id }) { it.set(read) }
}

private fun readsOf(bookId: Long): List<Read> =
    ReadRows.selectAll().where { ReadRows.bookId eq bookId }.map { it.toRead() }.sortedWith(newestFirst)

private fun UpdateBuilder<*>.set(read: Read) {
    this[ReadRows.bookId] = read.bookId
    this[ReadRows.startedOn] = read.startedOn?.toString()
    this[ReadRows.finishedOn] = read.finishedOn?.toString()
    this[ReadRows.paused] = read.paused
    this[ReadRows.rating] = read.rating
    this[ReadRows.heldRating] = read.heldRating
}

private fun ResultRow.toRead() = Read(
    id = this[ReadRows.id],
    bookId = this[ReadRows.bookId],
    startedOn = this[ReadRows.startedOn]?.let(LocalDate::parse),
    finishedOn = this[ReadRows.finishedOn]?.let(FinishDate::parse),
    paused = this[ReadRows.paused],
    rating = this[ReadRows.rating],
    heldRating = this[ReadRows.heldRating],
)

package bookshelf

import org.jetbrains.exposed.v1.core.Column
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update

/** A Note or a Quote. Only a Quote can be public, so [isPublic] is null for a Note. */
data class BookText(val id: Long, val details: BookTextDetails, val isPublic: Boolean?)

/** What came of adding a Note or a Quote. */
sealed interface TextAddition {
    data class Done(val text: BookText) : TextAddition
    data object NoBook : TextAddition

    /** The text was added before, and is not added again. */
    data object Repeated : TextAddition
}

/** A public Quote as everyone sees it. */
data class PublicQuote(val bookId: Long, val text: String)

class NoteStore(database: Database) : BookTextStore(database, BookTextRows("note"))

class QuoteStore private constructor(private val database: Database, private val rows: QuoteRows) :
    BookTextStore(database, rows, rows.isPublic) {
    constructor(database: Database) : this(database, QuoteRows())

    /** Returns whether the Book has such a Quote. */
    suspend fun setPublic(bookId: Long, id: Long, isPublic: Boolean): Boolean = database.query {
        rows.update({ (rows.id eq id) and (rows.bookId eq bookId) }) { it[rows.isPublic] = isPublic } > 0
    }

    /** All public Quotes. */
    suspend fun public(): List<PublicQuote> = database.query {
        rows.select(rows.bookId, rows.text).where { rows.isPublic eq true }.map { PublicQuote(it[rows.bookId], it[rows.text]) }
    }
}

/** What Notes and Quotes have in common. They are different things to the Owner, but are kept in the same way. */
sealed class BookTextStore(
    private val database: Database,
    private val rows: BookTextRows,
    private val isPublic: Column<Boolean>? = null,
) {
    /** Newest first. Returns null if there is no such Book. */
    suspend fun of(bookId: Long): List<BookText>? = database.query {
        if (!bookExists(bookId)) return@query null
        rows.selectAll().where { rows.bookId eq bookId }
            .orderBy(rows.date to SortOrder.DESC, rows.id to SortOrder.DESC)
            .map { it.toBookText() }
    }

    /** Those of all Books, newest first, by the id of their Book. */
    suspend fun all(): List<Pair<Long, BookText>> = database.query {
        rows.selectAll()
            .orderBy(rows.date to SortOrder.DESC, rows.id to SortOrder.DESC)
            .map { it[rows.bookId] to it.toBookText() }
    }

    /** A text with a [key] is added only once. */
    suspend fun add(bookId: Long, details: BookTextDetails, key: String?): TextAddition = database.query {
        // Comes first, as the Book may be gone since.
        if (isSaved(key)) return@query TextAddition.Repeated
        if (!bookExists(bookId)) return@query TextAddition.NoBook
        val id = rows.insert {
            it[rows.bookId] = bookId
            it.set(details)
        }[rows.id]
        rememberSaved(key)
        // A new Quote is private.
        TextAddition.Done(BookText(id, details, isPublic?.let { false }))
    }

    /** Returns null if the Book has no such text. */
    suspend fun edit(bookId: Long, id: Long, details: BookTextDetails): BookText? = database.query {
        val edited = rows.update({ (rows.id eq id) and (rows.bookId eq bookId) }) { it.set(details) }
        if (edited == 0) null else rows.selectAll().where { rows.id eq id }.single().toBookText()
    }

    /** Returns whether the Book had such a text. */
    suspend fun remove(bookId: Long, id: Long): Boolean = database.query {
        rows.deleteWhere { (rows.id eq id) and (rows.bookId eq bookId) } > 0
    }

    private fun UpdateBuilder<*>.set(details: BookTextDetails) {
        this[rows.text] = details.text
        this[rows.date] = details.date
        this[rows.page] = details.page
    }

    private fun ResultRow.toBookText() = BookText(
        id = this[rows.id],
        details = BookTextDetails(text = this[rows.text], date = this[rows.date], page = this[rows.page]),
        isPublic = isPublic?.let { this[it] },
    )
}

open class BookTextRows(name: String) : Table(name) {
    val id = long("id").autoIncrement()
    val bookId = long("book_id")
    val text = text("text")
    val date = text("date")
    val page = integer("page").nullable()
    override val primaryKey = PrimaryKey(id)
}

class QuoteRows : BookTextRows("quote") {
    val isPublic = bool("is_public").default(false)
}

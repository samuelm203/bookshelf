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
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update

/** A Note or a Quote. */
data class BookText(val id: Long, val details: BookTextDetails)

class NoteStore(database: Database) : BookTextStore(database, BookTextRows("note"))

class QuoteStore(database: Database) : BookTextStore(database, BookTextRows("quote"))

/** What Notes and Quotes have in common. They are different things to the Owner, but are kept in the same way. */
sealed class BookTextStore(private val database: Database, private val rows: BookTextRows) {
    /** Newest first. Returns null if there is no such Book. */
    suspend fun of(bookId: Long): List<BookText>? = database.query {
        if (!bookExists(bookId)) return@query null
        rows.selectAll().where { rows.bookId eq bookId }
            .orderBy(rows.date to SortOrder.DESC, rows.id to SortOrder.DESC)
            .map { it.toBookText() }
    }

    /** Returns null if there is no such Book. */
    suspend fun add(bookId: Long, details: BookTextDetails): BookText? = database.query {
        if (!bookExists(bookId)) return@query null
        val id = rows.insert {
            it[rows.bookId] = bookId
            it.set(details)
        }[rows.id]
        BookText(id, details)
    }

    /** Returns null if the Book has no such text. */
    suspend fun edit(bookId: Long, id: Long, details: BookTextDetails): BookText? = database.query {
        val edited = rows.update({ (rows.id eq id) and (rows.bookId eq bookId) }) { it.set(details) }
        if (edited == 0) null else BookText(id, details)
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

    private fun ResultRow.toBookText() =
        BookText(this[rows.id], BookTextDetails(text = this[rows.text], date = this[rows.date], page = this[rows.page]))
}

class BookTextRows(name: String) : Table(name) {
    val id = long("id").autoIncrement()
    val bookId = long("book_id")
    val text = text("text")
    val date = text("date")
    val page = integer("page").nullable()
    override val primaryKey = PrimaryKey(id)
}

private object BookIds : Table("book") {
    val id = long("id")
}

private fun bookExists(id: Long): Boolean = !BookIds.select(BookIds.id).where { BookIds.id eq id }.empty()

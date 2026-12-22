package bookshelf

import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.batchInsert
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update

data class Book(val id: Long, val details: BookDetails)

private object BookRows : Table("book") {
    val id = long("id").autoIncrement()
    val title = text("title")
    val isbn = text("isbn").nullable()
    val firstPublished = integer("first_published").nullable()
    val publisher = text("publisher").nullable()
    val language = text("language").nullable()
    val pageCount = integer("page_count").nullable()
    override val primaryKey = PrimaryKey(id)
}

private object AuthorRows : Table("book_author") {
    val bookId = long("book_id")
    val position = integer("position")
    val name = text("name")
    override val primaryKey = PrimaryKey(bookId, position)
}

class BookStore(private val database: Database) {
    /** All Books in shelf order. */
    suspend fun all(): List<Book> = database.query { allBooks() }.sortedWith(shelfOrder())

    /** Books on the shelf that are probably the same as [details], apart from the Book [except]. */
    suspend fun duplicatesOf(details: BookDetails, except: Long? = null): List<Book> =
        all().filter { it.id != except && it.details.looksLike(details) }

    suspend fun find(id: Long): Book? = database.query {
        BookRows.selectAll().where { BookRows.id eq id }.singleOrNull()?.toBook(
            AuthorRows.selectAll().where { AuthorRows.bookId eq id }.orderBy(AuthorRows.position).map { it[AuthorRows.name] },
        )
    }

    suspend fun add(details: BookDetails): Book = database.query {
        val id = BookRows.insert { it.set(details) }[BookRows.id]
        insertAuthors(id, details.authors)
        Book(id, details)
    }

    /** Returns null if there is no such Book. */
    suspend fun edit(id: Long, details: BookDetails): Book? = database.query {
        if (BookRows.update({ BookRows.id eq id }) { it.set(details) } == 0) return@query null
        AuthorRows.deleteWhere { bookId eq id }
        insertAuthors(id, details.authors)
        Book(id, details)
    }

    /** Returns whether there was such a Book. */
    suspend fun remove(id: Long): Boolean = database.query { BookRows.deleteWhere { BookRows.id eq id } > 0 }
}

private fun allBooks(): List<Book> {
    val authors = AuthorRows.selectAll().orderBy(AuthorRows.position)
        .groupBy({ it[AuthorRows.bookId] }, { it[AuthorRows.name] })
    return BookRows.selectAll().map { it.toBook(authors[it[BookRows.id]].orEmpty()) }
}

private fun insertAuthors(id: Long, authors: List<String>) {
    AuthorRows.batchInsert(authors.withIndex()) { (index, author) ->
        this[AuthorRows.bookId] = id
        this[AuthorRows.position] = index
        this[AuthorRows.name] = author
    }
}

private fun UpdateBuilder<*>.set(details: BookDetails) {
    this[BookRows.title] = details.title
    this[BookRows.isbn] = details.isbn
    this[BookRows.firstPublished] = details.firstPublished
    this[BookRows.publisher] = details.publisher
    this[BookRows.language] = details.language
    this[BookRows.pageCount] = details.pageCount
}

private fun ResultRow.toBook(authors: List<String>) = Book(
    id = this[BookRows.id],
    details = BookDetails(
        title = this[BookRows.title],
        authors = authors,
        isbn = this[BookRows.isbn],
        firstPublished = this[BookRows.firstPublished],
        publisher = this[BookRows.publisher],
        language = this[BookRows.language],
        pageCount = this[BookRows.pageCount],
    ),
)

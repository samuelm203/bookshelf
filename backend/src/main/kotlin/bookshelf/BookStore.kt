package bookshelf

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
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

/** What came of saving a Book. */
sealed interface SaveResult {
    data class Saved(val book: Book) : SaveResult
    /** Nothing was saved, because these Books are probably the same one. */
    data class Duplicates(val books: List<Book>) : SaveResult
    data object NotFound : SaveResult
    /** It was saved before. The Book may be gone by now. */
    data class Repeated(val book: Book?) : SaveResult
}

class BookStore(private val database: Database) {
    /** Keeps others from adding the same Book between the check for duplicates and the write. */
    private val saving = Mutex()

    /** All Books in shelf order. */
    suspend fun all(): List<Book> = database.query { allBooks() }.sortedWith(shelfOrder())

    suspend fun find(id: Long): Book? = database.query {
        BookRows.selectAll().where { BookRows.id eq id }.singleOrNull()?.toBook(
            AuthorRows.selectAll().where { AuthorRows.bookId eq id }.orderBy(AuthorRows.position).map { it[AuthorRows.name] },
        )
    }

    /** Adds a Book, once if it has a key. What [also] does with its id happens in the same transaction. */
    suspend fun add(
        details: BookDetails,
        allowDuplicate: Boolean,
        key: String? = null,
        also: (Long) -> Unit = {},
    ): SaveResult = saving.withLock {
        if (database.query { isSaved(key) }) return SaveResult.Repeated(duplicatesOf(details).firstOrNull())
        val duplicates = if (allowDuplicate) emptyList() else duplicatesOf(details)
        if (duplicates.isNotEmpty()) return SaveResult.Duplicates(duplicates)
        database.query {
            val id = BookRows.insert { it.set(details) }[BookRows.id]
            insertAuthors(id, details.authors)
            also(id)
            rememberSaved(key)
            SaveResult.Saved(Book(id, details))
        }
    }

    suspend fun edit(id: Long, details: BookDetails, allowDuplicate: Boolean): SaveResult = saving.withLock {
        val duplicates = if (allowDuplicate) emptyList() else duplicatesOf(details, except = id)
        if (duplicates.isNotEmpty()) return SaveResult.Duplicates(duplicates)
        database.query {
            if (BookRows.update({ BookRows.id eq id }) { it.set(details) } == 0) return@query SaveResult.NotFound
            AuthorRows.deleteWhere { bookId eq id }
            insertAuthors(id, details.authors)
            SaveResult.Saved(Book(id, details))
        }
    }

    /** Removes a Book, but with a running Timer only if that may be lost. */
    suspend fun remove(id: Long, discardTimer: Boolean): Removal = database.query {
        when {
            !discardTimer && runningTimer()?.let { readWithId(it.readId) }?.bookId == id -> Removal.TIMER_RUNS
            BookRows.deleteWhere { BookRows.id eq id } > 0 -> Removal.DONE
            else -> Removal.NOT_FOUND
        }
    }

    /** Books on the shelf that are probably the same as [details], apart from the Book [except]. */
    suspend fun duplicatesOf(details: BookDetails, except: Long? = null): List<Book> =
        all().filter { it.id != except && it.details.looksLike(details) }
}

/** For checks inside another store's transaction. */
fun bookExists(id: Long): Boolean = !BookRows.selectAll().where { BookRows.id eq id }.empty()

/** Null also if there is no such Book. For use inside another store's transaction. */
fun pageCountOf(bookId: Long): Int? =
    BookRows.selectAll().where { BookRows.id eq bookId }.singleOrNull()?.get(BookRows.pageCount)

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

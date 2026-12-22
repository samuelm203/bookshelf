package bookshelf

import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.statements.api.ExposedBlob
import org.jetbrains.exposed.v1.exceptions.ExposedSQLException
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.slf4j.LoggerFactory

private val log = LoggerFactory.getLogger(CoverStore::class.java)

private object CoverRows : Table("book_cover") {
    val bookId = long("book_id")
    val type = text("type")
    val image = blob("image")
    override val primaryKey = PrimaryKey(bookId)
}

class CoverStore(private val database: Database) {
    /** The Books that have a cover, found without reading the images. */
    suspend fun bookIds(): Set<Long> = database.query {
        CoverRows.select(CoverRows.bookId).map { it[CoverRows.bookId] }.toSet()
    }

    suspend fun has(bookId: Long): Boolean = database.query {
        !CoverRows.select(CoverRows.bookId).where { CoverRows.bookId eq bookId }.empty()
    }

    suspend fun find(bookId: Long): CoverImage? = database.query {
        CoverRows.selectAll().where { CoverRows.bookId eq bookId }.singleOrNull()
            ?.let { CoverImage(it[CoverRows.type], it[CoverRows.image].bytes) }
    }

    /** Returns whether the cover was saved, which fails if the Book has been removed in the meantime. */
    suspend fun save(bookId: Long, cover: CoverImage): Boolean = try {
        database.query {
            CoverRows.insert {
                it[CoverRows.bookId] = bookId
                it[type] = cover.type
                it[image] = ExposedBlob(cover.bytes)
            }
        }
        true
    } catch (e: ExposedSQLException) {
        log.warn("The cover of Book {} could not be saved: {}", bookId, e.message)
        false
    }

    /** Returns whether there was a cover. */
    suspend fun remove(bookId: Long): Boolean = database.query { CoverRows.deleteWhere { CoverRows.bookId eq bookId } > 0 }
}

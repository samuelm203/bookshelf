package bookshelf

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.flywaydb.core.Flyway
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.JdbcTransaction
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import org.sqlite.SQLiteConfig
import org.sqlite.SQLiteDataSource
import java.nio.file.Path
import kotlin.io.path.absolute
import kotlin.io.path.createDirectories

object Books : Table("book") {
    val id = long("id").autoIncrement()
    val title = text("title")
    override val primaryKey = PrimaryKey(id)
}

/** Opens the SQLite file, creating it if needed, and brings its schema up to date. */
fun openDatabase(file: Path): Database {
    file.absolute().parent.createDirectories()
    val settings = SQLiteConfig().apply {
        enforceForeignKeys(true)
        setJournalMode(SQLiteConfig.JournalMode.WAL)
        busyTimeout = 5_000
    }
    val source = SQLiteDataSource(settings).apply { url = "jdbc:sqlite:$file" }
    Flyway.configure().dataSource(source).load().migrate()
    return Database.connect(source)
}

suspend fun <T> Database.query(statement: JdbcTransaction.() -> T): T =
    withContext(Dispatchers.IO) { transaction(this@query, statement = statement) }

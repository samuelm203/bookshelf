package bookshelf

import io.ktor.client.request.get
import kotlinx.serialization.json.jsonPrimitive
import org.flywaydb.core.Flyway
import org.sqlite.SQLiteDataSource
import kotlin.io.path.createDirectories
import kotlin.test.Test
import kotlin.test.assertEquals

class MigrationTest {
    @Test
    fun `Books from before they had details stay on the shelf under their address`() = bookshelfTest(
        configure = {
            database.parent.createDirectories()
            val source = SQLiteDataSource().apply { url = "jdbc:sqlite:$database" }
            Flyway.configure().dataSource(source).target("2").load().migrate()
            source.connection.use {
                it.createStatement().executeUpdate("INSERT INTO book (id, title) VALUES (3, 'Dune'), (7, 'Emma')")
            }
            this
        },
    ) {
        assertEquals(listOf("Dune", "Emma"), client.shelfTitles())
        assertEquals("Emma", client.get("/api/books/7").json().getValue("title").jsonPrimitive.content)
        assertEquals(8, client.owner().add("""{"title":"Middlemarch"}""").id())
    }
}

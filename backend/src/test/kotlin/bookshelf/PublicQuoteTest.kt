package bookshelf

import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.put
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.ApplicationTestBuilder
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.flywaydb.core.Flyway
import org.sqlite.SQLiteDataSource
import kotlin.io.path.createDirectories
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class PublicQuoteTest {
    private suspend fun ApplicationTestBuilder.quotes(): List<JsonObject> =
        client.get("/api/shelf/quotes").json().getValue("quotes").jsonArray.map { it.jsonObject }

    private suspend fun ApplicationTestBuilder.texts() = quotes().map { it.getValue("text").jsonPrimitive.content }

    private suspend fun Owner.quote(book: Long, text: String) =
        post("/api/books/$book/quotes", """{"text":"$text","date":"2025-12-31","page":7}""").id()

    private suspend fun Owner.isPublic(book: Long) =
        get("/api/books/$book/quotes").json().getValue("quotes").jsonArray.map { it.jsonObject.getValue("isPublic").jsonPrimitive.boolean }

    @Test
    fun `a Visitor sees a Quote once it is public, without its page and date, until it is private again`() = bookshelfTest {
        val owner = client.owner()
        val book = owner.add("""{"title":"Dune"}""").id()
        val quote = owner.quote(book, "Fear is the mind-killer")
        owner.quote(book, "private thought")
        assertEquals(emptyList(), quotes())

        // Doing it twice changes nothing.
        repeat(2) { assertEquals(HttpStatusCode.NoContent, owner.put("/api/books/$book/quotes/$quote/public", "").status) }
        assertEquals("""{"quotes":[{"bookId":$book,"text":"Fear is the mind-killer"}]}""", client.get("/api/shelf/quotes").bodyAsText())
        assertEquals(listOf(false, true), owner.isPublic(book))

        repeat(2) { assertEquals(HttpStatusCode.NoContent, owner.delete("/api/books/$book/quotes/$quote/public").status) }
        assertEquals(emptyList(), quotes())
        assertEquals(listOf(false, false), owner.isPublic(book))
    }

    @Test
    fun `an edited Quote stays public, a deleted one is gone`() = bookshelfTest {
        val owner = client.owner()
        val book = owner.add("""{"title":"Dune"}""").id()
        val quote = owner.quote(book, "typo")
        owner.put("/api/books/$book/quotes/$quote/public", "")

        val edited = owner.put("/api/books/$book/quotes/$quote", """{"text":"fixed","date":"2025-12-31"}""")
        assertEquals(true, edited.json().getValue("isPublic").jsonPrimitive.boolean)
        assertEquals(listOf("fixed"), texts())

        owner.delete("/api/books/$book/quotes/$quote")
        assertEquals(emptyList(), quotes())
    }

    @Test
    fun `only the Owner decides, and only about Quotes that exist`() = bookshelfTest {
        val owner = client.owner()
        val dune = owner.add("""{"title":"Dune"}""").id()
        val emma = owner.add("""{"title":"Emma"}""").id()
        val quote = owner.quote(dune, "kept")
        val note = owner.post("/api/books/$dune/notes", """{"text":"private thought","date":"2025-12-31"}""").id()

        assertEquals(HttpStatusCode.Unauthorized, client.put("/api/books/$dune/quotes/$quote/public").status)
        assertEquals(HttpStatusCode.NotFound, owner.put("/api/books/$dune/quotes/99/public", "").status)
        assertEquals(HttpStatusCode.NotFound, owner.put("/api/books/$emma/quotes/$quote/public", "").status)
        assertEquals(HttpStatusCode.NotFound, owner.put("/api/books/$dune/notes/$note/public", "").status)
        assertEquals(emptyList(), quotes())

        owner.put("/api/books/$dune/quotes/$quote/public", "")
        assertEquals(HttpStatusCode.Unauthorized, client.delete("/api/books/$dune/quotes/$quote/public").status)
        assertEquals(listOf("kept"), texts())
    }

    @Test
    fun `the shelf shows about one Quote for twelve Books, chosen at random`() = bookshelfTest {
        val owner = client.owner()
        val books = (1..23).map { owner.add("""{"title":"Book $it"}""").id() }
        for (number in 1..10) {
            val quote = owner.quote(books[number], "Quote $number")
            owner.put("/api/books/${books[number]}/quotes/$quote/public", "")
        }

        val choices = List(40) { texts() }
        assertTrue(choices.all { it.size == 1 })
        assertTrue(choices.distinct().size > 1)

        owner.add("""{"title":"Book 24"}""")
        assertEquals(2, texts().distinct().size)
    }

    @Test
    fun `Quotes from before they could be public are private`() = bookshelfTest(
        configure = {
            database.parent.createDirectories()
            val source = SQLiteDataSource().apply { url = "jdbc:sqlite:$database" }
            Flyway.configure().dataSource(source).target("13").load().migrate()
            source.connection.use {
                it.createStatement().executeUpdate("INSERT INTO book (id, title) VALUES (3, 'Dune')")
                it.createStatement().executeUpdate("INSERT INTO quote (book_id, text, date) VALUES (3, 'old', '2025-01-01')")
            }
            this
        },
    ) {
        assertEquals(emptyList(), quotes())
        assertEquals(listOf(false), client.owner().isPublic(3))
    }
}

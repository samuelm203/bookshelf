package bookshelf

import io.ktor.client.HttpClient
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.sql.DriverManager
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals

private const val NOTES = "notes"
private const val QUOTES = "quotes"
private val kinds = listOf(NOTES, QUOTES)

/** Requests for Notes and Quotes with the given session, or as a Visitor without one. */
private class Texts(private val client: HttpClient, private val session: String?) {
    suspend fun get(path: String): HttpResponse = client.get("/api$path") { session() }
    suspend fun list(book: Long, kind: String): HttpResponse = get("/books/$book/$kind")
    suspend fun add(book: Long, kind: String, body: String): HttpResponse =
        client.post("/api/books/$book/$kind") { session(); json(body) }
    suspend fun edit(book: Long, kind: String, id: Long, body: String): HttpResponse =
        client.put("/api/books/$book/$kind/$id") { session(); json(body) }
    suspend fun remove(book: Long, kind: String, id: Long): HttpResponse =
        client.delete("/api/books/$book/$kind/$id") { session() }

    /** The texts in the order the API lists them. */
    suspend fun texts(book: Long, kind: String): List<String> =
        list(book, kind).json().getValue(kind).jsonArray.map { it.jsonObject.text() }

    private fun io.ktor.client.request.HttpRequestBuilder.session() {
        session?.let { header(HttpHeaders.Cookie, "session=$it") }
    }

    private fun io.ktor.client.request.HttpRequestBuilder.json(body: String) {
        contentType(ContentType.Application.Json)
        setBody(body)
    }
}

private fun JsonObject.text() = getValue("text").jsonPrimitive.content

private suspend fun HttpClient.ownerTexts() = Texts(this, login(PASSWORD).sessionCookie().value)

private fun entry(text: String, date: String = "2026-01-01") = """{"text":"$text","date":"$date"}"""

class NoteAndQuoteTest {
    @Test
    fun `the Owner keeps Notes and Quotes apart, with a date and an optional page`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Dune","pageCount":400}""").id()
        val owner = client.ownerTexts()

        // The page may lie beyond the Book's page count, because editions differ.
        val note = owner.add(book, NOTES, """{"text":"Slow start","date":"2025-12-30","page":900}""")
        val quote = owner.add(book, QUOTES, """{"text":"Fear is the mind-killer","date":"2025-12-31"}""")

        assertEquals(HttpStatusCode.Created, note.status)
        assertEquals(HttpStatusCode.Created, quote.status)
        val noteJson = """{"id":${note.id()},"text":"Slow start","date":"2025-12-30","page":900}"""
        val quoteJson = """{"id":${quote.id()},"text":"Fear is the mind-killer","date":"2025-12-31","page":null,"isPublic":false}"""
        assertEquals(Json.parseToJsonElement(noteJson), note.json())
        assertEquals(Json.parseToJsonElement("""{"notes":[$noteJson]}"""), owner.list(book, NOTES).json())
        assertEquals(Json.parseToJsonElement("""{"quotes":[$quoteJson]}"""), owner.list(book, QUOTES).json())
    }

    @Test
    fun `they are listed newest first, and only with their own Book`() = bookshelfTest {
        val dune = client.owner().add("""{"title":"Dune"}""").id()
        val emma = client.owner().add("""{"title":"Emma"}""").id()
        val owner = client.ownerTexts()

        for (kind in kinds) {
            assertEquals(emptyList(), owner.texts(dune, kind))
            owner.add(dune, kind, entry("second", "2025-06-02"))
            owner.add(dune, kind, entry("first", "2025-06-01"))
            owner.add(dune, kind, entry("third", "2025-06-02"))
            owner.add(emma, kind, entry("other"))

            assertEquals(listOf("third", "second", "first"), owner.texts(dune, kind))
            assertEquals(listOf("other"), owner.texts(emma, kind))
        }
    }

    @Test
    fun `editing and deleting affect only the one meant`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Dune"}""").id()
        val owner = client.ownerTexts()

        for (kind in kinds) {
            val edited = owner.add(book, kind, """{"text":"typo","date":"2025-06-03","page":3}""").id()
            val kept = owner.add(book, kind, entry("kept", "2025-06-02")).id()
            val deleted = owner.add(book, kind, entry("deleted", "2025-06-01")).id()

            val response = owner.edit(book, kind, edited, """{"text":"fixed","date":"2025-06-04"}""")
            assertEquals(HttpStatusCode.OK, response.status)
            val privacy = if (kind == QUOTES) ""","isPublic":false""" else ""
            val expected = Json.parseToJsonElement("""{"id":$edited,"text":"fixed","date":"2025-06-04","page":null$privacy}""")
            assertEquals(expected, response.json())
            assertEquals(HttpStatusCode.NoContent, owner.remove(book, kind, deleted).status)

            val left = owner.list(book, kind).json().getValue(kind).jsonArray
            assertEquals(listOf(edited, kept), left.map { it.jsonObject.getValue("id").jsonPrimitive.content.toLong() })
            assertEquals(expected, left.first())
            // The highest id was deleted while others exist. A stale tab must not reach a different entry through it.
            assertNotEquals(deleted, owner.add(book, kind, entry("new")).id())
        }
    }

    @Test
    fun `unknown Books, Notes and Quotes are not found`() = bookshelfTest {
        val dune = client.owner().add("""{"title":"Dune"}""").id()
        val emma = client.owner().add("""{"title":"Emma"}""").id()
        val owner = client.ownerTexts()

        for (kind in kinds) {
            val id = owner.add(dune, kind, entry("kept")).id()

            assertEquals(HttpStatusCode.NotFound, owner.list(99, kind).status)
            assertEquals(HttpStatusCode.NotFound, owner.get("/books/dune/$kind").status)
            assertEquals(HttpStatusCode.NotFound, owner.add(99, kind, entry("x")).status)
            assertEquals(HttpStatusCode.NotFound, owner.edit(dune, kind, 99, entry("x")).status)
            assertEquals(HttpStatusCode.NotFound, owner.remove(dune, kind, 99).status)
            // It exists, but belongs to another Book.
            assertEquals(HttpStatusCode.NotFound, owner.edit(emma, kind, id, entry("x")).status)
            assertEquals(HttpStatusCode.NotFound, owner.remove(emma, kind, id).status)
            assertEquals(listOf("kept"), owner.texts(dune, kind))
        }
    }

    @Test
    fun `a Visitor never receives a Note or a private Quote`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Dune"}""").id()
        val owner = client.ownerTexts()
        for (kind in kinds) owner.add(book, kind, entry("private thought"))

        for (visitor in listOf(Texts(client, session = null), Texts(client, session = "made-up"))) {
            val shelf = visitor.get("/shelf")
            assertEquals(HttpStatusCode.OK, shelf.status)
            assertFalse("private thought" in shelf.bodyAsText())
            assertEquals("""{"quotes":[]}""", visitor.get("/shelf/quotes").bodyAsText())
            for (path in kinds.flatMap { listOf("/books/$book/$it", "/books/99/$it") } + "/books/$book") {
                val response = visitor.get(path)
                assertEquals(HttpStatusCode.Unauthorized, response.status, path)
                assertEquals("", response.bodyAsText(), path)
            }
        }
    }

    @Test
    fun `a Visitor cannot change Notes or Quotes`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Dune"}""").id()
        val owner = client.ownerTexts()
        val visitor = Texts(client, session = null)

        for (kind in kinds) {
            val id = owner.add(book, kind, entry("kept")).id()

            assertEquals(HttpStatusCode.Unauthorized, visitor.add(book, kind, entry("x")).status)
            assertEquals(HttpStatusCode.Unauthorized, visitor.edit(book, kind, id, entry("x")).status)
            assertEquals(HttpStatusCode.Unauthorized, visitor.remove(book, kind, id).status)
            assertEquals(listOf("kept"), owner.texts(book, kind))
        }
    }

    @Test
    fun `line breaks and indentation are kept, blank lines around the text are not`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Poems"}""").id()
        val owner = client.ownerTexts()

        for (kind in kinds) {
            owner.add(book, kind, entry("""\n \r\n  first\r\n\n    second  \n\n"""))
            assertEquals(listOf("  first\n\n    second"), owner.texts(book, kind))
        }
    }

    @Test
    fun `entries that make no sense are rejected and named`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Dune"}""").id()
        val owner = client.ownerTexts()
        val invalid = mapOf(
            """{"date":"2026-01-01"}""" to setOf("text"),
            entry("""  \n """) to setOf("text"),
            entry("x".repeat(10_001)) to setOf("text"),
            """{"text":"x"}""" to setOf("date"),
            entry("x", "yesterday") to setOf("date"),
            entry("x", "2025-02-30") to setOf("date"),
            entry("x", "-2025-02-03") to setOf("date"),
            // The test clock says 2026-01-01.
            entry("x", "2026-01-03") to setOf("date"),
            """{"text":"x","date":"2026-01-01","page":0}""" to setOf("page"),
            """{"text":" ","date":"","page":-1}""" to setOf("text", "date", "page"),
        )

        for (kind in kinds) {
            val id = owner.add(book, kind, entry("kept")).id()
            for ((body, fields) in invalid) {
                for (response in listOf(owner.add(book, kind, body), owner.edit(book, kind, id, body))) {
                    assertEquals(HttpStatusCode.BadRequest, response.status, body.take(60))
                    assertEquals(fields, response.json().getValue("errors").jsonObject.keys, body.take(60))
                }
            }
            assertEquals(listOf("kept"), owner.texts(book, kind))
        }
    }

    @Test
    fun `the longest text and tomorrow's date are accepted`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Dune"}""").id()
        val owner = client.ownerTexts()

        // The browser may be ahead of the server's UTC date.
        for (kind in kinds) {
            assertEquals(HttpStatusCode.Created, owner.add(book, kind, entry("x".repeat(10_000), "2026-01-02")).status)
        }
    }

    @Test
    fun `removing a Book deletes its Notes and Quotes, and no others`() {
        lateinit var database: String
        bookshelfTest(configure = { also { database = it.database.toString() } }) {
            val dune = client.owner().add("""{"title":"Dune"}""").id()
            val emma = client.owner().add("""{"title":"Emma"}""").id()
            val owner = client.ownerTexts()
            for (kind in kinds) {
                owner.add(dune, kind, entry("gone"))
                owner.add(emma, kind, entry("kept"))
            }

            client.owner().remove(dune)

            for (kind in kinds) {
                assertEquals(HttpStatusCode.NotFound, owner.list(dune, kind).status)
                assertEquals(listOf("kept"), owner.texts(emma, kind))
            }
            // The API cannot show rows without a Book, so look for leftovers in the file itself.
            DriverManager.getConnection("jdbc:sqlite:$database").use { connection ->
                for (table in listOf("note", "quote")) {
                    val rows = connection.createStatement().executeQuery("SELECT count(*) FROM $table").getInt(1)
                    assertEquals(1, rows, table)
                }
            }
        }
    }
}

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
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals

/** The Owner's view of the API. */
class Owner(private val client: HttpClient, private val session: String) {
    suspend fun get(path: String, language: String? = null): HttpResponse = client.get(path) {
        json(null)
        language?.let { header(HttpHeaders.AcceptLanguage, it) }
    }
    suspend fun post(path: String, body: String, key: String? = null): HttpResponse = client.post(path) {
        json(body)
        key?.let { header("Entry-Key", it) }
    }
    suspend fun put(path: String, body: String): HttpResponse = client.put(path) { json(body) }
    suspend fun delete(path: String): HttpResponse = client.delete(path) { json(null) }
    suspend fun removeCover(id: Long): HttpResponse = client.delete("/api/books/$id/cover") { json(null) }
    suspend fun add(book: String, query: String = ""): HttpResponse = client.post("/api/books$query") { json(book) }
    suspend fun edit(id: Long, book: String, query: String = ""): HttpResponse = client.put("/api/books/$id$query") { json(book) }
    suspend fun remove(id: Long): HttpResponse = client.delete("/api/books/$id") { json(null) }

    private fun io.ktor.client.request.HttpRequestBuilder.json(body: String?) {
        header(HttpHeaders.Cookie, "session=$session")
        body?.let { contentType(ContentType.Application.Json); setBody(it) }
    }
}

suspend fun HttpClient.owner() = Owner(this, login(PASSWORD).sessionCookie().value)

suspend fun HttpResponse.json(): JsonObject = Json.parseToJsonElement(bodyAsText()).jsonObject
suspend fun HttpResponse.id(): Long = json().getValue("id").jsonPrimitive.content.toLong()
suspend fun HttpClient.shelfTitles(): List<String> =
    get("/api/shelf").json().getValue("books").jsonArray.map { it.jsonObject.getValue("title").jsonPrimitive.content }

class BookTest {
    @Test
    fun `the Owner sees an added Book with all its details`() = bookshelfTest {
        val added = client.owner().add(
            """{"title":" Good Omens ","authors":["Terry Pratchett"," ","Neil Gaiman"],"isbn":"0-306-40615-2",
               "firstPublished":1990,"publisher":"Gollancz","language":"en","pageCount":288}""",
        )

        assertEquals(HttpStatusCode.Created, added.status)
        assertEquals(
            Json.parseToJsonElement(
                """{"id":${added.id()},"title":"Good Omens","authors":["Terry Pratchett","Neil Gaiman"],"isbn":"9780306406157",
                   "firstPublished":1990,"publisher":"Gollancz","language":"en","pageCount":288,"status":"want-to-read","hasCover":false}""",
            ),
            client.owner().get("/api/books/${added.id()}").json(),
        )
    }

    @Test
    fun `the shelf lists a Book without a Read as Want to Read`() = bookshelfTest {
        val id = client.owner().add("""{"title":"Dune","authors":["Frank Herbert"]}""").id()

        assertEquals(
            """{"books":[{"id":$id,"title":"Dune","authors":["Frank Herbert"],"status":"want-to-read","hasCover":false}],"reading":[]}""",
            client.owner().get("/api/shelf").bodyAsText(),
        )
    }

    @Test
    fun `a title is enough`() = bookshelfTest {
        assertEquals(HttpStatusCode.Created, client.owner().add("""{"title":"Beowulf"}""").status)
    }

    @Test
    fun `editing replaces all details`() = bookshelfTest {
        val owner = client.owner()
        val other = owner.add("""{"title":"Emma","authors":["Jane Austen"],"pageCount":474}""").id()
        val before = client.owner().get("/api/books/$other").json()
        val id = owner.add("""{"title":"Dun","authors":["Frank Herbert","Someone"],"pageCount":400}""").id()

        assertEquals(HttpStatusCode.OK, owner.edit(id, """{"title":"Dune","authors":["Frank Herbert"]}""").status)

        val book = client.owner().get("/api/books/$id").json()
        assertEquals("Dune", book.getValue("title").jsonPrimitive.content)
        assertEquals("""["Frank Herbert"]""", book.getValue("authors").toString())
        assertEquals("null", book.getValue("pageCount").toString())
        assertEquals(before, client.owner().get("/api/books/$other").json())
    }

    @Test
    fun `a removed Book is gone, and its address is not reused`() = bookshelfTest {
        val owner = client.owner()
        owner.add("""{"title":"Persuasion","authors":["Jane Austen"]}""")
        val id = owner.add("""{"title":"Dune","authors":["Frank Herbert"]}""").id()

        assertEquals(HttpStatusCode.NoContent, owner.remove(id).status)

        assertEquals(HttpStatusCode.NotFound, client.owner().get("/api/books/$id").status)
        assertEquals(listOf("Persuasion"), client.shelfTitles())
        assertNotEquals(id, owner.add("""{"title":"Emma"}""").id())
    }

    @Test
    fun `an unknown Book is not found`() = bookshelfTest {
        val owner = client.owner()

        assertEquals(HttpStatusCode.NotFound, client.owner().get("/api/books/99").status)
        assertEquals(HttpStatusCode.NotFound, client.owner().get("/api/books/dune").status)
        assertEquals(HttpStatusCode.NotFound, owner.edit(99, """{"title":"Dune"}""").status)
        assertEquals(HttpStatusCode.NotFound, owner.remove(99).status)
    }

    @Test
    fun `a Visitor cannot change the shelf`() = bookshelfTest {
        val id = client.owner().add("""{"title":"Dune"}""").id()
        val visitor = Owner(client, "made-up")

        assertEquals(HttpStatusCode.Unauthorized, visitor.add("""{"title":"Emma"}""").status)
        assertEquals(HttpStatusCode.Unauthorized, visitor.edit(id, """{"title":"Emma"}""").status)
        assertEquals(HttpStatusCode.Unauthorized, visitor.remove(id).status)
        assertEquals(listOf("Dune"), client.shelfTitles())
    }

    @Test
    fun `details that make no sense are rejected and named`() = bookshelfTest {
        val owner = client.owner()
        val invalid = mapOf(
            """{"title":"  "}""" to "title",
            """{"title":"Dune","isbn":"9780306406158"}""" to "isbn",
            """{"title":"Dune","isbn":"12345"}""" to "isbn",
            """{"title":"Dune","firstPublished":2028}""" to "firstPublished",
            """{"title":"Dune","firstPublished":0}""" to "firstPublished",
            """{"title":"Dune","language":"xx"}""" to "language",
            """{"title":"Dune","pageCount":0}""" to "pageCount",
        )

        for ((book, field) in invalid) {
            val response = owner.add(book)
            assertEquals(HttpStatusCode.BadRequest, response.status, book)
            assertEquals(setOf(field), response.json().getValue("errors").jsonObject.keys, book)
        }
        assertEquals(emptyList(), client.shelfTitles())
    }

    @Test
    fun `an ISBN that starts like a label is read in full`() = bookshelfTest {
        val owner = client.owner()

        for ((typed, isbn) in mapOf(
            "ISBN 1338878921" to "9781338878929",
            "ISBN 10 1338878921" to "9781338878929",
            "ISBN1000000001" to "9781000000009",
        )) {
            val added = owner.add("""{"title":"$typed","isbn":"$typed"}""", "?allowDuplicate=true")
            assertEquals(isbn, added.json().getValue("isbn").jsonPrimitive.content, typed)
        }
    }

    @Test
    fun `unusual but valid details are accepted`() = bookshelfTest {
        val owner = client.owner()

        for (book in listOf(
            """{"title":"The Iliad","firstPublished":-750}""",
            """{"title":"Announced","firstPublished":2027}""",
            """{"title":"ISBN with X","isbn":"080442957x"}""",
            """{"title":"ISBN with hyphens","isbn":"978-3-16-148410-0"}""",
            """{"title":"ISBN as printed","isbn":"ISBN 978-0-14-143951-8"}""",
            """{"title":"ISBN with its kind","isbn":"ISBN-13: 978\u00a00\u00a014\u00a0143958\u00a07"}""",
            """{"title":"ISBN with its kind, joined","isbn":"ISBN13: 9780141439587"}""",
            """{"title":"ISBN with its kind, spaced","isbn":"isbn 13: 978-0-14-143958-7"}""",
            """{"title":"ISBN with its kind, no colon","isbn":"ISBN 10 0-306-40615-2"}""",
            """{"title":"ISBN with a spaced colon","isbn":"ISBN : 9780141439587"}""",
            """{"title":"ISBN with a typographic hyphen","isbn":"ISBN\u201110: 0\u2011306\u201140615\u20112"}""",
            """{"title":"ISBN with an en dash","isbn":"ISBN\u201313 978\u20130\u201314\u2013143958\u20137"}""",
            """{"title":"Blank fields","isbn":" ","publisher":"","language":""}""",
        )) assertEquals(HttpStatusCode.Created, owner.add(book, "?allowDuplicate=true").status, book)
    }
}

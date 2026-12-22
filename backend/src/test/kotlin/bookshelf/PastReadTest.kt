package bookshelf

import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals

private suspend fun HttpClient.send(session: String, method: HttpMethod, path: String, body: String? = null): HttpResponse =
    request("/api/$path") {
        this.method = method
        header(HttpHeaders.Cookie, "session=$session")
        body?.let { contentType(ContentType.Application.Json); setBody(it) }
    }

private suspend fun HttpClient.session() = login(PASSWORD).sessionCookie().value
private suspend fun HttpClient.addBook(title: String) = owner().add("""{"title":"$title"}""").id()
private suspend fun HttpClient.reads(book: Long) = get("/api/books/$book/reads").bodyAsText()
private suspend fun HttpClient.status(book: Long) = get("/api/books/$book").json().getValue("status").jsonPrimitive.content
private suspend fun HttpResponse.errorFields() = json().getValue("errors").jsonObject.keys

private fun finished(id: Long, started: String?, finished: String) =
    """{"id":$id,"status":"finished","startedOn":${started?.let { "\"$it\"" }},"finishedOn":"$finished"}"""

class PastReadTest {
    @Test
    fun `a past Read needs only a finish date and reads like any finished one to a Visitor`() = bookshelfTest {
        val (dune, emma) = listOf("Dune", "Emma").map { client.addBook(it) }
        val session = client.session()

        val response = client.send(session, HttpMethod.Post, "books/$dune/past-reads", """{"finishedOn":"2019-08-01"}""")

        assertEquals(HttpStatusCode.Created, response.status)
        val id = response.id()
        assertEquals("""{"reads":[${finished(id, null, "2019-08-01")}]}""", client.reads(dune))
        assertEquals("finished", client.status(dune))
        assertEquals("""{"reads":[]}""", client.reads(emma))
    }

    @Test
    fun `a past Read may have a start date`() = bookshelfTest {
        val book = client.addBook("Dune")
        val id = client.send(
            client.session(), HttpMethod.Post, "books/$book/past-reads",
            """{"startedOn":"2019-07-01","finishedOn":"2019-08-01"}""",
        ).id()

        assertEquals("""{"reads":[${finished(id, "2019-07-01", "2019-08-01")}]}""", client.reads(book))
    }

    @Test
    fun `a past Read can be recorded while another Read is open, which stays the Book's status`() = bookshelfTest {
        val book = client.addBook("Dune")
        val session = client.session()
        val open = client.send(session, HttpMethod.Post, "books/$book/reads", """{"startedOn":"2025-03-01"}""").id()
        client.send(session, HttpMethod.Post, "reads/$open/pause")

        val first = client.send(session, HttpMethod.Post, "books/$book/past-reads", """{"finishedOn":"2019-08-01"}""")
        val second = client.send(session, HttpMethod.Post, "books/$book/past-reads", """{"finishedOn":"2021-08-01"}""")

        assertEquals(listOf(HttpStatusCode.Created, HttpStatusCode.Created), listOf(first.status, second.status))
        assertEquals(
            """{"reads":[{"id":$open,"status":"paused","startedOn":"2025-03-01","finishedOn":null},""" +
                """${finished(second.id(), null, "2021-08-01")},${finished(first.id(), null, "2019-08-01")}]}""",
            client.reads(book),
        )
        assertEquals("paused", client.status(book))
    }

    @Test
    fun `dates of a past Read that make no sense are rejected and named`() = bookshelfTest {
        val book = client.addBook("Dune")
        val session = client.session()

        // The clock says 1 January 2026.
        for ((body, field) in listOf(
            "{}" to "finishedOn",
            """{"startedOn":"2019-07-01"}""" to "finishedOn",
            """{"finishedOn":"2019-02-30"}""" to "finishedOn",
            """{"finishedOn":"2026-01-03"}""" to "finishedOn",
            """{"startedOn":"1 May","finishedOn":"2019-08-01"}""" to "startedOn",
            """{"startedOn":"2019-08-02","finishedOn":"2019-08-01"}""" to "finishedOn",
        )) {
            val response = client.send(session, HttpMethod.Post, "books/$book/past-reads", body)
            assertEquals(HttpStatusCode.BadRequest, response.status, body)
            assertEquals(setOf(field), response.errorFields(), body)
        }
        assertEquals("""{"reads":[]}""", client.reads(book))
    }

    @Test
    fun `dates of a past Read without a start can be corrected, with the start still left open or filled in`() = bookshelfTest {
        val book = client.addBook("Dune")
        val session = client.session()
        val id = client.send(session, HttpMethod.Post, "books/$book/past-reads", """{"finishedOn":"2019-08-01"}""").id()

        val moved = client.send(session, HttpMethod.Put, "reads/$id", """{"startedOn":"","finishedOn":"2019-09-01"}""")
        assertEquals(finished(id, null, "2019-09-01"), moved.bodyAsText())

        val filled = client.send(session, HttpMethod.Put, "reads/$id", """{"startedOn":"2019-08-15","finishedOn":"2019-09-01"}""")
        assertEquals(finished(id, "2019-08-15", "2019-09-01"), filled.bodyAsText())
    }

    @Test
    fun `a Read that has a start date cannot lose it`() = bookshelfTest {
        val book = client.addBook("Dune")
        val session = client.session()
        val id = client.send(session, HttpMethod.Post, "books/$book/reads", """{"startedOn":"2025-03-01"}""").id()

        val open = client.send(session, HttpMethod.Put, "reads/$id", "{}")
        assertEquals(HttpStatusCode.BadRequest, open.status)
        assertEquals(setOf("startedOn"), open.errorFields())

        client.send(session, HttpMethod.Post, "reads/$id/finish", """{"finishedOn":"2025-04-01"}""")
        val done = client.send(session, HttpMethod.Put, "reads/$id", """{"finishedOn":"2025-04-01"}""")
        assertEquals(HttpStatusCode.BadRequest, done.status)
        assertEquals(setOf("startedOn"), done.errorFields())

        assertEquals("""{"reads":[${finished(id, "2025-03-01", "2025-04-01")}]}""", client.reads(book))
    }

    @Test
    fun `unknown Books are not found and Visitors cannot record past Reads`() = bookshelfTest {
        val book = client.addBook("Dune")
        val body = """{"finishedOn":"2019-08-01"}"""

        val unknown = client.send(client.session(), HttpMethod.Post, "books/99/past-reads", body)
        val visitor = client.send("made-up", HttpMethod.Post, "books/$book/past-reads", body)

        assertEquals(HttpStatusCode.NotFound, unknown.status)
        assertEquals(HttpStatusCode.Unauthorized, visitor.status)
        assertEquals("""{"reads":[]}""", client.reads(book))
    }
}

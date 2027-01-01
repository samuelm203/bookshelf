package bookshelf

import io.ktor.client.HttpClient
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
private suspend fun HttpClient.reads(book: Long) = owner().get("/api/books/$book/reads").bodyAsText()
private suspend fun HttpClient.status(book: Long) = owner().get("/api/books/$book").json().getValue("status").jsonPrimitive.content
private suspend fun HttpResponse.errorFields() = json().getValue("errors").jsonObject.keys

private fun finished(id: Long, started: String?, finished: String) =
    """{"id":$id,"status":"finished","startedOn":${started?.let { "\"$it\"" }},"finishedOn":"$finished"}"""

class PastReadTest {
    @Test
    fun `a past Read needs only a finish date and reads like any finished one`() = bookshelfTest {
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
    fun `a finish that is no date says what is missing`() = bookshelfTest {
        val book = client.addBook("Dune")
        val session = client.session()
        suspend fun problem(body: String) = client.send(session, HttpMethod.Post, "books/$book/past-reads", body)
            .json().getValue("errors").jsonObject.getValue("finishedOn").jsonPrimitive.content

        assertEquals("Enter a date, or only a year.", problem("{}"))
        assertEquals("Enter a year with four digits.", problem("""{"finishedOn":"19"}"""))
        assertEquals("Enter a valid date.", problem("""{"finishedOn":"2019-02-30"}"""))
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
            """{"finishedOn":"2027"}""" to "finishedOn",
            """{"finishedOn":"1899"}""" to "finishedOn",
            """{"finishedOn":"19"}""" to "finishedOn",
            """{"startedOn":"2019","finishedOn":"2019-08-01"}""" to "startedOn",
            """{"startedOn":"2019-08-02","finishedOn":"2019"}""" to "startedOn",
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
    fun `a past Read may have only a year, which counts as older than the dates in it`() = bookshelfTest {
        val book = client.addBook("Dune")
        val session = client.session()
        suspend fun record(finishedOn: String, rating: Int): Long {
            val id = client.send(session, HttpMethod.Post, "books/$book/past-reads", """{"finishedOn":"$finishedOn"}""").id()
            client.send(session, HttpMethod.Put, "reads/$id/rating", """{"rating":$rating}""")
            return id
        }
        val ids = listOf(record("2019-01-01", 5), record("2019", 1), record("2018-12-31", 2))

        val dates = Regex(""""finishedOn":"([^"]*)"""").findAll(client.reads(book)).map { it.groupValues[1] }.toList()
        assertEquals(listOf("2019-01-01", "2019", "2018-12-31"), dates)
        assertEquals("5", client.owner().get("/api/books/$book").json().getValue("rating").jsonPrimitive.content)

        client.send(session, HttpMethod.Delete, "reads/${ids[0]}")
        assertEquals("1", client.owner().get("/api/books/$book").json().getValue("rating").jsonPrimitive.content)
    }

    @Test
    fun `a finished Read can be corrected to only a year and back, unless it has Reading Sessions`() = bookshelfTest {
        val book = client.addBook("Dune")
        val session = client.session()
        val id = client.send(
            session, HttpMethod.Post, "books/$book/past-reads", """{"startedOn":"2019-07-01","finishedOn":"2019-08-01"}""",
        ).id()

        val year = client.send(session, HttpMethod.Put, "reads/$id", """{"finishedOn":"2018"}""")
        assertEquals(finished(id, null, "2018"), year.bodyAsText())
        val exact = client.send(session, HttpMethod.Put, "reads/$id", """{"finishedOn":"2018-05-01"}""")
        assertEquals(finished(id, null, "2018-05-01"), exact.bodyAsText())

        val read = client.send(session, HttpMethod.Post, "books/$book/reads", """{"startedOn":"2025-03-01"}""").id()
        client.send(session, HttpMethod.Post, "reads/$read/reading-sessions", """{"date":"2025-03-02","page":10}""")
        val unfinished = client.send(session, HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"2025"}""")
        assertEquals(setOf("finishedOn"), unfinished.errorFields())
        client.send(session, HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"2025-04-01"}""")
        val refused = client.send(session, HttpMethod.Put, "reads/$read", """{"finishedOn":"2025"}""")
        assertEquals(HttpStatusCode.BadRequest, refused.status)
        assertEquals(setOf("finishedOn"), refused.errorFields())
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

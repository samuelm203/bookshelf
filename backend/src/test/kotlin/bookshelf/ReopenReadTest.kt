package bookshelf

import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kotlin.test.Test
import kotlin.test.assertEquals

private suspend fun HttpClient.send(session: String, method: HttpMethod, path: String, body: String? = null): HttpResponse =
    request("/api/$path") {
        this.method = method
        header(HttpHeaders.Cookie, "session=$session")
        body?.let { contentType(ContentType.Application.Json); setBody(it) }
    }

private suspend fun HttpClient.session() = login(PASSWORD).sessionCookie().value
private suspend fun HttpClient.reads(book: Long) = get("/api/books/$book/reads").bodyAsText()

private suspend fun HttpClient.finishedRead(session: String, book: Long): Long {
    val read = send(session, HttpMethod.Post, "books/$book/reads", """{"startedOn":"2025-03-01"}""").id()
    send(session, HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"2025-04-01"}""")
    return read
}

class ReopenReadTest {
    @Test
    fun `a reopened Read is in progress, keeps its sessions and hides its Rating until it is finished again`() =
        bookshelfTest {
            val book = client.owner().add("""{"title":"Dune"}""").id()
            val session = client.session()
            val read = client.finishedRead(session, book)
            client.send(session, HttpMethod.Put, "reads/$read/rating", """{"rating":4}""")

            val response = client.send(session, HttpMethod.Post, "reads/$read/reopen")

            assertEquals(HttpStatusCode.OK, response.status)
            assertEquals(
                """{"reads":[{"id":$read,"status":"reading","startedOn":"2025-03-01","finishedOn":null}]}""",
                client.reads(book),
            )
            client.send(session, HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"2025-05-01"}""")
            assertEquals(
                """{"reads":[{"id":$read,"status":"finished","startedOn":"2025-03-01","finishedOn":"2025-05-01",""" +
                    """"rating":4}]}""",
                client.reads(book),
            )
        }

    @Test
    fun `sessions of a reopened Read are kept`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Dune"}""").id()
        val session = client.session()
        val read = client.send(session, HttpMethod.Post, "books/$book/reads", """{"startedOn":"2025-03-01"}""").id()
        val path = "reads/$read/reading-sessions"
        client.send(session, HttpMethod.Post, path, """{"date":"2025-03-02","page":10}""")
        client.send(session, HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"2025-04-01"}""")
        val before = client.send(session, HttpMethod.Get, path).bodyAsText()

        client.send(session, HttpMethod.Post, "reads/$read/reopen")

        assertEquals(before, client.send(session, HttpMethod.Get, path).bodyAsText())
    }

    @Test
    fun `reopening is rejected while another Read is open, and for a Read without a start date`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Dune"}""").id()
        val session = client.session()
        val first = client.finishedRead(session, book)
        client.send(session, HttpMethod.Post, "books/$book/reads", """{"startedOn":"2025-05-01"}""")
        val past = client.send(session, HttpMethod.Post, "books/$book/past-reads", """{"finishedOn":"2019-08-01"}""").id()

        assertEquals(HttpStatusCode.Conflict, client.send(session, HttpMethod.Post, "reads/$first/reopen").status)

        val other = client.owner().add("""{"title":"Emma"}""").id()
        val unknownStart =
            client.send(session, HttpMethod.Post, "books/$other/past-reads", """{"finishedOn":"2019-08-01"}""").id()
        val refused = client.send(session, HttpMethod.Post, "reads/$unknownStart/reopen")
        assertEquals(HttpStatusCode.BadRequest, refused.status)
        assertEquals(HttpStatusCode.Conflict, client.send(session, HttpMethod.Post, "reads/$past/reopen").status)
    }

    @Test
    fun `a Visitor cannot reopen a Read`() = bookshelfTest {
        val book = client.owner().add("""{"title":"Dune"}""").id()
        val read = client.finishedRead(client.session(), book)
        val before = client.reads(book)

        assertEquals(HttpStatusCode.Unauthorized, client.post("/api/reads/$read/reopen").status)
        assertEquals(before, client.reads(book))
    }
}

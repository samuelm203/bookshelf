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
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals

/** The Owner's changes to Reads. */
private class ReadApi(private val client: HttpClient, private val session: String) {
    suspend fun start(book: Long, on: String = "2025-03-01") = send(HttpMethod.Post, "books/$book/reads", """{"startedOn":"$on"}""")
    suspend fun pause(read: Long) = send(HttpMethod.Post, "reads/$read/pause")
    suspend fun resume(read: Long) = send(HttpMethod.Post, "reads/$read/resume")
    suspend fun finish(read: Long, on: String = "2025-04-01") = send(HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"$on"}""")
    suspend fun correct(read: Long, dates: String) = send(HttpMethod.Put, "reads/$read", dates)
    suspend fun delete(read: Long) = send(HttpMethod.Delete, "reads/$read")

    suspend fun send(method: HttpMethod, path: String, body: String? = null): HttpResponse = client.request("/api/$path") {
        this.method = method
        header(HttpHeaders.Cookie, "session=$session")
        body?.let { contentType(ContentType.Application.Json); setBody(it) }
    }
}

private suspend fun HttpClient.readApi() = ReadApi(this, login(PASSWORD).sessionCookie().value)
private suspend fun HttpClient.addBook(title: String) = owner().add("""{"title":"$title"}""").id()
private suspend fun HttpClient.reads(book: Long) = owner().get("/api/books/$book/reads").bodyAsText()
private suspend fun HttpClient.status(book: Long) = owner().get("/api/books/$book").json().getValue("status").jsonPrimitive.content
private suspend fun HttpClient.shelfStatuses() = owner().get("/api/shelf").json().getValue("books").jsonArray
    .associate { it.jsonObject.getValue("title").jsonPrimitive.content to it.jsonObject.getValue("status").jsonPrimitive.content }
private suspend fun HttpResponse.errorFields() = json().getValue("errors").jsonObject.keys

private fun read(id: Long, status: String, started: String, finished: String? = null) =
    """{"id":$id,"status":"$status","startedOn":"$started","finishedOn":${finished?.let { "\"$it\"" }}}"""

class ReadTest {
    @Test
    fun `the Owner sees status and dates of a Read from start to finish`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()
        assertEquals("""{"reads":[]}""", client.reads(book))

        val started = api.start(book)
        val id = started.id()
        assertEquals(HttpStatusCode.Created, started.status)
        assertEquals("""{"reads":[${read(id, "reading", "2025-03-01")}]}""", client.reads(book))

        assertEquals(read(id, "paused", "2025-03-01"), api.pause(id).bodyAsText())
        assertEquals("""{"reads":[${read(id, "paused", "2025-03-01")}]}""", client.reads(book))
        assertEquals("paused", client.status(book))

        assertEquals(read(id, "reading", "2025-03-01"), api.resume(id).bodyAsText())
        assertEquals("reading", client.status(book))

        assertEquals(read(id, "finished", "2025-03-01", "2025-04-01"), api.finish(id).bodyAsText())
        assertEquals("""{"reads":[${read(id, "finished", "2025-03-01", "2025-04-01")}]}""", client.reads(book))
        assertEquals("finished", client.status(book))
    }

    @Test
    fun `several Books can be read at once, each with its own status on the shelf`() = bookshelfTest {
        val (dune, emma, ilium) = listOf("Dune", "Emma", "Ilium").map { client.addBook(it) }
        client.addBook("Zorba")
        val api = client.readApi()

        api.start(dune)
        val paused = api.start(emma).id()
        val finished = api.start(ilium).id()
        api.pause(paused)
        api.finish(finished)

        assertEquals(
            mapOf("Dune" to "reading", "Emma" to "paused", "Ilium" to "finished", "Zorba" to "want-to-read"),
            client.shelfStatuses(),
        )
    }

    @Test
    fun `a Book has at most one Read in progress or paused`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()
        val id = api.start(book).id()

        assertEquals(HttpStatusCode.Conflict, api.start(book).status)
        api.pause(id)
        assertEquals(HttpStatusCode.Conflict, api.start(book).status)

        assertEquals("""{"reads":[${read(id, "paused", "2025-03-01")}]}""", client.reads(book))
    }

    @Test
    fun `starting several Reads at the same moment leaves one`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()

        val statuses = coroutineScope { List(20) { async { api.start(book).status } }.awaitAll() }

        assertEquals(1, statuses.count { it == HttpStatusCode.Created }, "$statuses")
        assertEquals(19, statuses.count { it == HttpStatusCode.Conflict }, "$statuses")
    }

    @Test
    fun `changes to Reads and Books at the same moment wait for each other`() = bookshelfTest {
        val books = listOf("Dune", "Emma").map { client.addBook(it) }
        val api = client.readApi()
        val owner = client.owner()
        val reads = books.map { api.start(it).id() }

        val statuses = coroutineScope {
            List(30) { round ->
                val book = books[round % 2]
                val read = reads[round % 2]
                listOf<suspend () -> HttpResponse>(
                    { api.pause(read) },
                    { api.correct(read, """{"startedOn":"2025-03-02"}""") },
                    { owner.edit(book, """{"title":"Book $book, edition $round"}""", "?allowDuplicate=true") },
                    { owner.get("/api/shelf") },
                    { owner.get("/api/books/$book/reads") },
                ).map { async { it().status } }
            }.flatten().awaitAll()
        }

        assertEquals(setOf(HttpStatusCode.OK), statuses.toSet())
    }

    @Test
    fun `a finished Book can be read again, and both Reads keep their dates`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()
        val first = api.start(book, "2024-01-01").id()
        api.finish(first, "2024-02-01")

        val second = api.start(book, "2025-01-01").id()

        val finished = read(first, "finished", "2024-01-01", "2024-02-01")
        assertEquals("""{"reads":[${read(second, "reading", "2025-01-01")},$finished]}""", client.reads(book))
        assertEquals("reading", client.status(book))

        api.finish(second, "2025-02-01")
        assertEquals("""{"reads":[${read(second, "finished", "2025-01-01", "2025-02-01")},$finished]}""", client.reads(book))
    }

    @Test
    fun `Reads are listed newest first, whatever order they were entered in`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()
        val middle = api.start(book, "2022-01-01").id().also { api.finish(it, "2022-02-01") }
        val newest = api.start(book, "2024-01-01").id().also { api.finish(it, "2024-02-01") }
        val oldest = api.start(book, "2020-01-01").id().also { api.finish(it, "2020-02-01") }

        val ids = client.owner().get("/api/books/$book/reads").json().getValue("reads").jsonArray
            .map { it.jsonObject.getValue("id").jsonPrimitive.content.toLong() }

        assertEquals(listOf(newest, middle, oldest), ids)
    }

    @Test
    fun `a paused Read can be finished directly`() = bookshelfTest {
        val api = client.readApi()
        val id = api.start(client.addBook("Dune")).id()
        api.pause(id)

        assertEquals(read(id, "finished", "2025-03-01", "2025-03-01"), api.finish(id, "2025-03-01").bodyAsText())
    }

    @Test
    fun `a finished Read cannot be paused, resumed or finished again`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()
        val id = api.start(book).id()
        api.finish(id)

        assertEquals(HttpStatusCode.Conflict, api.pause(id).status)
        assertEquals(HttpStatusCode.Conflict, api.resume(id).status)
        assertEquals(HttpStatusCode.Conflict, api.finish(id, "2025-05-01").status)
        assertEquals("""{"reads":[${read(id, "finished", "2025-03-01", "2025-04-01")}]}""", client.reads(book))
    }

    @Test
    fun `dates of a Read can be corrected without touching others or its state`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()
        val first = api.start(book, "2024-01-01").id()
        api.finish(first, "2024-02-01")
        val second = api.start(book, "2025-01-01").id()
        api.pause(second)

        assertEquals(HttpStatusCode.OK, api.correct(first, """{"startedOn":"2023-12-24","finishedOn":"2024-01-31"}""").status)
        assertEquals(HttpStatusCode.OK, api.correct(second, """{"startedOn":"2025-01-02"}""").status)

        assertEquals(
            """{"reads":[${read(second, "paused", "2025-01-02")},${read(first, "finished", "2023-12-24", "2024-01-31")}]}""",
            client.reads(book),
        )
    }

    @Test
    fun `correcting dates neither finishes nor reopens a Read`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()
        val id = api.start(book).id()

        assertEquals(HttpStatusCode.Conflict, api.correct(id, """{"startedOn":"2025-03-01","finishedOn":"2025-04-01"}""").status)
        assertEquals("reading", client.status(book))

        api.finish(id)
        val reopened = api.correct(id, """{"startedOn":"2025-03-01"}""")
        assertEquals(HttpStatusCode.BadRequest, reopened.status)
        assertEquals(setOf("finishedOn"), reopened.errorFields())
        assertEquals("finished", client.status(book))
    }

    @Test
    fun `dates that make no sense are rejected and named`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()

        // The clock says 1 January 2026.
        for (body in listOf("{}", """{"startedOn":""}""", """{"startedOn":"2025-02-30"}""", """{"startedOn":"1 May"}""",
            """{"startedOn":"0202-05-01"}""", """{"startedOn":"2026-01-03"}""")) {
            val response = api.send(HttpMethod.Post, "books/$book/reads", body)
            assertEquals(HttpStatusCode.BadRequest, response.status, body)
            assertEquals(setOf("startedOn"), response.errorFields(), body)
        }
        assertEquals("""{"reads":[]}""", client.reads(book))

        val id = api.start(book).id()
        for (date in listOf("", "2025-02-28", "2026-01-03")) {
            val response = api.finish(id, date)
            assertEquals(HttpStatusCode.BadRequest, response.status, date)
            assertEquals(setOf("finishedOn"), response.errorFields(), date)
        }
        assertEquals("reading", client.status(book))

        api.finish(id)
        val response = api.correct(id, """{"startedOn":"2025-04-02","finishedOn":"2025-04-01"}""")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertEquals(setOf("finishedOn"), response.errorFields())
    }

    @Test
    fun `tomorrow is accepted, because the Owner's day may be ahead of the server's`() = bookshelfTest {
        assertEquals(HttpStatusCode.Created, client.readApi().start(client.addBook("Dune"), "2026-01-02").status)
    }

    @Test
    fun `deleting a Read leaves the others and lets the status follow`() = bookshelfTest {
        val book = client.addBook("Dune")
        val api = client.readApi()
        val first = api.start(book, "2024-01-01").id()
        api.finish(first, "2024-02-01")
        val second = api.start(book, "2025-01-01").id()

        assertEquals(HttpStatusCode.NoContent, api.delete(second).status)
        assertEquals("""{"reads":[${read(first, "finished", "2024-01-01", "2024-02-01")}]}""", client.reads(book))
        assertEquals("finished", client.status(book))

        assertEquals(HttpStatusCode.NoContent, api.delete(first).status)
        assertEquals("want-to-read", client.status(book))
        assertEquals(HttpStatusCode.NotFound, api.delete(first).status)
    }

    @Test
    fun `removing a Book removes its Reads and no others`() = bookshelfTest {
        val (dune, emma) = listOf("Dune", "Emma").map { client.addBook(it) }
        val api = client.readApi()
        val gone = api.start(dune).id()
        val kept = api.start(emma).id()

        assertEquals(HttpStatusCode.NoContent, client.owner().remove(dune).status)

        assertEquals(HttpStatusCode.NotFound, client.owner().get("/api/books/$dune/reads").status)
        assertEquals(HttpStatusCode.NotFound, api.pause(gone).status)
        assertEquals("""{"reads":[${read(kept, "reading", "2025-03-01")}]}""", client.reads(emma))
    }

    @Test
    fun `editing a Book keeps its Reads and answers with its status`() = bookshelfTest {
        val book = client.addBook("Dun")
        client.readApi().start(book)

        val edited = client.owner().edit(book, """{"title":"Dune"}""")

        assertEquals("reading", edited.json().getValue("status").jsonPrimitive.content)
        assertEquals("reading", client.status(book))
    }

    @Test
    fun `unknown Books and Reads are not found`() = bookshelfTest {
        val api = client.readApi()

        assertEquals(HttpStatusCode.NotFound, client.owner().get("/api/books/99/reads").status)
        assertEquals(HttpStatusCode.NotFound, client.owner().get("/api/books/dune/reads").status)
        assertEquals(HttpStatusCode.NotFound, api.start(99).status)
        for (response in listOf(
            api.pause(99), api.resume(99), api.finish(99), api.delete(99),
            api.correct(99, """{"startedOn":"2025-01-01"}"""), api.send(HttpMethod.Post, "reads/dune/pause"),
        )) assertEquals(HttpStatusCode.NotFound, response.status)
    }

    @Test
    fun `a Visitor cannot change Reads`() = bookshelfTest {
        val book = client.addBook("Dune")
        val id = client.readApi().start(book).id()
        val visitor = ReadApi(client, "made-up")

        for (response in listOf(
            visitor.start(book), visitor.pause(id), visitor.resume(id), visitor.finish(id), visitor.delete(id),
            visitor.correct(id, """{"startedOn":"2025-01-01"}"""),
        )) assertEquals(HttpStatusCode.Unauthorized, response.status)
        assertEquals("""{"reads":[${read(id, "reading", "2025-03-01")}]}""", client.reads(book))
    }
}

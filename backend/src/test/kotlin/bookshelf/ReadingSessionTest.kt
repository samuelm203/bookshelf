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
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/** Requests for Reading Sessions and what they depend on, with a session cookie, which may be made up. */
private class Api(private val client: HttpClient, private val cookie: String?) {
    suspend fun send(method: HttpMethod, path: String, body: String? = null): HttpResponse = client.request("/api/$path") {
        this.method = method
        cookie?.let { header(HttpHeaders.Cookie, "session=$it") }
        body?.let { contentType(ContentType.Application.Json); setBody(it) }
    }

    suspend fun book(title: String, pages: Int? = null): Long =
        send(HttpMethod.Post, "books", """{"title":"$title","pageCount":$pages}""").id()

    suspend fun read(book: Long, startedOn: String = "2025-03-01"): Long =
        send(HttpMethod.Post, "books/$book/reads", """{"startedOn":"$startedOn"}""").id()

    suspend fun finish(read: Long) = send(HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"2025-12-01"}""")

    suspend fun list(read: Long) = send(HttpMethod.Get, "reads/$read/reading-sessions")
    suspend fun add(read: Long, body: String) = send(HttpMethod.Post, "reads/$read/reading-sessions", body)
    suspend fun edit(read: Long, id: Long, body: String) = send(HttpMethod.Put, "reads/$read/reading-sessions/$id", body)
    suspend fun remove(read: Long, id: Long) = send(HttpMethod.Delete, "reads/$read/reading-sessions/$id")

    /** The listed sessions, each as "date page/percentage>atPage/atPercentage +pagesRead". */
    suspend fun sessions(read: Long): List<String> = list(read).json().getValue("sessions").jsonArray.map {
        val s = it.jsonObject.mapValues { (_, value) -> value.jsonPrimitive.content }
        "${s["date"]} ${s["page"]}/${s["percentage"]}>${s["atPage"]}/${s["atPercentage"]} +${s["pagesRead"]}"
    }
}

private suspend fun HttpClient.ownerApi() = Api(this, login(PASSWORD).sessionCookie().value)

private fun page(date: String, page: Int) = """{"date":"$date","page":$page}"""
private fun percentage(date: String, percentage: Int) = """{"date":"$date","percentage":$percentage}"""

private suspend fun HttpResponse.errorFields() = json().getValue("errors").jsonObject.keys

class ReadingSessionTest {
    @Test
    fun `the Owner records a page or a percentage, and each is converted with the page count`() = bookshelfTest {
        val api = client.ownerApi()
        val read = api.read(api.book("Dune", pages = 400))

        val added = api.add(read, page("2025-03-02", 100))
        assertEquals(HttpStatusCode.Created, added.status)
        assertEquals(
            """{"id":${added.id()},"date":"2025-03-02","page":100,"percentage":null,"atPage":100,"atPercentage":25,"pagesRead":100,"minutes":null}""",
            added.bodyAsText(),
        )
        api.add(read, percentage("2025-03-03", 50))

        assertEquals(
            listOf("2025-03-03 null/50>200/50 +100", "2025-03-02 100/null>100/25 +100"),
            api.sessions(read),
        )
    }

    @Test
    fun `pages read follow dates and then the order of entry, also for backdated sessions`() = bookshelfTest {
        val api = client.ownerApi()
        val read = api.read(api.book("Dune", pages = 400))
        api.add(read, page("2025-03-05", 200))
        api.add(read, page("2025-03-02", 50))
        api.add(read, page("2025-03-05", 260))

        assertEquals(
            listOf("2025-03-05 260/null>260/65 +60", "2025-03-05 200/null>200/50 +150", "2025-03-02 50/null>50/12 +50"),
            api.sessions(read),
        )
    }

    @Test
    fun `correcting the page count converts earlier entries anew`() = bookshelfTest {
        val api = client.ownerApi()
        val book = api.book("Dune", pages = 400)
        val read = api.read(book)
        api.add(read, percentage("2025-03-02", 50))

        api.send(HttpMethod.Put, "books/$book", """{"title":"Dune","pageCount":600}""")

        assertEquals(listOf("2025-03-02 null/50>300/50 +300"), api.sessions(read))
    }

    @Test
    fun `without a page count nothing is converted and pages read are unknown where they cannot be told`() = bookshelfTest {
        val api = client.ownerApi()
        val read = api.read(api.book("Dune"))
        api.add(read, page("2025-03-02", 30))
        api.add(read, percentage("2025-03-03", 40))
        api.add(read, page("2025-03-04", 90))
        api.add(read, page("2025-03-05", 100))

        assertEquals(
            listOf(
                "2025-03-05 100/null>100/null +10",
                "2025-03-04 90/null>90/null +null",
                "2025-03-03 null/40>null/40 +null",
                "2025-03-02 30/null>30/null +30",
            ),
            api.sessions(read),
        )
    }

    @Test
    fun `a page is rounded down to a percentage, so only the last page is 100 percent`() = bookshelfTest {
        val api = client.ownerApi()
        val book = api.book("Dune", pages = 400)
        val read = api.read(book)
        api.add(read, page("2025-03-02", 399))
        api.add(read, page("2025-03-03", 400))

        assertEquals(
            listOf("2025-03-03 400/null>400/100 +1", "2025-03-02 399/null>399/99 +399"),
            api.sessions(read),
        )

        // The page count is corrected to less than what was entered.
        api.send(HttpMethod.Put, "books/$book", """{"title":"Dune","pageCount":200}""")
        assertEquals(listOf("2025-03-03 400/null>200/100 +0", "2025-03-02 399/null>200/100 +200"), api.sessions(read))
    }

    @Test
    fun `reaching 100 percent does not finish the Read`() = bookshelfTest {
        val api = client.ownerApi()
        val book = api.book("Dune", pages = 400)
        val read = api.read(book)

        api.add(read, percentage("2025-03-02", 100))

        assertEquals("reading", client.ownerApi().send(HttpMethod.Get, "books/$book").json().getValue("status").jsonPrimitive.content)
        assertEquals(HttpStatusCode.Created, api.add(read, page("2025-03-03", 400)).status)
    }

    @Test
    fun `sessions can be added while a Read is paused, and only corrected or deleted once it is finished`() = bookshelfTest {
        val api = client.ownerApi()
        val read = api.read(api.book("Dune", pages = 400))
        api.send(HttpMethod.Post, "reads/$read/pause")
        val first = api.add(read, page("2025-03-02", 10)).id()
        val second = api.add(read, page("2025-03-03", 20)).id()
        api.finish(read)

        assertEquals(HttpStatusCode.Conflict, api.add(read, page("2025-03-04", 30)).status)
        assertEquals(HttpStatusCode.OK, api.edit(read, first, percentage("2025-03-02", 5)).status)
        assertEquals(HttpStatusCode.NoContent, api.remove(read, second).status)

        assertEquals(listOf("2025-03-02 null/5>20/5 +20"), api.sessions(read))
    }

    @Test
    fun `entries that make no sense are rejected, named and not saved`() = bookshelfTest {
        val api = client.ownerApi()
        val read = api.read(api.book("Dune", pages = 400))
        val id = api.add(read, page("2025-03-02", 10)).id()

        // The clock says 1 January 2026, and the Read started on 1 March 2025.
        val cases = mapOf(
            """{"page":10}""" to "date",
            """{"date":"2025-02-30","page":10}""" to "date",
            """{"date":"2025-02-28","page":10}""" to "date",
            """{"date":"2026-01-03","page":10}""" to "date",
            """{"date":"2025-03-02"}""" to "page",
            """{"date":"2025-03-02","page":10,"percentage":10}""" to "percentage",
            """{"date":"2025-03-02","page":-1}""" to "page",
            """{"date":"2025-03-02","page":401}""" to "page",
            """{"date":"2025-03-02","page":1.5}""" to "page",
            """{"date":"2025-03-02","percentage":-1}""" to "percentage",
            """{"date":"2025-03-02","percentage":101}""" to "percentage",
            """{"date":"2025-03-02","percentage":1.5}""" to "percentage",
        )
        for ((body, field) in cases) {
            for (response in listOf(api.add(read, body), api.edit(read, id, body))) {
                assertEquals(HttpStatusCode.BadRequest, response.status, body)
                assertEquals(setOf(field), response.errorFields(), body)
            }
        }
        assertEquals(listOf("2025-03-02 10/null>10/2 +10"), api.sessions(read))
    }

    @Test
    fun `the limits themselves are accepted`() = bookshelfTest {
        val api = client.ownerApi()
        val read = api.read(api.book("Dune", pages = 400))
        val unknownLength = api.read(api.book("Emma"))

        for (body in listOf(page("2025-03-01", 0), percentage("2026-01-02", 0), page("2025-03-02", 400))) {
            assertEquals(HttpStatusCode.Created, api.add(read, body).status, body)
        }
        assertEquals(HttpStatusCode.Created, api.add(unknownLength, page("2025-03-02", 5000)).status)
    }

    @Test
    fun `no session is dated after the Read was finished`() = bookshelfTest {
        val api = client.ownerApi()
        val read = api.read(api.book("Dune"))
        val session = api.add(read, page("2025-03-10", 10)).id()

        val early = api.send(HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"2025-03-09"}""")
        assertEquals(setOf("finishedOn"), early.errorFields())
        assertEquals(HttpStatusCode.OK, api.send(HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"2025-03-10"}""").status)

        val moved = api.send(HttpMethod.Put, "reads/$read", """{"startedOn":"2025-03-01","finishedOn":"2025-03-09"}""")
        assertEquals(setOf("finishedOn"), moved.errorFields())
        assertEquals(setOf("date"), api.edit(read, session, page("2025-03-11", 10)).errorFields())
    }

    @Test
    fun `the start of a Read cannot be moved past its first session`() = bookshelfTest {
        val api = client.ownerApi()
        val read = api.read(api.book("Dune"))
        val other = api.read(api.book("Emma"))
        api.add(read, page("2025-03-05", 10))
        api.add(other, page("2025-03-02", 10))

        val refused = api.send(HttpMethod.Put, "reads/$read", """{"startedOn":"2025-03-06"}""")

        assertEquals(HttpStatusCode.BadRequest, refused.status)
        assertEquals(setOf("startedOn"), refused.errorFields())
        assertEquals(HttpStatusCode.OK, api.send(HttpMethod.Put, "reads/$read", """{"startedOn":"2025-03-05"}""").status)
    }

    @Test
    fun `deleting a Read or a Book deletes its sessions and no others`() = bookshelfTest {
        val api = client.ownerApi()
        val (dune, emma, ilium) = listOf("Dune", "Emma", "Ilium").map { api.book(it) }
        val (first, second, third) = listOf(dune, emma, ilium).map { api.read(it) }
        for (read in listOf(first, second, third)) api.add(read, page("2025-03-02", 10))

        api.send(HttpMethod.Delete, "reads/$first")
        api.send(HttpMethod.Delete, "books/$emma")

        assertEquals(HttpStatusCode.NotFound, api.list(first).status)
        assertEquals(HttpStatusCode.NotFound, api.list(second).status)
        assertEquals(1, api.sessions(third).size)
    }

    @Test
    fun `a session is only found under its own Read`() = bookshelfTest {
        val api = client.ownerApi()
        val (first, second) = listOf("Dune", "Emma").map { api.read(api.book(it)) }
        val id = api.add(first, page("2025-03-02", 10)).id()

        for (response in listOf(
            api.edit(second, id, page("2025-03-02", 20)), api.remove(second, id),
            api.edit(first, 99, page("2025-03-02", 20)), api.remove(first, 99),
            api.add(99, page("2025-03-02", 20)), api.list(99),
            api.send(HttpMethod.Get, "reads/dune/reading-sessions"),
        )) assertEquals(HttpStatusCode.NotFound, response.status)
        assertEquals(listOf("2025-03-02 10/null>10/null +10"), api.sessions(first))
    }

    @Test
    fun `sessions and progress never reach a Visitor`() = bookshelfTest {
        val owner = client.ownerApi()
        val book = owner.book("Dune", pages = 7919)
        val read = owner.read(book)
        val id = owner.add(read, page("2025-07-19", 4242)).id()

        for (visitor in listOf(Api(client, null), Api(client, "made-up"))) {
            for (response in listOf(
                visitor.list(read), visitor.list(99), visitor.add(read, page("2025-07-20", 1)),
                visitor.edit(read, id, page("2025-07-20", 1)), visitor.remove(read, id),
            )) {
                assertEquals(HttpStatusCode.Unauthorized, response.status)
                assertEquals("", response.bodyAsText())
            }
            for (path in listOf("shelf", "books/$book", "books/$book/reads")) {
                val body = visitor.send(HttpMethod.Get, path).bodyAsText()
                for (secret in listOf("4242", "2025-07-19", "session", "progress", "atPage")) {
                    assertFalse(secret in body, "$path: $body")
                }
            }
        }
        assertEquals(1, owner.sessions(read).size)
    }
}

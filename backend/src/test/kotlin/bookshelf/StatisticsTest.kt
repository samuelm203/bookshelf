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
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

private class StatsApi(val client: HttpClient, private val session: String) {
    suspend fun send(method: HttpMethod, path: String, body: String? = null): HttpResponse = client.request("/api/$path") {
        this.method = method
        header(HttpHeaders.Cookie, "session=$session")
        body?.let { contentType(ContentType.Application.Json); setBody(it) }
    }

    suspend fun book(title: String, pages: Int? = null): Long =
        client.owner().add("""{"title":"$title"${pages?.let { ",\"pageCount\":$it" }.orEmpty()}}""").id()

    suspend fun read(book: Long, startedOn: String): Long =
        send(HttpMethod.Post, "books/$book/reads", """{"startedOn":"$startedOn"}""").id()

    suspend fun finish(read: Long, on: String) = send(HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"$on"}""")

    suspend fun past(book: Long, finishedOn: String): Long =
        send(HttpMethod.Post, "books/$book/past-reads", """{"finishedOn":"$finishedOn"}""").id()

    suspend fun session(read: Long, date: String, page: Int) =
        send(HttpMethod.Post, "reads/$read/reading-sessions", """{"date":"$date","page":$page}""")

    suspend fun statistics() = send(HttpMethod.Get, "statistics").bodyAsText()
}

private suspend fun HttpClient.signedIn() = StatsApi(this, login(PASSWORD).sessionCookie().value)

private val today: LocalDate get() = LocalDate.now(TestClock())

class StatisticsTest {
    @Test
    fun `books count every finished Read, and pages follow session dates or else the finish year`() = bookshelfTest {
        val owner = client.signedIn()
        val dune = owner.book("Dune", pages = 400)
        val read = owner.read(dune, "2024-12-01")
        owner.session(read, "2024-12-30", 100)
        owner.session(read, "2025-01-02", 400)
        owner.finish(read, "2025-01-02")
        owner.past(dune, "2023-05-01")
        owner.past(owner.book("Emma"), "2023")

        assertEquals(
            """{"years":[{"year":2025,"books":1,"pages":300,"minutes":0},{"year":2024,"books":0,"pages":100,"minutes":0},""" +
                """{"year":2023,"books":2,"pages":400,"minutes":0}],"currentStreak":0,"longestStreak":1,"pace":200.0,"pagesPerHour":null}""",
            owner.statistics(),
        )
    }

    @Test
    fun `a Streak counts consecutive days, also from sessions added later and Books without a page count`() =
        bookshelfTest {
            val owner = client.signedIn()
            val dune = owner.read(owner.book("Dune", pages = 400), "2025-03-01")
            val emma = owner.read(owner.book("Emma"), "2025-03-01")
            owner.session(dune, today.minusDays(1).toString(), 30)
            owner.session(emma, today.minusDays(3).toString(), 10)
            assertEquals(true, """"currentStreak":1,"longestStreak":1""" in owner.statistics())

            owner.session(emma, today.minusDays(2).toString(), 20)

            val after = owner.statistics()
            assertEquals(true, """"currentStreak":3,"longestStreak":3""" in after, after)
            // Only Dune has a page count: 30 pages on one day.
            assertEquals(true, """"pace":30.0""" in after, after)
        }

    @Test
    fun `deleting a Read removes its contribution`() = bookshelfTest {
        val owner = client.signedIn()
        val read = owner.read(owner.book("Dune", pages = 400), "2025-03-01")
        owner.session(read, "2025-03-02", 50)
        owner.finish(read, "2025-03-02")

        owner.send(HttpMethod.Delete, "reads/$read")

        assertEquals("""{"years":[],"currentStreak":0,"longestStreak":0,"pace":null,"pagesPerHour":null}""", owner.statistics())
    }

    @Test
    fun `statistics never reach a Visitor`() = bookshelfTest {
        client.signedIn().past(client.signedIn().book("Dune", pages = 400), "2025-01-01")

        val response = client.get("/api/statistics")

        assertEquals(HttpStatusCode.Unauthorized, response.status)
        assertEquals("", response.bodyAsText())
    }
}

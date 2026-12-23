package bookshelf

import io.ktor.client.request.get
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals

private suspend fun Owner.book(title: String, pages: Int?) = add("""{"title":"$title","pageCount":$pages}""").id()
private suspend fun Owner.read(book: Long) = post("/api/books/$book/reads", """{"startedOn":"2025-03-01"}""").id()
private suspend fun Owner.log(read: Long, date: String, page: Int, minutes: String? = null): HttpResponse =
    post("/api/reads/$read/reading-sessions", """{"date":"$date","page":$page,"minutes":$minutes}""")
private suspend fun Owner.minutesLeft(read: Long) =
    get("/api/reads/$read/reading-sessions").json().getValue("minutesLeft").jsonPrimitive.content
private suspend fun Owner.speed() = get("/api/statistics").json().getValue("pagesPerHour").jsonPrimitive.content

class ReadingTimeTest {
    @Test
    fun `a Reading Session can have a duration, which can be corrected and removed`() = bookshelfTest {
        val owner = client.owner()
        val read = owner.read(owner.book("Dune", 400))
        val sessions = "/api/reads/$read/reading-sessions"

        val id = owner.log(read, "2025-03-02", 40, "45").id()
        assertEquals("45", owner.get(sessions).json().getValue("sessions").jsonArray[0].jsonObject["minutes"].toString())

        assertEquals("50", owner.put("$sessions/$id", """{"date":"2025-03-02","page":40,"minutes":50}""").json()["minutes"].toString())
        assertEquals("null", owner.put("$sessions/$id", """{"date":"2025-03-02","page":40}""").json()["minutes"].toString())
    }

    @Test
    fun `a duration is a whole number of minutes within a day`() = bookshelfTest {
        val owner = client.owner()
        val read = owner.read(owner.book("Dune", 400))
        for (minutes in listOf("0", "-5", "1.5", "1441")) {
            val response = owner.log(read, "2025-03-02", 40, minutes)
            assertEquals(HttpStatusCode.BadRequest, response.status, minutes)
            assertEquals(setOf("minutes"), response.json().getValue("errors").jsonObject.keys)
        }
        assertEquals(HttpStatusCode.Created, owner.log(read, "2025-03-02", 40, "1440").status)
    }

    @Test
    fun `statistics show the reading time of each year`() = bookshelfTest {
        val owner = client.owner()
        val read = owner.read(owner.book("Dune", 400))
        val unknown = owner.read(owner.book("Emma", null))
        owner.log(read, "2025-03-02", 40, "45")
        owner.log(read, "2025-03-03", 60)
        owner.log(unknown, "2025-04-01", 10, "15")
        owner.log(read, "2026-01-01", 90, "30")

        val minutes = owner.get("/api/statistics").json().getValue("years").jsonArray
            .associate { it.jsonObject["year"].toString() to it.jsonObject["minutes"].toString() }
        assertEquals(mapOf("2026" to "30", "2025" to "60"), minutes)
    }

    @Test
    fun `pages per hour come only from sessions with a duration and known pages`() = bookshelfTest {
        val owner = client.owner()
        val read = owner.read(owner.book("Dune", 400))
        val unknown = owner.read(owner.book("Emma", null))
        assertEquals("null", owner.speed())

        owner.log(read, "2025-03-02", 100)
        assertEquals("null", owner.speed())
        owner.log(read, "2025-03-03", 130, "60")
        owner.log(read, "2025-03-04", 140, "30")
        owner.post("/api/reads/$unknown/reading-sessions", """{"date":"2025-03-04","percentage":50,"minutes":600}""")

        assertEquals("26.7", owner.speed())
    }

    @Test
    fun `the time left follows the speed of the Read, or else of all Books`() = bookshelfTest {
        val owner = client.owner()
        val dune = owner.read(owner.book("Dune", 400))
        val emma = owner.read(owner.book("Emma", 90))
        val unknown = owner.read(owner.book("Beowulf", null))
        assertEquals("null", owner.minutesLeft(dune))

        owner.log(dune, "2025-03-02", 100, "120")
        assertEquals("360", owner.minutesLeft(dune))
        assertEquals("108", owner.minutesLeft(emma))
        assertEquals("null", owner.minutesLeft(unknown))

        // From now on Emma has a speed of its own: 30 pages in an hour.
        owner.log(emma, "2025-03-02", 30, "60")
        assertEquals("120", owner.minutesLeft(emma))

        owner.post("/api/reads/$emma/finish", """{"finishedOn":"2025-04-01"}""")
        assertEquals("null", owner.minutesLeft(emma))
    }

    @Test
    fun `durations never reach a Visitor`() = bookshelfTest {
        val owner = client.owner()
        val book = owner.book("Dune", 400)
        val read = owner.read(book)
        owner.log(read, "2025-03-02", 40, "777")

        for (path in listOf("shelf", "books/$book", "books/$book/reads", "reads/$read/reading-sessions", "statistics")) {
            val body = client.get("/api/$path").bodyAsText()
            assertEquals(false, "777" in body || "inutes" in body || "pagesPerHour" in body, "$path: $body")
        }
    }
}

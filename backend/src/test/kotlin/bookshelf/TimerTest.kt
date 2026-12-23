package bookshelf

import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Duration
import kotlin.test.Test
import kotlin.test.assertEquals

private const val TODAY = "2026-01-01"

private suspend fun Owner.book(title: String, pages: Int? = 400) = add("""{"title":"$title","pageCount":$pages}""").id()
private suspend fun Owner.start(book: Long, date: String = TODAY) = post("/api/books/$book/timer", """{"date":"$date"}""")
private suspend fun Owner.timer(): JsonObject? = get("/api/timer").json().getValue("timer").takeIf { it != JsonNull }?.jsonObject
private fun JsonObject.text(name: String) = getValue(name).jsonPrimitive.content
private suspend fun Owner.stop(session: String, more: String = "", id: String? = null): HttpResponse =
    post("/api/timer/${id ?: timer()!!.text("id")}/stop", """{"session":$session$more}""")
private suspend fun Owner.reads(book: Long) = get("/api/books/$book/reads").json().getValue("reads").jsonArray.map { it.jsonObject }
private suspend fun Owner.sessions(read: String) = get("/api/reads/$read/reading-sessions").json().getValue("sessions").jsonArray
    .map { it.jsonObject }.map { "${it.text("date")} p${it.text("page")} ${it.text("minutes")}min" }
private suspend fun HttpResponse.errorFields() = json().getValue("errors").jsonObject.keys

class TimerTest {
    @Test
    fun `a Timer runs on the server and becomes a Reading Session when stopped`() {
        val clock = TestClock()
        bookshelfTest(clock = clock) {
            val owner = client.owner()
            val dune = owner.book("Dune")
            assertEquals(null, owner.timer())

            assertEquals(HttpStatusCode.Created, owner.start(dune).status)
            clock.advance(Duration.ofSeconds(2712))

            // Another device sees the same Timer.
            val timer = client.owner().timer()!!
            assertEquals(listOf("Dune", "$dune", TODAY, "2712", "400", "null"),
                listOf("title", "bookId", "date", "elapsedSeconds", "pageCount", "page").map { timer.text(it) })

            assertEquals(HttpStatusCode.OK, owner.stop("""{"date":"$TODAY","page":40,"minutes":45}""").status)
            assertEquals(null, owner.timer())
            assertEquals(listOf("$TODAY p40 45min"), owner.sessions(timer.text("readId")))
            assertEquals("reading", owner.reads(dune).single().text("status"))
        }
    }

    @Test
    fun `starting a Timer starts a Read, continues an open one, and resumes a paused one`() = bookshelfTest {
        val owner = client.owner()
        val dune = owner.book("Dune")

        owner.start(dune)
        val read = owner.reads(dune).single()
        assertEquals(listOf("reading", TODAY), listOf(read.text("status"), read.text("startedOn")))
        owner.stop("""{"date":"$TODAY","page":40}""", ""","outcome":"pause"""")
        assertEquals("paused", owner.reads(dune).single().text("status"))

        owner.start(dune)
        assertEquals(read.text("id"), owner.timer()!!.text("readId"))
        assertEquals("40", owner.timer()!!.text("page"))
        assertEquals("reading", owner.reads(dune).single().text("status"))

        owner.stop("""{"date":"$TODAY","page":400}""", ""","outcome":"finish"""")
        owner.start(dune)
        assertEquals(listOf("reading", "finished"), owner.reads(dune).map { it.text("status") })
    }

    @Test
    fun `at most one Timer runs`() = bookshelfTest {
        val owner = client.owner()
        val dune = owner.book("Dune")
        val emma = owner.book("Emma")
        owner.start(dune)

        assertEquals(HttpStatusCode.Conflict, owner.start(emma).status)
        assertEquals(HttpStatusCode.Conflict, owner.start(dune).status)
        assertEquals(emptyList(), owner.reads(emma))
        assertEquals("Dune", owner.timer()!!.text("title"))
        assertEquals(HttpStatusCode.NotFound, owner.start(99).status)
        assertEquals(setOf("date"), owner.start(emma, "2027-01-01").errorFields())
    }

    @Test
    fun `reading past midnight counts for the day the Timer was started`() {
        val clock = TestClock()
        bookshelfTest(clock = clock) {
            val owner = client.owner()
            val dune = owner.book("Dune")
            owner.start(dune)
            clock.advance(Duration.ofHours(14))

            assertEquals(TODAY, owner.timer()!!.text("date"))
            owner.stop("""{"date":"$TODAY","page":400,"minutes":840}""", ""","outcome":"finish","rating":5""")

            val read = owner.reads(dune).single()
            assertEquals(listOf("finished", TODAY, "5"), listOf("status", "finishedOn", "rating").map { read.text(it) })
        }
    }

    @Test
    fun `a wrong entry keeps the Timer running and changes nothing`() = bookshelfTest {
        val owner = client.owner()
        val dune = owner.book("Dune")
        owner.start(dune)

        for ((request, field) in listOf(
            ("""{"date":"$TODAY"}""" to "") to "page",
            ("""{"date":"$TODAY","page":401}""" to ""","outcome":"finish"""") to "page",
            ("""{"date":"2025-12-31","page":4}""" to "") to "date",
            ("""{"date":"$TODAY","page":4,"minutes":0}""" to "") to "minutes",
            ("""{"date":"$TODAY","page":4}""" to ""","rating":4""") to "rating",
            ("""{"date":"$TODAY","page":4}""" to ""","outcome":"finish","rating":6""") to "rating",
        )) {
            val response = owner.stop(request.first, request.second)
            assertEquals(HttpStatusCode.BadRequest, response.status, "$request")
            assertEquals(setOf(field), response.errorFields(), "$request")
        }
        assertEquals("Dune", owner.timer()!!.text("title"))
        assertEquals("reading", owner.reads(dune).single().text("status"))
        assertEquals(emptyList(), owner.sessions(owner.timer()!!.text("readId")))
    }

    @Test
    fun `a Timer can be discarded, and stopped only once`() = bookshelfTest {
        val owner = client.owner()
        val dune = owner.book("Dune")
        val cookie = client.login(PASSWORD).sessionCookie().value
        owner.start(dune)
        val id = owner.timer()!!.text("id")

        suspend fun discard() = client.delete("/api/timer/$id") { header(HttpHeaders.Cookie, "session=$cookie") }.status
        assertEquals(HttpStatusCode.NoContent, discard())
        assertEquals(null, owner.timer())
        assertEquals(HttpStatusCode.NotFound, discard())

        // A late answer to the old Timer must not stop a new one.
        owner.start(dune)
        assertEquals(HttpStatusCode.NotFound, owner.stop("""{"date":"$TODAY","page":4}""", id = id).status)
        assertEquals("Dune", owner.timer()!!.text("title"))
    }

    @Test
    fun `no running time is lost unnoticed`() = bookshelfTest {
        val owner = client.owner()
        val dune = owner.book("Dune")
        owner.start(dune)
        val read = owner.timer()!!.text("readId").toLong()
        val cookie = client.login(PASSWORD).sessionCookie().value
        suspend fun delete(path: String) = client.delete("/api/$path") { header(HttpHeaders.Cookie, "session=$cookie") }.status

        assertEquals(HttpStatusCode.Conflict, owner.post("/api/reads/$read/finish", """{"finishedOn":"$TODAY"}""").status)
        assertEquals(HttpStatusCode.Conflict, owner.post("/api/reads/$read/pause", "").status)
        assertEquals(setOf("startedOn"), owner.put("/api/reads/$read", """{"startedOn":"2026-01-02"}""").errorFields())
        assertEquals(HttpStatusCode.Conflict, delete("reads/$read"))
        assertEquals(HttpStatusCode.Conflict, delete("books/$dune"))
        assertEquals("Dune", owner.timer()!!.text("title"))

        assertEquals(HttpStatusCode.NoContent, delete("reads/$read?discardTimer=true"))
        assertEquals(null, owner.timer())
        owner.start(dune)
        assertEquals(HttpStatusCode.NoContent, delete("books/$dune?discardTimer=true"))
        assertEquals(null, owner.timer())
    }

    @Test
    fun `a Visitor neither sees nor changes the Timer`() = bookshelfTest {
        val owner = client.owner()
        val dune = owner.book("Dune")
        owner.start(dune)
        val id = owner.timer()!!.text("id")

        val seen = client.get("/api/timer")
        assertEquals(HttpStatusCode.Unauthorized, seen.status)
        assertEquals("", seen.bodyAsText())
        for ((path, body) in listOf("books/$dune/timer" to """{"date":"$TODAY"}""", "timer/$id/stop" to """{"session":{"date":"$TODAY","page":4}}""")) {
            val response = client.post("/api/$path") { contentType(ContentType.Application.Json); setBody(body) }
            assertEquals(HttpStatusCode.Unauthorized, response.status, path)
        }
        assertEquals(HttpStatusCode.Unauthorized, client.delete("/api/timer/$id").status)
        assertEquals("Dune", owner.timer()!!.text("title"))
    }
}

package bookshelf

import io.ktor.client.HttpClient
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kotlinx.serialization.json.jsonObject
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals

private suspend fun Owner.set(year: Int, books: String) = put("/api/goals/$year", """{"books":$books}""")
private suspend fun Owner.goals() = get("/api/goals").bodyAsText()
private suspend fun Owner.finish(title: String, vararg dates: String) {
    val book = add("""{"title":"$title"}""").id()
    for (date in dates) post("/api/books/$book/past-reads", """{"finishedOn":"$date"}""")
}
private suspend fun HttpClient.remove(year: Int): HttpStatusCode {
    val cookie = login(PASSWORD).sessionCookie().value
    return delete("/api/goals/$year") { header(HttpHeaders.Cookie, "session=$cookie") }.status
}

class GoalTest {
    @Test
    fun `each year has its own goal, which can be set, changed and removed`() = bookshelfTest {
        val owner = client.owner()
        assertEquals("""{"goals":[]}""", owner.goals())

        assertEquals(HttpStatusCode.NoContent, owner.set(2025, "20").status)
        owner.set(2026, "30")
        owner.set(2026, "24")
        assertEquals(
            """{"goals":[{"year":2026,"books":24,"finished":0,"ahead":0},{"year":2025,"books":20,"finished":0,"ahead":null}]}""",
            owner.goals(),
        )

        assertEquals(HttpStatusCode.NoContent, client.remove(2026))
        assertEquals(HttpStatusCode.NotFound, client.remove(2026))
        assertEquals("""{"goals":[{"year":2025,"books":20,"finished":0,"ahead":null}]}""", owner.goals())
    }

    @Test
    fun `finished Reads count, also when reading again and with only a year`() = bookshelfTest {
        val owner = client.owner()
        owner.finish("Dune", "2025-02-01", "2025-08-01", "2024-05-01")
        owner.finish("Emma", "2025")
        owner.set(2025, "3")

        assertEquals("""{"goals":[{"year":2025,"books":3,"finished":3,"ahead":null}]}""", owner.goals())
    }

    @Test
    fun `the current year tells whether the Owner is on track`() {
        // 182 of 365 days are gone, so 14.96 of 30 Books are due.
        for ((finished, ahead) in listOf(12 to -2, 14 to 0, 16 to 2)) {
            bookshelfTest(clock = TestClock(Instant.parse("2026-07-02T12:00:00Z"))) {
                val owner = client.owner()
                owner.finish("Dune", *Array(finished) { "2026-03-%02d".format(it + 1) })
                owner.set(2026, "30")
                assertEquals("""{"goals":[{"year":2026,"books":30,"finished":$finished,"ahead":$ahead}]}""", owner.goals())
            }
        }
    }

    @Test
    fun `a goal is a whole number of Books for a year up to the next one`() = bookshelfTest {
        val owner = client.owner()
        for (books in listOf("0", "-1", "1.5", "1001", "\"12\"", "null")) {
            val response = owner.set(2026, books)
            assertEquals(HttpStatusCode.BadRequest, response.status, books)
            assertEquals(setOf("books"), response.json().getValue("errors").jsonObject.keys)
        }
        assertEquals(HttpStatusCode.NoContent, owner.set(2027, "1000").status)
        assertEquals(HttpStatusCode.NotFound, owner.set(2028, "12").status)
    }

    @Test
    fun `a Visitor neither sees nor changes goals`() = bookshelfTest {
        client.owner().set(2026, "30")

        val seen = client.get("/api/goals")
        assertEquals(HttpStatusCode.Unauthorized, seen.status)
        assertEquals("", seen.bodyAsText())
        val changed = client.put("/api/goals/2026") { contentType(ContentType.Application.Json); setBody("""{"books":1}""") }
        assertEquals(HttpStatusCode.Unauthorized, changed.status)
        assertEquals(HttpStatusCode.Unauthorized, client.delete("/api/goals/2026").status)
        assertEquals(true, """"books":30""" in client.owner().goals())
    }
}

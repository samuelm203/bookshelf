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
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals

private class Rater(private val client: HttpClient, private val session: String) {
    suspend fun finishedRead(book: Long, on: String): Long =
        send(HttpMethod.Post, "books/$book/past-reads", """{"finishedOn":"$on"}""").id()

    suspend fun openRead(book: Long): Long = send(HttpMethod.Post, "books/$book/reads", """{"startedOn":"2025-03-01"}""").id()

    suspend fun rate(read: Long, stars: Any) = send(HttpMethod.Put, "reads/$read/rating", """{"rating":$stars}""")

    suspend fun unrate(read: Long) = send(HttpMethod.Delete, "reads/$read/rating")

    suspend fun send(method: HttpMethod, path: String, body: String? = null): HttpResponse = client.request("/api/$path") {
        this.method = method
        header(HttpHeaders.Cookie, "session=$session")
        body?.let { contentType(ContentType.Application.Json); setBody(it) }
    }
}

private suspend fun HttpClient.rater() = Rater(this, login(PASSWORD).sessionCookie().value)
private suspend fun HttpClient.addBook(title: String) = owner().add("""{"title":"$title"}""").id()

/** The Ratings of a Book's Reads as a Visitor sees them, by Read. */
private suspend fun HttpClient.ratings(book: Long): Map<Long, Int?> =
    get("/api/books/$book/reads").json().getValue("reads").jsonArray.map { it.jsonObject }.associate {
        it.getValue("id").jsonPrimitive.content.toLong() to it["rating"]?.jsonPrimitive?.content?.toInt()
    }

private suspend fun HttpClient.bookRating(book: Long) =
    get("/api/books/$book").json()["rating"]?.jsonPrimitive?.content?.toInt()

private suspend fun HttpClient.shelfRatings(): Map<String, Int?> =
    get("/api/shelf").json().getValue("books").jsonArray.map { it.jsonObject }.associate {
        it.getValue("title").jsonPrimitive.content to it["rating"]?.jsonPrimitive?.content?.toInt()
    }

class RatingTest {
    @Test
    fun `the Owner rates a finished Read, changes the Rating and removes it`() = bookshelfTest {
        val (dune, emma) = listOf("Dune", "Emma").map { client.addBook(it) }
        val owner = client.rater()
        val read = owner.finishedRead(dune, "2024-02-01")
        val other = owner.finishedRead(emma, "2024-02-01")
        assertEquals(mapOf(read to null), client.ratings(dune))

        val rated = owner.rate(read, 1)
        assertEquals(HttpStatusCode.OK, rated.status)
        assertEquals(
            """{"id":$read,"status":"finished","startedOn":null,"finishedOn":"2024-02-01","rating":1}""",
            rated.bodyAsText(),
        )
        owner.rate(read, 5)
        assertEquals(mapOf(read to 5), client.ratings(dune))
        assertEquals(mapOf(other to null), client.ratings(emma))

        assertEquals(HttpStatusCode.OK, owner.unrate(read).status)
        assertEquals(mapOf(read to null), client.ratings(dune))
    }

    @Test
    fun `each Read keeps its own Rating, and the Book shows the one of the most recently finished`() = bookshelfTest {
        val (dune, emma) = listOf("Dune", "Emma").map { client.addBook(it) }
        client.addBook("Zorba")
        val owner = client.rater()
        val newer = owner.finishedRead(dune, "2024-02-01")
        owner.rate(newer, 4)
        // Recorded later, but finished earlier.
        val older = owner.finishedRead(dune, "2020-02-01")
        owner.rate(older, 2)
        owner.rate(owner.finishedRead(emma, "2023-02-01"), 3)

        assertEquals(mapOf(newer to 4, older to 2), client.ratings(dune))
        assertEquals(mapOf("Dune" to 4, "Emma" to 3, "Zorba" to null), client.shelfRatings())
        assertEquals(4, client.bookRating(dune))
        assertEquals(3, client.bookRating(emma))

        // An open Read does not hide the Rating.
        owner.openRead(dune)
        assertEquals(4, client.shelfRatings()["Dune"])

        // Correcting dates keeps the Rating and can change which Read is the most recent.
        owner.send(HttpMethod.Put, "reads/$older", """{"finishedOn":"2025-02-01"}""")
        assertEquals(mapOf(newer to 4, older to 2), client.ratings(dune).filterValues { it != null })
        assertEquals(2, client.bookRating(dune))
    }

    @Test
    fun `an unrated most recent Read leaves the Book without a Rating`() = bookshelfTest {
        val book = client.addBook("Dune")
        val owner = client.rater()
        owner.rate(owner.finishedRead(book, "2020-02-01"), 5)
        owner.finishedRead(book, "2024-02-01")

        assertEquals(mapOf("Dune" to null), client.shelfRatings())
        assertEquals(null, client.bookRating(book))
    }

    @Test
    fun `a Read that is not finished cannot be rated`() = bookshelfTest {
        val book = client.addBook("Dune")
        val owner = client.rater()
        val read = owner.openRead(book)

        assertEquals(HttpStatusCode.Conflict, owner.rate(read, 3).status)
        owner.send(HttpMethod.Post, "reads/$read/pause")
        assertEquals(HttpStatusCode.Conflict, owner.rate(read, 3).status)
        assertEquals(mapOf(read to null), client.ratings(book))

        owner.send(HttpMethod.Post, "reads/$read/finish", """{"finishedOn":"2025-04-01"}""")
        assertEquals(mapOf(read to null), client.ratings(book))
    }

    @Test
    fun `only 1 to 5 whole stars make a Rating`() = bookshelfTest {
        val book = client.addBook("Dune")
        val owner = client.rater()
        val read = owner.finishedRead(book, "2024-02-01")
        owner.rate(read, 3)

        for (stars in listOf("0", "6", "-1", "2.5", "\"4\"", "null", "true", "[4]", "99999999999")) {
            val response = owner.rate(read, stars)
            assertEquals(HttpStatusCode.BadRequest, response.status, stars)
            assertEquals(setOf("rating"), response.json().getValue("errors").jsonObject.keys, stars)
        }
        assertEquals(HttpStatusCode.BadRequest, owner.send(HttpMethod.Put, "reads/$read/rating", "{}").status)
        assertEquals(mapOf(read to 3), client.ratings(book))
    }

    @Test
    fun `unknown Reads are not found and Visitors cannot rate`() = bookshelfTest {
        val book = client.addBook("Dune")
        val owner = client.rater()
        val read = owner.finishedRead(book, "2024-02-01")
        owner.rate(read, 3)
        val visitor = Rater(client, "made-up")

        assertEquals(HttpStatusCode.NotFound, owner.rate(99, 3).status)
        assertEquals(HttpStatusCode.NotFound, owner.unrate(99).status)
        assertEquals(HttpStatusCode.Unauthorized, visitor.rate(read, 1).status)
        assertEquals(HttpStatusCode.Unauthorized, visitor.unrate(read).status)
        assertEquals(mapOf(read to 3), client.ratings(book))
    }
}

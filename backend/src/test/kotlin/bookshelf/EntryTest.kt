package bookshelf

import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals

private const val DUNE = """{"title":"Dune","authors":["Frank Herbert"]}"""

private suspend fun Owner.enter(entry: String, key: String? = null) = post("/api/entries", entry, key)
private suspend fun Owner.field(book: Long, name: String) = get("/api/books/$book").json()[name]?.jsonPrimitive?.content
private suspend fun Owner.finishDates(book: Long) =
    Regex(""""finishedOn":"([^"]*)"""").findAll(get("/api/books/$book/reads").bodyAsText()).map { it.groupValues[1] }.toList()
private suspend fun HttpResponse.bookId() = json().getValue("bookId").jsonPrimitive.content.toLong()

class EntryTest {
    @Test
    fun `an entry adds a Book with its finished Read and Rating`() = bookshelfTest {
        val owner = client.owner()

        val exact = owner.enter("""{"details":$DUNE,"finishedOn":"2019-08-01","rating":4}""")
        val year = owner.enter("""{"details":{"title":"Emma"},"finishedOn":"2018"}""")

        assertEquals(listOf(HttpStatusCode.Created, HttpStatusCode.Created), listOf(exact.status, year.status))
        assertEquals(listOf("finished", "4"), listOf("status", "rating").map { owner.field(exact.bookId(), it) })
        assertEquals(listOf("2019-08-01"), owner.finishDates(exact.bookId()))
        assertEquals(listOf("2018"), owner.finishDates(year.bookId()))
        assertEquals(null, owner.field(year.bookId(), "rating"))
    }

    @Test
    fun `an entry without date and year becomes Want to Read`() = bookshelfTest {
        val owner = client.owner()

        val id = owner.enter("""{"details":$DUNE,"finishedOn":" "}""").bookId()

        assertEquals("want-to-read", owner.field(id, "status"))
        assertEquals(emptyList(), owner.finishDates(id))
    }

    @Test
    fun `the cover from a catalogue is kept, and a missing one does not stop the entry`() {
        val fake = FakeCatalogues("covers.openlibrary.org" to image(JPEG))
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()

            val found = owner.enter("""{"details":$DUNE,"cover":"openlibrary:77"}""")
            val unknown = owner.enter("""{"details":{"title":"Emma"},"cover":"nowhere:1"}""")

            assertEquals("true", found.json().getValue("hasCover").toString())
            assertEquals(HttpStatusCode.Created, unknown.status)
            assertEquals("false", unknown.json().getValue("hasCover").toString())
        }
    }

    @Test
    fun `Books that are on the shelf already are pointed out before and while saving`() = bookshelfTest {
        val owner = client.owner()
        val id = owner.add(DUNE).id()
        val duplicates = Json.parseToJsonElement("""{"duplicates":[{"id":$id,"title":"Dune","authors":["Frank Herbert"]}]}""").jsonObject

        assertEquals(duplicates, owner.post("/api/books/duplicates", DUNE).json())
        assertEquals("""{"duplicates":[]}""", owner.post("/api/books/duplicates", """{"title":"Emma"}""").bodyAsText())

        val refused = owner.enter("""{"details":$DUNE,"finishedOn":"2019"}""")
        assertEquals(HttpStatusCode.Conflict, refused.status)
        assertEquals(duplicates, refused.json())
        assertEquals(listOf("Dune"), client.shelfTitles())
        assertEquals(emptyList(), owner.finishDates(id))
    }

    @Test
    fun `an entry for a Book on the shelf adds only a Read`() = bookshelfTest {
        val owner = client.owner()
        val id = owner.add(DUNE).id()

        assertEquals(HttpStatusCode.OK, owner.enter("""{"bookId":$id,"finishedOn":"2019","rating":3}""").status)
        assertEquals(HttpStatusCode.OK, owner.enter("""{"bookId":$id,"finishedOn":"2020-02-01"}""").status)
        assertEquals(HttpStatusCode.OK, owner.enter("""{"bookId":$id}""").status)

        assertEquals(listOf("2020-02-01", "2019"), owner.finishDates(id))
        assertEquals(listOf("Dune"), client.shelfTitles())
        assertEquals(HttpStatusCode.NotFound, owner.enter("""{"bookId":99,"finishedOn":"2019"}""").status)
    }

    @Test
    fun `two Reads of a Book in the same year are both kept, each only once`() = bookshelfTest {
        val owner = client.owner()
        val id = owner.add(DUNE).id()

        for ((key, rating) in listOf("first" to 3, "first" to 3, "second" to 5, "second" to 5)) {
            val answer = owner.enter("""{"bookId":$id,"finishedOn":"2020","rating":$rating}""", key)
            assertEquals(HttpStatusCode.OK, answer.status)
        }

        assertEquals(listOf("2020", "2020"), owner.finishDates(id))
        val ratings = Regex(""""rating":(\d)""").findAll(owner.get("/api/books/$id/reads").bodyAsText()).map { it.groupValues[1] }
        assertEquals(setOf("3", "5"), ratings.toSet())
    }

    @Test
    fun `a new Book that is sent again with its key is saved once`() = bookshelfTest {
        val owner = client.owner()
        val entry = """{"details":$DUNE,"finishedOn":"2019"}"""

        val id = owner.enter(entry, "key").bookId()
        val again = owner.enter(entry, "key")
        // The Book was pointed out in the meantime, so the same entry is now meant for the one on the shelf.
        val pointedOut = owner.enter("""{"bookId":$id,"finishedOn":"2019"}""", "key")

        assertEquals(listOf(HttpStatusCode.OK, HttpStatusCode.OK), listOf(again.status, pointedOut.status))
        assertEquals(id, again.bookId())
        assertEquals(listOf("Dune"), client.shelfTitles())
        assertEquals(listOf("2019"), owner.finishDates(id))

        owner.remove(id)
        assertEquals(HttpStatusCode.OK, owner.enter(entry, "key").status)
        assertEquals(emptyList(), client.shelfTitles())
    }

    @Test
    fun `an entry refused as a duplicate can be sent for the Book on the shelf with the same key`() = bookshelfTest {
        val owner = client.owner()
        val id = owner.add(DUNE).id()

        assertEquals(HttpStatusCode.Conflict, owner.enter("""{"details":$DUNE,"finishedOn":"2019"}""", "key").status)
        assertEquals(HttpStatusCode.OK, owner.enter("""{"bookId":$id,"finishedOn":"2019"}""", "key").status)
        assertEquals(listOf("2019"), owner.finishDates(id))
    }

    @Test
    fun `what is wrong with an entry is named, and nothing of it is saved`() = bookshelfTest {
        val owner = client.owner()
        for ((entry, field) in listOf(
            """{"details":{"title":" "}}""" to "title",
            """{"details":$DUNE,"finishedOn":"2027"}""" to "finishedOn",
            """{"details":$DUNE,"finishedOn":"soon"}""" to "finishedOn",
            """{"details":$DUNE,"finishedOn":"2019","rating":6}""" to "rating",
            """{"details":$DUNE,"rating":5}""" to "rating",
        )) {
            val response = owner.enter(entry)
            assertEquals(HttpStatusCode.BadRequest, response.status, entry)
            assertEquals(setOf(field), response.json().getValue("errors").jsonObject.keys, entry)
        }
        assertEquals(emptyList(), client.shelfTitles())
    }

    @Test
    fun `Visitors can neither add entries nor ask for duplicates`() = bookshelfTest {
        for ((path, body) in listOf("entries" to """{"details":$DUNE}""", "books/duplicates" to DUNE)) {
            val response = client.post("/api/$path") { contentType(ContentType.Application.Json); setBody(body) }
            assertEquals(HttpStatusCode.Unauthorized, response.status, path)
        }
        assertEquals(emptyList(), client.shelfTitles())
    }
}

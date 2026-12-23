package bookshelf

import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import kotlin.test.Test
import kotlin.test.assertEquals

class ShelfTest {
    @Test
    fun `a Visitor sees an empty shelf without logging in`() = bookshelfTest {
        val response = client.get("/api/shelf")

        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals("""{"books":[]}""", response.bodyAsText())
    }

    @Test
    fun `a Visitor sees only cover, title and authors of every Book, whatever its status`() {
        val fake = FakeCatalogues("covers.openlibrary.org" to image(JPEG))
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()
            val finished = owner.add("""{"title":"Dune","authors":["Frank Herbert"],"pageCount":7919}""", "?cover=openlibrary:77").id()
            val reading = owner.add("""{"title":"Emma","isbn":"9780141439587","publisher":"Penguin","language":"en"}""").id()
            val planned = owner.add("""{"title":"Momo"}""").id()
            val read = owner.post("/api/books/$finished/past-reads", """{"finishedOn":"2024-02-01"}""").id()
            assertEquals(HttpStatusCode.OK, owner.put("/api/reads/$read/rating", """{"rating":4}""").status)
            assertEquals(HttpStatusCode.Created, owner.post("/api/books/$reading/reads", """{"startedOn":"2025-03-01"}""").status)

            for (visitor in listOf(client.get("/api/shelf"), Owner(client, "made-up").get("/api/shelf"))) assertEquals(
                """{"books":[{"id":$finished,"title":"Dune","authors":["Frank Herbert"],"hasCover":true},""" +
                    """{"id":$reading,"title":"Emma","authors":[],"hasCover":false},""" +
                    """{"id":$planned,"title":"Momo","authors":[],"hasCover":false}]}""",
                visitor.bodyAsText(),
            )
        }
    }

    @Test
    fun `a Visitor learns nothing from the address of a Book, not even whether it exists`() = bookshelfTest {
        val id = client.owner().add("""{"title":"Dune"}""").id()

        for (visitor in listOf(client, null)) for (book in listOf("$id", "99", "dune")) for (path in listOf("", "/reads")) {
            val address = "/api/books/$book$path"
            val response = visitor?.get(address) ?: Owner(client, "made-up").get(address)
            assertEquals(HttpStatusCode.Unauthorized, response.status, address)
            assertEquals("", response.bodyAsText(), address)
        }
    }
}

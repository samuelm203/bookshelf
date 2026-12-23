package bookshelf

import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals

class AllTextsTest {
    private suspend fun Owner.write(book: Long, kind: String, text: String, date: String) =
        post("/api/books/$book/$kind", """{"text":"$text","date":"$date","page":7}""").id()

    @Test
    fun `the Owner sees all Notes and Quotes of all Books, newest first, each with its Book`() = bookshelfTest {
        val owner = client.owner()
        assertEquals("""{"texts":[]}""", owner.get("/api/notes-and-quotes").bodyAsText())

        val dune = owner.add("""{"title":"Dune","authors":["Frank Herbert"]}""").id()
        val emma = owner.add("""{"title":"Emma"}""").id()
        owner.write(dune, "notes", "oldest", "2025-01-01")
        val quote = owner.write(emma, "quotes", "newest", "2025-03-01")
        owner.write(emma, "notes", "earlier that day", "2025-02-01")
        owner.write(dune, "notes", "later that day", "2025-02-01")
        owner.write(dune, "quotes", "a private one", "2025-01-15")
        owner.put("/api/books/$emma/quotes/$quote/public", "")

        val texts = owner.get("/api/notes-and-quotes").json().getValue("texts").jsonArray
        assertEquals(
            listOf("newest", "later that day", "earlier that day", "a private one", "oldest"),
            texts.map { it.jsonObject.getValue("text").jsonPrimitive.content },
        )
        assertEquals(
            Json.parseToJsonElement(
                """{"kind":"quotes","bookId":$emma,"title":"Emma","authors":[],""" +
                    """"id":$quote,"text":"newest","date":"2025-03-01","page":7,"isPublic":true}""",
            ),
            texts.first(),
        )
        // A Note cannot be public.
        assertEquals(
            setOf("kind", "bookId", "title", "authors", "id", "text", "date", "page"),
            texts.last().jsonObject.keys,
        )
        assertEquals("notes", texts.last().jsonObject.getValue("kind").jsonPrimitive.content)
        assertEquals(Json.parseToJsonElement("""["Frank Herbert"]"""), texts.last().jsonObject["authors"])
    }

    @Test
    fun `a Visitor receives none of them, not even public Quotes`() = bookshelfTest {
        val owner = client.owner()
        val book = owner.add("""{"title":"Dune"}""").id()
        val quote = owner.write(book, "quotes", "public", "2025-01-01")
        owner.put("/api/books/$book/quotes/$quote/public", "")

        for (response in listOf(client.get("/api/notes-and-quotes"), Owner(client, "made-up").get("/api/notes-and-quotes"))) {
            assertEquals(HttpStatusCode.Unauthorized, response.status)
            assertEquals("", response.bodyAsText())
        }
    }
}

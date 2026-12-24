package bookshelf

import io.ktor.client.HttpClient
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.jsonArray
import kotlin.test.Test
import kotlin.test.assertEquals

private class KeyedApi(private val client: HttpClient, private val session: String?) {
    suspend fun post(path: String, body: String, key: String? = null): HttpResponse = client.post("/api/$path") {
        session?.let { header(HttpHeaders.Cookie, "session=$it") }
        key?.let { header("Entry-Key", it) }
        contentType(ContentType.Application.Json)
        setBody(body)
    }

    suspend fun delete(path: String) = client.delete("/api/$path") { header(HttpHeaders.Cookie, "session=$session") }

    suspend fun count(path: String, name: String): Int =
        client.get("/api/$path") { header(HttpHeaders.Cookie, "session=$session") }.json().getValue(name).jsonArray.size
}

private suspend fun HttpClient.keyedApi() = KeyedApi(this, login(PASSWORD).sessionCookie().value)

private const val TEXT = """{"text":"Kept on the train","date":"2025-12-01"}"""
private const val SESSION = """{"date":"2025-12-01","page":10}"""

/** The app sends again what it recorded without a connection until it gets an answer. */
class EntryKeyTest {
    @Test
    fun `what is sent again with its key is saved once`() = bookshelfTest {
        val api = client.keyedApi()
        val book = api.post("books", """{"title":"Dune"}""").id()
        val read = api.post("books/$book/reads", """{"startedOn":"2025-11-01"}""").id()

        for ((path, name, body) in listOf(
            Triple("books/$book/notes", "notes", TEXT),
            Triple("books/$book/quotes", "quotes", TEXT),
            Triple("reads/$read/reading-sessions", "sessions", SESSION),
        )) {
            assertEquals(HttpStatusCode.Created, api.post(path, body, "$name-1").status)
            assertEquals(HttpStatusCode.NoContent, api.post(path, body, "$name-1").status)
            assertEquals(1, api.count(path, name))
            // The same entry on purpose, with another key or none.
            assertEquals(HttpStatusCode.Created, api.post(path, body, "$name-2").status)
            assertEquals(HttpStatusCode.Created, api.post(path, body).status)
            assertEquals(HttpStatusCode.Created, api.post(path, body).status)
            assertEquals(4, api.count(path, name))
        }
    }

    @Test
    fun `what is sent several times at once is saved once`() = bookshelfTest {
        val api = client.keyedApi()
        val book = api.post("books", """{"title":"Dune"}""").id()
        val answers = coroutineScope { List(8) { async { api.post("books/$book/notes", TEXT, "same").status } }.awaitAll() }
        assertEquals(1, answers.count { it == HttpStatusCode.Created })
        assertEquals(7, answers.count { it == HttpStatusCode.NoContent })
        assertEquals(1, api.count("books/$book/notes", "notes"))
    }

    @Test
    fun `a saved entry counts as saved after its Read was finished or its Book removed`() = bookshelfTest {
        val api = client.keyedApi()
        val book = api.post("books", """{"title":"Dune"}""").id()
        val read = api.post("books/$book/reads", """{"startedOn":"2025-11-01"}""").id()
        api.post("reads/$read/reading-sessions", SESSION, "session")
        api.post("books/$book/notes", TEXT, "note")

        api.post("reads/$read/finish", """{"finishedOn":"2025-12-02"}""")
        assertEquals(HttpStatusCode.NoContent, api.post("reads/$read/reading-sessions", SESSION, "session").status)
        assertEquals(HttpStatusCode.Conflict, api.post("reads/$read/reading-sessions", SESSION, "late").status)

        api.delete("books/$book")
        assertEquals(HttpStatusCode.NoContent, api.post("books/$book/notes", TEXT, "note").status)
        assertEquals(HttpStatusCode.NotFound, api.post("books/$book/notes", TEXT, "other").status)
    }

    @Test
    fun `a refused entry can be corrected and sent with the same key`() = bookshelfTest {
        val api = client.keyedApi()
        val book = api.post("books", """{"title":"Dune","pageCount":100}""").id()
        val read = api.post("books/$book/reads", """{"startedOn":"2025-11-01"}""").id()
        val path = "reads/$read/reading-sessions"
        assertEquals(HttpStatusCode.BadRequest, api.post(path, """{"date":"2025-12-01","page":101}""", "key").status)
        assertEquals(HttpStatusCode.Created, api.post(path, SESSION, "key").status)
    }

    @Test
    fun `a key does not replace the session`() = bookshelfTest {
        val book = client.keyedApi().post("books", """{"title":"Dune"}""").id()
        assertEquals(HttpStatusCode.Unauthorized, KeyedApi(client, null).post("books/$book/notes", TEXT, "key").status)
    }
}

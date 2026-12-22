package bookshelf

import io.ktor.client.request.get
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.encodeURLParameter
import kotlinx.coroutines.awaitCancellation
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import java.io.IOException
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.time.Duration.Companion.milliseconds

private const val OPEN_LIBRARY = "openlibrary.org"
private const val GOOGLE = "www.googleapis.com"

private const val DUNE_AT_OPEN_LIBRARY = """{"numFound":1,"start":0,"docs":[{
    "title":"Dune","author_name":["Frank Herbert"],"first_publish_year":1965,"number_of_pages_median":592,"cover_i":11481354,
    "isbn":["9780441013593","9783453317178"],"publisher":["Ace","Heyne"],"language":["eng","ger"],
    "editions":{"numFound":1,"start":0,"docs":[{"key":"/books/OL1M","title":"Der Wüstenplanet","isbn":["345331717X","9783453317178"],
        "publisher":["Heyne"],"language":["ger"],"cover_i":77}]}}]}"""

private const val DUNE_FROM_OPEN_LIBRARY = """{"details":{"title":"Der Wüstenplanet","authors":["Frank Herbert"],
    "isbn":"9783453317178","firstPublished":1965,"publisher":"Heyne","language":"de","pageCount":592},"cover":"openlibrary:77"}"""

private const val DUNE_AT_GOOGLE = """{"kind":"books#volumes","totalItems":1,"items":[{"kind":"books#volume","id":"B1hSG45JCX4C",
    "volumeInfo":{"title":"Dune","authors":["Frank Herbert"],"publisher":"Penguin","publishedDate":"2005-08-02",
        "industryIdentifiers":[{"type":"OTHER","identifier":"UOM:39015"},{"type":"ISBN_10","identifier":"0441013597"}],
        "pageCount":528,"language":"en-GB","imageLinks":{"thumbnail":"http://books.google.com/books/content?id=B1hSG45JCX4C"}}}]}"""

private const val DUNE_FROM_GOOGLE = """{"details":{"title":"Dune","authors":["Frank Herbert"],"isbn":"9780441013593",
    "firstPublished":null,"publisher":"Penguin","language":"en","pageCount":528},"cover":"google:B1hSG45JCX4C"}"""

private const val NOTHING_AT_OPEN_LIBRARY = """{"numFound":0,"start":0,"docs":[]}"""
private const val NOTHING_AT_GOOGLE = """{"kind":"books#volumes","totalItems":0}"""

private suspend fun Owner.search(query: String): HttpResponse = get("/api/catalogue/search?q=${query.encodeURLParameter()}")

private fun found(result: String, source: String, incomplete: Boolean = false) =
    Json.parseToJsonElement("""{"results":[$result],"source":"$source","incomplete":$incomplete}""")

private fun nothing(incomplete: Boolean = false) =
    Json.parseToJsonElement("""{"results":[],"source":null,"incomplete":$incomplete}""")

class CatalogueSearchTest {
    @Test
    fun `a result of Open Library describes one edition and when the work first appeared`() {
        val fake = FakeCatalogues(OPEN_LIBRARY to answer(DUNE_AT_OPEN_LIBRARY))
        bookshelfTest(catalogues = fake.catalogues()) {
            assertEquals(found(DUNE_FROM_OPEN_LIBRARY, "Open Library"), client.owner().search("Dune").json())

            // Google Books was not needed.
            val request = fake.requests.single()
            assertEquals("https", request.url.protocol.name)
            assertEquals("Bookshelf", request.headers[HttpHeaders.UserAgent])
            assertFalse(GOOGLE_KEY in request.headers.toString())
        }
    }

    @Test
    fun `an ISBN is recognised however it is written, and anything else is plain words`() {
        val fake = FakeCatalogues(OPEN_LIBRARY to answer(NOTHING_AT_OPEN_LIBRARY), GOOGLE to answer(NOTHING_AT_GOOGLE))
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()
            for ((typed, asked) in mapOf(
                "ISBN 0-441-01359-7" to "isbn:9780441013593",
                "9780441013593" to "isbn:9780441013593",
                "Catch-22: a NOVEL (title:*)" to "catch 22 a novel title",
                "Schuld & Sühne" to "schuld sühne",
            )) {
                fake.requests.clear()
                owner.search(typed)
                assertEquals(listOf(asked, asked), fake.requests.map { it.url.parameters["q"] }, typed)
            }
        }
    }

    @Test
    fun `Google Books is asked when Open Library finds nothing`() {
        val fake = FakeCatalogues(OPEN_LIBRARY to answer(NOTHING_AT_OPEN_LIBRARY), GOOGLE to answer(DUNE_AT_GOOGLE))
        bookshelfTest(catalogues = fake.catalogues()) {
            // The date Google knows is that of the edition, so the year of first publication stays empty.
            assertEquals(found(DUNE_FROM_GOOGLE, "Google Books"), client.owner().search("Dune").json())
            assertEquals(listOf(OPEN_LIBRARY, GOOGLE), fake.askedHosts)
            assertEquals(GOOGLE_KEY, fake.requests.last().headers["X-Goog-Api-Key"])
            assertFalse(GOOGLE_KEY in fake.requests.last().url.toString())
        }
    }

    @Test
    fun `Google Books is asked when Open Library fails in any way`() {
        val failures = mapOf<String, Answer>(
            "error" to answer("", HttpStatusCode.InternalServerError),
            "redirect" to redirect("https://elsewhere.example/"),
            "no JSON" to answer("<html>Down for maintenance</html>"),
            "other JSON" to answer("""{"error":"busy"}"""),
            "a list" to answer("[]"),
            "no connection" to { throw IOException("refused") },
            "no answer in time" to { awaitCancellation() },
        )
        for ((name, failure) in failures) {
            val fake = FakeCatalogues(OPEN_LIBRARY to failure, GOOGLE to answer(DUNE_AT_GOOGLE))
            bookshelfTest(catalogues = fake.catalogues(timeout = 300.milliseconds)) {
                assertEquals(found(DUNE_FROM_GOOGLE, "Google Books", incomplete = true), client.owner().search("Dune").json(), name)
            }
        }
    }

    @Test
    fun `finding nothing differs from reaching nobody`() {
        val down = answer("", HttpStatusCode.ServiceUnavailable)
        val nothingThere = answer(NOTHING_AT_OPEN_LIBRARY)
        fun search(openLibrary: Answer, google: Answer, key: String? = GOOGLE_KEY, check: suspend (HttpResponse) -> Unit) =
            bookshelfTest(catalogues = FakeCatalogues(OPEN_LIBRARY to openLibrary, GOOGLE to google).catalogues(key)) {
                check(client.owner().search("Dune"))
            }

        search(nothingThere, answer(NOTHING_AT_GOOGLE)) { assertEquals(nothing(), it.json()) }
        search(nothingThere, down) { assertEquals(nothing(incomplete = true), it.json()) }
        search(down, answer(NOTHING_AT_GOOGLE)) { assertEquals(nothing(incomplete = true), it.json()) }
        search(down, down) {
            assertEquals(HttpStatusCode.ServiceUnavailable, it.status)
            assertEquals("", it.bodyAsText())
        }
        search(down, down, key = null) { assertEquals(HttpStatusCode.ServiceUnavailable, it.status) }
    }

    @Test
    fun `without a key Google Books is never asked`() {
        val fake = FakeCatalogues(OPEN_LIBRARY to answer(NOTHING_AT_OPEN_LIBRARY))
        bookshelfTest(catalogues = fake.catalogues(googleKey = null)) {
            val owner = client.owner()
            assertEquals(nothing(), owner.search("Dune").json())
            assertEquals(HttpStatusCode.NotFound, owner.get("/api/catalogue/covers/google:B1hSG45JCX4C").status)
            assertEquals(listOf(OPEN_LIBRARY), fake.askedHosts)
        }
    }

    @Test
    fun `what a catalogue gets wrong is left out`() {
        val answer = """{"docs":[
            "nonsense",
            {"author_name":["Nobody"]},
            {"title":"Odd","author_name":"Solo Author","first_publish_year":3000,"number_of_pages_median":0,"cover_i":-1,
             "isbn":["123"],"publisher":[],"language":["mul"],"editions":[]},
            {"title":"Mixed","first_publish_year":"soon","isbn":["9780441013593","9783453317178"],"publisher":["Ace","Heyne"],
             "language":["eng","ger"],"cover_i":5}
        ]}"""
        bookshelfTest(catalogues = FakeCatalogues(OPEN_LIBRARY to answer(answer)).catalogues()) {
            val results = client.owner().search("odd").json().getValue("results").jsonArray
            val nothingElse = """"isbn":null,"firstPublished":null,"publisher":null,"language":null,"pageCount":null}"""
            assertEquals(
                Json.parseToJsonElement(
                    """[{"details":{"title":"Odd","authors":["Solo Author"],$nothingElse,"cover":null},
                        {"details":{"title":"Mixed","authors":[],$nothingElse,"cover":"openlibrary:5"}]""",
                ),
                results,
            )
        }
    }

    @Test
    fun `a search needs something to look for`() {
        val fake = FakeCatalogues()
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()
            for (query in listOf("", "  ", "a".repeat(201))) {
                val response = owner.search(query)
                assertEquals(HttpStatusCode.BadRequest, response.status)
                assertEquals(setOf("q"), response.json().getValue("errors").jsonObject.keys)
            }
            assertEquals(nothing(), owner.search("?!").json())
        }
    }

    @Test
    fun `a Visitor cannot use the catalogues`() {
        val fake = FakeCatalogues()
        bookshelfTest(catalogues = fake.catalogues()) {
            for (path in listOf("search?q=dune", "search", "covers/openlibrary:77")) {
                assertEquals(HttpStatusCode.Unauthorized, client.get("/api/catalogue/$path").status, path)
            }
            assertEquals(emptyList(), fake.askedHosts)
        }
    }

    @Test
    fun `the key for Google Books is optional`() {
        fun key(value: String?) = Config.from(
            mapOf("BOOKSHELF_PASSWORD_HASH" to testConfig(Path.of("unused")).passwordHash) +
                listOfNotNull(value?.let { "BOOKSHELF_GOOGLE_BOOKS_KEY" to it }),
        ).googleBooksKey

        assertNull(key(null))
        assertNull(key(" "))
        assertEquals("abc", key("abc"))
    }
}
